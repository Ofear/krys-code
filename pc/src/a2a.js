'use strict';
/** Agent2Agent 1.0, both ways: other agents can talk to Krys, and Krys can ask them. */
const http = require('node:http'), crypto = require('node:crypto'); const uuid = () => crypto.randomUUID();
const text = m => (m?.parts || []).map(p => p.text ?? (p.data !== undefined ? JSON.stringify(p.data) : p.url ? `(file: ${p.url})` : p.raw ? '(a file)' : '')).filter(Boolean).join('\n'), DONE = ['TASK_STATE_COMPLETED', 'TASK_STATE_FAILED', 'TASK_STATE_CANCELED', 'TASK_STATE_REJECTED'];

class Door {
  /** answer(text, { who, context, signal }) resolves to Krys's reply, or throws. */
  constructor({ token, answer, port = 41240, lan = false, address = '' }) { Object.assign(this, { token, answer, port, lan, address }); this.tasks = new Map(); this.busy = 0; }
  async open() { this.s = http.createServer((q, r) => this.serve(q, r).catch(() => { if (!r.headersSent) r.writeHead(500); r.end(); })); await new Promise((ok, no) => { this.s.once('error', e => no(new Error(e.code === 'EADDRINUSE' ? `Port ${this.port} is taken by another program.` : e.message))); this.s.listen(this.port, this.lan ? '0.0.0.0' : '127.0.0.1', ok); }); this.port = this.s.address().port; return this.url; }
  get url() { return `http://${this.lan && this.address || '127.0.0.1'}:${this.port}`; }
  close() { for (const t of this.tasks.values()) t.stop.abort(); this.s?.close(); this.s?.closeAllConnections(); }
  card() { return { name: 'Krys', description: "Ofir's personal companion. Ask it a question, or ask it to do something on his computer; he approves anything beyond an answer.", version: '2.2.0', supportedInterfaces: [{ url: this.url + '/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
    capabilities: { streaming: false, pushNotifications: false }, securitySchemes: { bearer: { httpAuthSecurityScheme: { scheme: 'Bearer' } } }, securityRequirements: [{ schemes: { bearer: { list: [] } } }], defaultInputModes: ['text/plain'], defaultOutputModes: ['text/plain'],
    skills: [{ id: 'ask', name: 'Ask Krys', description: 'Answers questions in any language.', tags: ['question', 'chat'] }, { id: 'act', name: "Act on the user's computer", description: 'Opens apps, uses the screen and connected tools, once the user agrees.', tags: ['computer', 'action'] }] }; }

  async serve(q, r) {
    const send = (code, o, h = {}) => { r.writeHead(code, { 'content-type': 'application/json', ...h }); r.end(JSON.stringify(o)); }, host = String(q.headers.host || '').replace(/:\d+$/, '');
    if (q.headers.origin || !['127.0.0.1', 'localhost', ...(this.lan ? [this.address] : [])].includes(host)) return send(403, { error: 'Not from a web page.' }); // a site in the user's browser must not reach in
    if (q.method === 'GET' && q.url === '/.well-known/agent-card.json') return send(200, this.card(), { 'cache-control': 'max-age=300' });
    if (q.method !== 'POST' || q.url !== '/a2a') return send(404, { error: 'Not found' });
    const h = s => crypto.createHash('sha256').update(s).digest(), got = String(q.headers.authorization || '').replace(/^Bearer /i, ''); if (!this.token || !crypto.timingSafeEqual(h(got), h(this.token))) return send(401, { error: 'A bearer token is needed.' }, { 'www-authenticate': 'Bearer' });
    let b = ''; for await (const c of q) { b += c; if (b.length > 262144) return send(413, { error: 'Too long' }); }
    let m; try { m = JSON.parse(b); } catch { return send(200, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    const bad = (code, message) => send(200, { jsonrpc: '2.0', id: m.id ?? null, error: { code, message } }), good = result => send(200, { jsonrpc: '2.0', id: m.id ?? null, result }); if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return bad(-32600, 'Invalid request');
    if (!/^1(\.|$)/.test(q.headers['a2a-version'] || '')) return bad(-32009, 'This agent speaks A2A 1.0. Send the header A2A-Version: 1.0.');
    const p = m.params || {}, task = () => this.tasks.get(p.id);
    switch (m.method) {
      case 'SendMessage': {
        const said = text(p.message); if (!said || p.message.role !== 'ROLE_USER') return bad(-32602, 'A user message with text is needed'); if (p.message.taskId) return this.tasks.has(p.message.taskId) ? bad(-32004, 'That task is finished; send a new message with its contextId') : bad(-32001, 'Task not found'); if (this.busy >= 3) return bad(-32603, 'Krys is busy. Try again in a moment.');
        const t = { stop: new AbortController(), v: { id: uuid(), contextId: p.message.contextId || uuid(), status: { state: 'TASK_STATE_WORKING', timestamp: new Date().toISOString() } }, history: [p.message] };
        this.tasks.set(t.v.id, t); while (this.tasks.size > 100) this.tasks.delete(this.tasks.keys().next().value); this.busy++;
        const before = [...this.tasks.values()].filter(x => x !== t && x.v.contextId === t.v.contextId && x.reply).slice(-6).flatMap(x => [{ role: 'user', content: text(x.history[0]) }, { role: 'assistant', content: x.reply }]);
        const end = (state, words) => { if (DONE.includes(t.v.status.state)) return; t.v.status = { state, timestamp: new Date().toISOString(), message: { messageId: uuid(), taskId: t.v.id, contextId: t.v.contextId, role: 'ROLE_AGENT', parts: [{ text: words }] } }; if (state === DONE[0]) t.v.artifacts = [{ artifactId: uuid(), name: 'answer', parts: [{ text: words }] }]; };
        t.end = end; const work = this.answer(said.slice(0, 20000), { who: String(p.message.metadata?.agent || p.metadata?.agent || 'Another agent').slice(0, 60), before, signal: t.stop.signal }).then(a => { t.reply = a; end(DONE[0], a); }, e => end(DONE[1], e.message)).finally(() => this.busy--);
        if (!p.configuration?.returnImmediately) await work; return good({ task: t.v });
      }
      case 'GetTask': return task() ? good(task().v) : bad(-32001, 'Task not found');
      case 'CancelTask': { const t = task(); if (!t) return bad(-32001, 'Task not found'); if (DONE.includes(t.v.status.state)) return bad(-32002, 'It is already finished'); t.end(DONE[2], 'Cancelled.'); t.stop.abort(); return good(t.v); }
      case 'ListTasks': { const l = [...this.tasks.values()].map(t => t.v).filter(t => (!p.contextId || t.contextId === p.contextId) && (!p.status || t.status.state === p.status)).reverse(), n = Math.min(100, p.pageSize || 50); return good({ tasks: l.slice(0, n), nextPageToken: '', pageSize: n, totalSize: l.length }); }
      case 'SendStreamingMessage': case 'SubscribeToTask': return bad(-32004, 'Streaming is not supported');
      case 'CreateTaskPushNotificationConfig': case 'GetTaskPushNotificationConfig': case 'ListTaskPushNotificationConfigs': case 'DeleteTaskPushNotificationConfig': return bad(-32003, 'Push notifications are not supported'); case 'GetExtendedAgentCard': return bad(-32007, 'There is no extended card');
      default: return bad(-32601, 'Method not found');
    }
  }
}

/** Another agent, found by its address. Understands 1.0 and the older 0.3. */
class Agent {
  constructor({ url, token = '' }) { this.url = url; this.token = token; const u = new URL(url); if (u.protocol !== 'https:' && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)) throw new Error('Use https for agents outside your own network.'); }
  async get(u, o = {}) { let r; try { r = await fetch(u, { redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(120000), ...(o.signal ? [o.signal] : [])]), ...(o.body ? { method: 'POST', body: JSON.stringify(o.body) } : {}), headers: { accept: 'application/json', 'a2a-version': this.v || '1.0', ...(this.token ? { authorization: 'Bearer ' + this.token } : {}), ...(o.body ? { 'content-type': 'application/json' } : {}) } }); } catch { throw new Error("That agent can't be reached."); } if (r.status === 401 || r.status === 403) throw new Error('That agent refused the token.'); const j = await r.json().catch(() => null); if (!j) throw new Error(`That agent returned error ${r.status}.`); return [j, r]; }
  async meet() {
    if (this.card) return this.card; const u = new URL(this.url), [c, r] = await this.get(/\.json$/.test(u.pathname) ? u : new URL('/.well-known/agent-card.json', u)); if (!r.ok || !c.name) throw new Error('There is no agent at that address.');
    const i = (c.supportedInterfaces || []).find(i => i.protocolBinding === 'JSONRPC' && /^1/.test(i.protocolVersion)); this.v = i ? '1.0' : '0.3'; this.at = i?.url || (c.supportedInterfaces || []).find(i => i.protocolBinding === 'JSONRPC')?.url || c.url; if (!this.at) throw new Error("That agent doesn't offer JSON-RPC, the kind Krys speaks.");
    if (new URL(this.at).host !== u.host) throw new Error('That agent sends messages to a different server, so Krys refused.'); return this.card = c; // the token must not travel elsewhere
  }
  async rpc(method, params, signal) { const [j] = await this.get(this.at, { body: { jsonrpc: '2.0', id: uuid(), method, params }, signal }); if (j.error) throw new Error('The agent said: ' + j.error.message); return j.result; }
  async ask(words, signal) {
    await this.meet(); const one = this.v === '1.0', m = { messageId: uuid(), ...(this.context ? { contextId: this.context } : {}), role: one ? 'ROLE_USER' : 'user', parts: [one ? { text: words } : { kind: 'text', text: words }], ...(one ? { metadata: { agent: this.who || 'Krys' } } : { kind: 'message' }) };
    let r = await this.rpc(one ? 'SendMessage' : 'message/send', { message: m }, signal), t = one ? r.task : r.kind === 'task' ? r : null; if (!t) { const x = one ? r.message : r; this.context = x.contextId || this.context; return text(x); } this.context = t.contextId;
    const state = () => String(t.status.state).toUpperCase().replace(/^TASK_STATE_|-/g, s => s === '-' ? '_' : ''); for (let i = 0; ['WORKING', 'SUBMITTED'].includes(state()) && i < 90; i++) { await new Promise(r => setTimeout(r, Math.min(5000, 500 + i * 300))); signal?.throwIfAborted(); t = await this.rpc(one ? 'GetTask' : 'tasks/get', { id: t.id }, signal); }
    const out = (t.artifacts || []).map(text).filter(Boolean).join('\n') || text(t.status.message), s = state(); return s === 'COMPLETED' ? out || '(it finished without saying anything)' : `It is NOT finished (${s.toLowerCase().replace(/_/g, ' ')}). ${out}`;
  }
}
module.exports = { Door, Agent };

'use strict';
/** A client for the user's MCP servers. Speaks the stateless 2026-07-28 revision first and falls back to the older handshake. */
const { spawn, execFile } = require('node:child_process'), readline = require('node:readline'), os = require('node:os'), signin = require('./signin');
const NOW = '2026-07-28', OLD = '2025-11-25', P = 'io.modelcontextprotocol/', INFO = { name: 'Krys', version: '2.2.0' }, WIN = process.platform === 'win32';
const CAN = { elicitation: { form: {} } }, META = { [P + 'protocolVersion']: NOW, [P + 'clientInfo']: INFO, [P + 'clientCapabilities']: CAN };
const modern = e => e && e.code <= -32020 && e.code >= -32099, header = v => { v = String(v); return /^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(v) && !/^=\?base64\?.*\?=$/.test(v) ? v : `=?base64?${Buffer.from(v).toString('base64')}?=`; };

/** Programs started from an icon don't get the PATH a terminal has, and npx or uvx would not be found. */
/** What a started program may know of this one: the system, the desktop session, the language and where the tools live. Never a token or a key that happens to be set. */
const KEEP = /^(?:PATH|HOME|USER|LOGNAME|SHELL|LANG|LANGUAGE|LC_\w+|TZ|TERM|TMPDIR|TEMP|TMP|DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|XDG_\w+|DBUS_SESSION_BUS_ADDRESS|DESKTOP_SESSION|SSH_AUTH_SOCK|(?:HTTPS?|ALL|NO)_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_(?:FILE|DIR)|REQUESTS_CA_BUNDLE|CURL_CA_BUNDLE|DOCKER_HOST|KUBECONFIG|GEM_HOME|PYTHONPATH|NVM_HOME|NVM_SYMLINK|COMPUTERNAME|JAVA_HOME|ANDROID_(?:HOME|SDK_ROOT|NDK_HOME)|GOPATH|GOROOT|CARGO_HOME|RUSTUP_HOME|NVM_DIR|NVM_BIN|PYENV_ROOT|VIRTUAL_ENV|CONDA_PREFIX|EDITOR|SystemRoot|SystemDrive|windir|ComSpec|PATHEXT|USERPROFILE|USERNAME|USERDOMAIN|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|ProgramData|ProgramFiles(?:\(x86\))?|ProgramW6432|CommonProgramFiles(?:\(x86\))?|CommonProgramW6432|PROCESSOR_\w+|NUMBER_OF_PROCESSORS|OS|PSModulePath|PUBLIC|ALLUSERSPROFILE)$/i;
const cleanEnv = (from = process.env) => Object.fromEntries(Object.entries(from).filter(([k]) => KEEP.test(k)));
let userPath; const fullPath = () => userPath ||= WIN ? Promise.resolve(process.env.PATH) : new Promise(r => execFile(process.env.SHELL || '/bin/bash', ['-lic', 'printf "\\001%s\\001" "$PATH"'], { timeout: 5000 }, (e, o) => r(String(o || '').match(/\x01(.*)\x01/s)?.[1] || process.env.PATH)));

class Stdio {
  constructor(c) { this.c = c; this.n = 0; this.wait = new Map(); this.err = ''; }
  async open() {
    const env = { ...cleanEnv(), PATH: await fullPath(), ...this.c.env }; // a connected tool gets what its own settings name, nothing else of ours
    const args = (this.c.args || []).map(String), bat = WIN && !/\.exe$/i.test(this.c.command);
    const p = this.p = bat ? spawn('cmd.exe', ['/d', '/s', '/c', '"' + [this.c.command, ...args].map(a => `"${a.replace(/"/g, '""')}"`).join(' ') + '"'], { env, windowsVerbatimArguments: true, windowsHide: true, cwd: this.c.cwd || os.homedir() })
      : spawn(this.c.command, args, { env, windowsHide: true, cwd: this.c.cwd || os.homedir(), detached: !WIN });
    const gone = m => { this.p = null; for (const w of this.wait.values()) w.no(new Error(m)); this.wait.clear(); };
    p.on('error', e => gone(e.code === 'ENOENT' ? `The program "${this.c.command}" isn't installed.` : e.message)); p.on('exit', c => gone(`It stopped${c ? ` (code ${c})` : ''}.${this.err ? ' ' + this.err.trim().split('\n').slice(-2).join(' ').slice(-300) : ''}`));
    p.stdin.on('error', () => {}); p.stderr.on('data', d => this.err = (this.err + d).slice(-2000));
    readline.createInterface({ input: p.stdout }).on('line', l => { let m; try { m = JSON.parse(l); } catch { return; }
      if (m.method && m.id !== undefined) return this.write({ jsonrpc: '2.0', id: m.id, ...(m.method === 'ping' ? { result: {} } : { error: { code: -32601, message: 'Not supported' } }) });
      const w = this.wait.get(m.id); if (w) { this.wait.delete(m.id); m.error ? w.no(Object.assign(new Error(m.error.message), { rpc: m.error })) : w.ok(m.result); } });
  }
  write(o) { this.p?.stdin.write(JSON.stringify(o) + '\n'); }
  send(method, params, { ms = 60000, signal } = {}) {
    return new Promise((ok, no) => { if (!this.p) return no(new Error('It is not running.')); const id = ++this.n;
      const stop = m => { this.wait.delete(id); this.write({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id } }); no(new Error(m)); }, t = setTimeout(() => stop('It did not answer in time.'), ms), ab = () => stop('Stopped.');
      signal?.addEventListener('abort', ab, { once: true }); const end = f => v => { clearTimeout(t); signal?.removeEventListener('abort', ab); f(v); };
      this.wait.set(id, { ok: end(ok), no: end(no) }); this.write({ jsonrpc: '2.0', id, method, params }); });
  }
  note(method) { this.write({ jsonrpc: '2.0', method }); }
  close() { const p = this.p; this.p = null; if (!p) return; try { WIN ? spawn('taskkill', ['/pid', p.pid, '/t', '/f'], { windowsHide: true }) : process.kill(-p.pid, 'SIGTERM'); } catch { p.kill(); } }
}

class Http {
  constructor(c, saved = () => {}) { this.c = c; this.saved = saved; this.n = 0; const u = new URL(c.url); if (u.protocol !== 'https:' && !/^(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)) throw new Error('Use https for servers outside your own network.'); }
  async open() {}
  /** One new token at a time, also when several steps find the old one over. */
  renew() { return this.fresh ||= signin.renew(this.c.auth).then(a => { this.c.auth = a; this.saved(); }).finally(() => { this.fresh = null; }); }
  async post(body, extra, ms, signal) {
    const a = this.c.auth; if (a?.until && a.until < Date.now() + 60000) await this.renew();
    const used = this.c.auth?.token, r = await this.once(body, extra, ms, signal); if (r.status !== 401 || !used) return r;
    if (this.c.auth.token === used) await this.renew(); return this.once(body, extra, ms, signal);
  }
  async once(body, extra, ms, signal) {
    const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...this.c.headers, ...(this.c.auth ? { authorization: 'Bearer ' + this.c.auth.token } : {}), 'mcp-protocol-version': this.version || NOW, ...(this.session ? { 'mcp-session-id': this.session } : {}), ...extra };
    let r; try { r = await fetch(this.c.url, { method: 'POST', headers: h, redirect: 'error', body: JSON.stringify(body), signal: AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]) }); } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'It did not answer in time.' : "It can't be reached."); }
    return r;
  }
  async send(method, params, { ms = 60000, signal, extra = {}, answer } = {}) {
    const id = ++this.n, r = await this.post({ jsonrpc: '2.0', id, method, params }, { ...(this.old ? {} : { 'mcp-method': method, ...(params?.name ? { 'mcp-name': header(params.name) } : {}) }), ...extra }, ms, signal);
    if (method === 'initialize') this.session = r.headers.get('mcp-session-id') || '';
    let m = null; const type = r.headers.get('content-type') || '';
    if (type.includes('event-stream')) { const dec = new TextDecoder(); let buf = '';
      read: for await (const c of r.body) { buf += dec.decode(c, { stream: true }).replace(/\r/g, ''); for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) { const d = buf.slice(0, i).split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n'); if (!d) continue; const x = JSON.parse(d); if (x.id === id && (x.result || x.error)) { m = x; break read; }
        if (x.method === 'elicitation/create' && x.id !== undefined) await this.post({ jsonrpc: '2.0', id: x.id, result: answer ? await answer(x.params || {}) : { action: 'cancel' } }, {}, 20000, signal); } }
    } else m = await r.json().catch(() => null);
    if (m?.error?.message) throw Object.assign(new Error(m.error.message), { rpc: m.error, status: r.status }); // an error that is only a word belongs to the sign-in
    if (!r.ok || !m || m.error) throw Object.assign(new Error(r.status === 401 || r.status === 403 && !this.c.auth ? 'It wants you to sign in.' : `It returned error ${r.status}${m?.error_description ? `: ${m.error_description}` : ''}.`), { status: r.status });
    return m.result;
  }
  async note(method) { await this.post({ jsonrpc: '2.0', method }, {}, 10000).catch(() => {}); }
  close() { if (this.session) fetch(this.c.url, { method: 'DELETE', headers: { ...this.c.headers, ...(this.c.auth ? { authorization: 'Bearer ' + this.c.auth.token } : {}), 'mcp-session-id': this.session } }).catch(() => {}); }
}

/** One server: connects when first needed. */
class Server {
  constructor(name, c, saved) { this.name = name; this.c = c; this.saved = saved; this.tools = []; this.error = ''; this.ready = null; }
  connect() { return this.ready ||= this.start().then(() => { this.error = ''; this.wants = false; }, e => { this.error = e.message; this.wants = !!this.c.url && (e.ended || e.status === 401 || e.status === 403 && !this.c.auth); this.ready = null; this.link?.close(); throw e; }); }
  async start() {
    const make = async () => { const l = this.link = this.c.url ? new Http(this.c, this.saved) : new Stdio(this.c); await l.open(); return l; };
    let l = await make(), r; this.old = false;
    try { r = await l.send('server/discover', { _meta: META }, { ms: this.c.url ? 15000 : 8000 }); if (r.supportedVersions && !r.supportedVersions.includes(NOW)) this.old = true; }
    catch (e) { if (modern(e.rpc) && !(e.rpc.data?.supported || []).some(v => v < NOW)) throw e; if (e.ended || e.status === 401 || e.status === 403 || /installed|reached/.test(e.message)) throw e; this.old = true; }
    if (this.old) {
      if (this.c.url) l.old = true; else if (!l.p) l = await make(); // some older programs quit at a message they don't know
      if (this.c.url) l.version = OLD;
      r = await l.send('initialize', { protocolVersion: OLD, capabilities: this.c.url ? CAN : {}, clientInfo: INFO }, { ms: 60000 }); if (this.c.url) l.version = r.protocolVersion; await l.note('notifications/initialized');
    }
    const tools = []; let cursor;
    do { const p = await l.send('tools/list', { ...(cursor ? { cursor } : {}), ...this.meta() }); tools.push(...p.tools); cursor = p.nextCursor; } while (cursor && tools.length < 500);
    this.tools = tools.filter(t => !this.c.url || this.old || heads(t.inputSchema));
  }
  meta() { return this.old ? {} : { _meta: META }; }
  /** answer(question): what to tell a service that asks something before it goes on. */
  async call(t, args, signal, answer) {
    await this.connect(); const extra = {}; if (this.c.url && !this.old) for (const [k, path] of heads(t.inputSchema)) { const v = path.reduce((o, p) => o?.[p], args); if (v !== undefined && v !== null) extra['mcp-param-' + k] = header(v); }
    try {
      let r = await this.link.send('tools/call', { name: t.name, arguments: args, ...this.meta() }, { ms: 180000, signal, extra, answer });
      while (answer && r.resultType === 'input_required') {
        const inputResponses = {}; for (const [k, q] of Object.entries(r.inputRequests || {})) inputResponses[k] = q.method === 'elicitation/create' ? await answer(q.params || {}) : { action: 'cancel' };
        r = await this.link.send('tools/call', { name: t.name, arguments: args, inputResponses, ...(r.requestState !== undefined ? { requestState: r.requestState } : {}), ...this.meta() }, { ms: 180000, signal, extra, answer });
      }
      return r;
    } catch (e) { if (e.ended || e.status === 401) { this.ready = null; this.error = e.message; this.wants = true; } if (!e.rpc && !signal?.aborted && (this.c.url ? e.status === 404 : !this.link.p)) this.ready = null; throw e; }
  }
  close() { this.link?.close(); this.ready = null; }
}
/** The arguments a server wants copied into headers, or null when the definition breaks the rules. */
function heads(s, path = [], out = []) { for (const [k, v] of Object.entries(s?.properties || {})) { const h = v?.['x-mcp-header']; if (h !== undefined) { if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(h) || !['string', 'integer', 'boolean'].includes(v.type) || out.some(o => o[0] === h.toLowerCase())) return null; out.push([h.toLowerCase(), [...path, k]]); } if (v?.properties && !heads(v, [...path, k], out)) return null; } return out; }

class Mcp {
  /** saved(): a sign-in was renewed, and has to be kept. */
  constructor(saved = () => {}) { this.servers = new Map(); this.saved = saved; }
  /** config: { name: { command, args, env } or { url, headers, auth }, ask } */
  load(config) { for (const s of this.servers.values()) s.close(); this.servers = new Map(Object.entries(config || {}).map(([n, c]) => [n, new Server(n, c, this.saved)])); this.warm(); }
  /** Adds one, or puts a new one in the place of an old one, and leaves the others as they are. */
  put(name, c) { this.servers.get(name)?.close(); const s = new Server(name, c, this.saved); this.servers.set(name, s); return s.connect(); }
  config() { return Object.fromEntries([...this.servers.values()].map(s => [s.name, s.c])); }
  warm() { return Promise.allSettled([...this.servers.values()].map(s => s.connect())); }
  specs() {
    const out = []; for (const s of this.servers.values()) for (const t of s.tools) { let name = `${s.name}__${t.name}`.replace(/[^\w-]/g, '_').slice(0, 60); while (out.some(o => o.name === name)) name += '_'; out.push({ name, server: s, tool: t, description: `[${s.name}] ${String(t.description || t.title || t.name).slice(0, 900)}`, parameters: t.inputSchema?.type ? t.inputSchema : { type: 'object', properties: {} } }); } return out;
  }
  view() { return [...this.servers.values()].map(s => ({ name: s.name, where: s.c.url || [s.c.command, ...(s.c.args || [])].join(' '), ask: s.c.ask || 'changes', tools: s.tools.length, error: s.error, signin: !!s.wants, service: s.c.service || '', on: !!s.ready && !s.error && s.tools.length > 0 })); }
  close() { for (const s of this.servers.values()) s.close(); }
}
/** Reads what people paste from a server's instructions: the whole file, just the servers, a link, or a command line. */
function parseConfig(text) {
  text = String(text).trim(); if (!text) throw new Error('Paste a server first.');
  if (/^https?:\/\/\S+$/.test(text)) return { [new URL(text).hostname.replace(/^(www|mcp|api)\./, '').split('.')[0]]: { url: text } };
  if (!text.startsWith('{') && !text.startsWith('"')) { const p = (text.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(x => x.replace(/^(["'])(.*)\1$/, '$2')), n = p.filter(x => !x.startsWith('-')).slice(1).find(x => /[a-z]/i.test(x)) || p[0]; return { [(n.replace(/(.)@[\w.^~-]+$/, '$1').split(/[\\/]/).filter(x => !/^(dist|build|src|bin|lib|index\.\w+|main\.\w+|server\.\w+)$/.test(x)).pop() || '').replace(/\.\w+$/, '').replace(/^(mcp-)?server-|^mcp-|-mcp(-server)?$/g, '') || 'server']: { command: p[0], args: p.slice(1) } }; }
  let j; try { j = JSON.parse(text.startsWith('{') ? text : `{${text.replace(/,\s*$/, '')}}`); } catch { throw new Error("That isn't valid JSON."); }
  j = j.mcpServers || j.servers || j.mcp?.servers || (j.command || j.url ? { server: j } : j); const out = {};
  for (const [n, c] of Object.entries(j)) { if (!c || (typeof c.command !== 'string' && typeof c.url !== 'string')) throw new Error(`"${n}" needs a command or a url.`); out[n.slice(0, 30)] = c.url ? { url: c.url, headers: c.headers } : { command: c.command, args: c.args, env: c.env, cwd: c.cwd }; }
  if (!Object.keys(out).length) throw new Error('There is no server in that.'); return out;
}
module.exports = { Mcp, parseConfig, fullPath, cleanEnv, NOW };

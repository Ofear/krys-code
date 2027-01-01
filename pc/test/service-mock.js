// A strict stand-in for a service people sign in to: an MCP server behind OAuth. open({ old, secret, closed }) -> { url, log, expire(), end(), stop() }
const http = require('node:http'), crypto = require('node:crypto'), id = () => crypto.randomBytes(9).toString('hex');
exports.open = async ({ old = false, secret = false, closed = false, ask = false } = {}) => {
  const clients = new Map(closed ? [['x.apps.googleusercontent.com', { secret: 'gs', uris: null }]] : []), codes = new Map(), live = new Set(), refresh = new Map(), log = { registered: 0, renewed: 0, sent: [], asked: [], auth: [] }, waits = new Map(); let base;
  const s = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; const u = new URL(q.url, base), json = (o, code = 200, h = {}) => { r.writeHead(code, { 'content-type': 'application/json', ...h }); r.end(JSON.stringify(o)); };
    if (u.pathname === '/.well-known/oauth-protected-resource/mcp') return json({ resource: base + '/mcp', authorization_servers: [base + '/sign'], scopes_supported: ['read', 'write'] });
    if (u.pathname === '/.well-known/oauth-authorization-server/sign') return json({ authorization_endpoint: base + '/authorize', token_endpoint: base + '/token', ...(closed ? {} : { registration_endpoint: base + '/register' }), token_endpoint_auth_methods_supported: secret ? ['client_secret_basic'] : ['none'] });
    if (u.pathname === '/register') { const j = JSON.parse(b), c = id(); log.registered++; clients.set(c, { uris: j.redirect_uris, secret: secret ? id() : '' }); return json({ client_id: c, ...(secret ? { client_secret: clients.get(c).secret } : {}), token_endpoint_auth_method: j.token_endpoint_auth_method }, 201); }
    if (u.pathname === '/authorize') { const p = Object.fromEntries(u.searchParams), c = clients.get(p.client_id); log.auth.push(p); if (!c || c.uris && !c.uris.includes(p.redirect_uri) || p.code_challenge_method !== 'S256') { r.writeHead(400); return r.end('no'); } const code = id(); codes.set(code, p); const t = new URL(p.redirect_uri); t.search = new URLSearchParams(log.refuse ? { error: 'access_denied', state: p.state } : { code, state: p.state }); r.writeHead(302, { location: t.href }); return r.end(); }
    if (u.pathname === '/token') {
      const p = Object.fromEntries(new URLSearchParams(b)), basic = Buffer.from(String(q.headers.authorization || '').replace('Basic ', ''), 'base64').toString().split(':'), cid = p.client_id, c = clients.get(cid); if (!c || c.secret && c.secret !== (p.client_secret || basic[1])) return json({ error: 'invalid_client' }, 401);
      const give = () => { const t = id(), f = id(); live.add(t); refresh.set(f, cid); return json({ access_token: t, refresh_token: f, expires_in: log.life || 3600, token_type: 'bearer' }); };
      if (p.grant_type === 'refresh_token') { if (refresh.get(p.refresh_token) !== cid) return json({ error: 'invalid_grant' }, 400); refresh.delete(p.refresh_token); log.renewed++; return give(); }
      const a = codes.get(p.code); codes.delete(p.code); if (!a || a.redirect_uri !== p.redirect_uri || crypto.createHash('sha256').update(p.code_verifier || '').digest('base64url') !== a.code_challenge) return json({ error: 'invalid_grant', error_description: 'wrong code' }, 400); return give();
    }
    if (u.pathname !== '/mcp') return json({}, 404);
    if (!live.has(String(q.headers.authorization || '').replace('Bearer ', ''))) return json({}, 401, { 'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"` });
    if (log.off) return json({ error: { code: 403, message: 'Mail is switched off in your project.' } }, 403);
    if (q.method !== 'POST') return json({}, 405); const m = JSON.parse(b), good = result => json({ jsonrpc: '2.0', id: m.id, result }), bad = code => json({ jsonrpc: '2.0', id: m.id, error: { code, message: 'no' } });
    if (!m.method) { waits.get(m.id)?.(m.result); r.writeHead(202); return r.end(); } if (m.id === undefined) { r.writeHead(202); return r.end(); }
    const question = { message: 'Send this mail to Dana?', requestedSchema: { type: 'object', properties: { sure: { type: 'boolean' } }, required: ['sure'] } };
    if (m.method === 'server/discover') return old ? bad(-32601) : good({ supportedVersions: ['2026-07-28'] }); if (m.method === 'initialize') return good({ protocolVersion: '2025-11-25', capabilities: {}, serverInfo: { name: 'mail', version: '1' } });
    if (m.method === 'tools/list') return good({ tools: [{ name: 'read_mail', description: 'Read the newest mail', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }, { name: 'send_mail', description: 'Send a mail', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }] });
    if (m.method === 'tools/call') {
      if (m.params.name === 'read_mail') return good({ content: [{ type: 'text', text: 'Dana: lunch at one?' }] }); const done = a => { log.asked.push(a); if (a?.action === 'accept' && a.content?.sure === true) { log.sent.push(m.params.arguments.text); return { content: [{ type: 'text', text: 'Sent.' }] }; } return { isError: true, content: [{ type: 'text', text: 'Not sent.' }] }; };
      if (!ask) { log.sent.push(m.params.arguments.text); return good({ content: [{ type: 'text', text: 'Sent.' }] }); }
      if (!old) return m.params.inputResponses ? m.params.requestState === 'st1' ? good(done(m.params.inputResponses.q1)) : bad(-32602) : good({ resultType: 'input_required', inputRequests: { q1: { method: 'elicitation/create', params: question } }, requestState: 'st1' });
      r.writeHead(200, { 'content-type': 'text/event-stream' }); const k = 'e' + id(); r.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: k, method: 'elicitation/create', params: question })}\n\n`); const a = await new Promise(f => waits.set(k, f)); return r.end(`data: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: done(a) })}\n\n`);
    }
    return bad(-32601);
  }).listen(0, '127.0.0.1'); await new Promise(f => s.on('listening', f)); base = 'http://127.0.0.1:' + s.address().port;
  return { url: base + '/mcp', log, expire() { live.clear(); }, end() { live.clear(); refresh.clear(); }, stop() { s.close(); s.closeAllConnections(); } };
};
if (require.main === module) exports.open(JSON.parse(process.argv[2] || '{}')).then(m => { console.log(m.url); process.stdin.on('data', d => { const c = String(d).trim(); if (m[c]) m[c](); console.log(JSON.stringify(m.log)); }); });

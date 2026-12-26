'use strict';
// A stand-in for GitHub's gist API: tokens, ETags, and a place to look at what GitHub would see.
const http = require('node:http');
module.exports = async () => {
  const gists = new Map(); let n = 0, reads = 0, writes = 0;
  const s = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c;
    const send = (code, o, h = {}) => { r.writeHead(code, { 'content-type': 'application/json', ...h }); r.end(o === undefined ? undefined : JSON.stringify(o)); };
    if (q.headers.authorization !== 'Bearer ghp_test') return send(401, {});
    const method = q.headers['x-http-method-override'] || q.method, id = q.url.split('?')[0].split('/')[2], g = gists.get(id);
    if (method === 'GET' && !id) return send(200, [...gists.values()].map(({ files, ...x }) => ({ ...x, files: Object.fromEntries(Object.keys(files).map(k => [k, { filename: k }])) })));
    if (method === 'POST' && !id) { const x = { id: 'g' + ++n, created_at: new Date(1e12 + n * 1000).toISOString(), rev: 1, public: JSON.parse(b).public, files: JSON.parse(b).files }; gists.set(x.id, x); return send(201, x); }
    if (!g) return send(404, {});
    if (method === 'GET') { reads++; const tag = `"${g.rev}"`; return q.headers['if-none-match'] === tag ? send(304) : send(200, g, { etag: tag }); }
    if (method === 'PATCH') { writes++; Object.assign(g.files, JSON.parse(b).files); g.rev++; return send(200, g); }
    if (method === 'DELETE') { gists.delete(id); return send(204); }
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); s.unref();
  return { url: 'http://127.0.0.1:' + s.address().port, dump: () => [...gists.values()], counts: () => ({ reads, writes }), close: () => { s.close(); s.closeAllConnections(); } };
};
// A stand-in for Google: the sign-in page that sends the browser back, short-lived access tokens, and Drive's hidden app folder.
module.exports.google = async () => {
  const files = new Map(), names = new Map(), crypto = require('node:crypto'); let n = 0, writes = 0, asked = {}, deny = false, forge = false, access = 'none', good = new Set(), gone = false, refreshes = 0;
  const s = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c;
    const send = (code, o) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(o === undefined ? undefined : typeof o === 'string' ? o : JSON.stringify(o)); };
    const u = new URL(q.url, 'http://x'), f = Object.fromEntries(new URLSearchParams(b)), method = q.headers['x-http-method-override'] || q.method;
    const back = (to, o) => { const w = new URL(to); for (const [k, v] of Object.entries(o)) w.searchParams.set(k, v); r.writeHead(302, { location: w.href }); r.end(); }, p = Object.fromEntries(u.searchParams);
    if (u.pathname === '/o/oauth2/v2/auth') { if (!p.client_id || p.scope !== 'https://www.googleapis.com/auth/drive.appdata' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(p.redirect_uri) || p.code_challenge_method !== 'S256') return send(400, {}); if (deny) return back(p.redirect_uri, { error: 'access_denied', state: p.state }); asked = p; return back(p.redirect_uri, { code: 'ac', state: forge ? 'other' : p.state }); }
    if (u.pathname === '/auth') { asked = p; return back(p.callback_url, { code: 'orc', state: p.state }); }
    if (u.pathname === '/api/v1/auth/keys') { const j = JSON.parse(b); return j.code === 'orc' && crypto.createHash('sha256').update(j.code_verifier).digest('base64url') === asked.code_challenge ? send(200, { key: 'sk-or-made' }) : send(403, {}); }
    if (u.pathname === '/token') {
      if (!f.client_secret) return send(400, { error: 'invalid_request', error_description: 'client_secret is missing.' });
      if (f.grant_type === 'refresh_token') { if (gone || f.refresh_token !== 'rt') return send(400, { error: 'invalid_grant' }); refreshes++; access = 'at' + ++n; good.add(access); return send(200, { access_token: access, expires_in: 3599, token_type: 'Bearer' }); }
      return f.grant_type === 'authorization_code' && f.code === 'ac' && f.redirect_uri === asked.redirect_uri && crypto.createHash('sha256').update(f.code_verifier || '').digest('base64url') === asked.code_challenge ? send(200, { access_token: 'x', refresh_token: 'rt', expires_in: 3599, scope: 'https://www.googleapis.com/auth/drive.appdata', token_type: 'Bearer' }) : send(400, { error: 'invalid_grant' });
    }
    if (!good.has(String(q.headers.authorization).slice(7)) && !(q.headers.authorization === 'Bearer phone-token' && !gone)) return send(401, {});
    const id = u.pathname.match(/\/files\/([^/]+)$/)?.[1], x = files.get(id);
    if (method === 'GET' && u.pathname === '/drive/v3/files') return u.searchParams.get('spaces') !== 'appDataFolder' || !/^name(=| contains )'[\w.-]+'$/.test(u.searchParams.get('q')) ? send(400, {}) : send(200, { files: [...files.keys()].filter(id => { const [, op, v] = u.searchParams.get('q').match(/^name(=| contains )'(.+)'$/); return op === '=' ? names.get(id) === v : names.get(id).startsWith(v); }).map(id => ({ id, name: names.get(id), md5Checksum: crypto.createHash('md5').update(files.get(id)).digest('hex') })) });
    if (method === 'POST' && u.pathname === '/upload/drive/v3/files' && u.searchParams.get('uploadType') === 'multipart') {
      const bound = q.headers['content-type'].match(/^multipart\/related; boundary=(.+)$/)[1], parts = b.split('--' + bound).slice(1, -1).map(p => p.slice(p.indexOf('\r\n\r\n') + 4, -2)), meta = JSON.parse(parts[0]);
      if (meta.parents?.[0] !== 'appDataFolder' || parts.length !== 2) return send(400, {}); const id = 'd' + ++n; files.set(id, parts[1]); names.set(id, meta.name); writes++; return send(200, { id });
    }
    if (!id || x === undefined) return send(404, {});
    if (method === 'GET') return u.searchParams.get('alt') === 'media' ? send(200, x) : send(200, { md5Checksum: crypto.createHash('md5').update(x).digest('hex') });
    if (method === 'PATCH' && u.pathname.startsWith('/upload/') && u.searchParams.get('uploadType') === 'media') { files.set(id, b); writes++; return send(200, { id }); }
    if (method === 'DELETE') { files.delete(id); return send(204); }
    send(400, {});
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); s.unref();
  return { url: 'http://127.0.0.1:' + s.address().port, set: o => { if ('deny' in o) deny = o.deny; if ('forge' in o) forge = o.forge; }, expire: () => good.clear(), revoke: () => { gone = true; good.clear(); }, texts: () => [...files.values()], names: () => [...files.keys()].map(id => names.get(id)), copy: (id, name) => { const k = 'dup' + ++n; files.set(k, [...files.entries()].find(([i]) => names.get(i) === name)[1]); names.set(k, name); }, dump: () => [...files.values()], counts: () => ({ writes, refreshes }), close: () => { s.close(); s.closeAllConnections(); } };
};

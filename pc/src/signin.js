'use strict';
/** Signs in to a connected service in the user's browser, the way the MCP standard says (OAuth 2.1 with PKCE), and keeps the sign-in fresh. The same as SignIn.java. */
const crypto = require('node:crypto');
const ask = async (u, o = {}) => { let r; try { r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(20000), ...o, headers: { accept: 'application/json', ...o.headers } }); } catch { throw new Error('The service did not answer.'); } return { ok: r.ok, status: r.status, head: r.headers.get('www-authenticate') || '', j: await r.json().catch(() => null) }; };
const first = async l => { for (const u of l) { const r = await ask(u).catch(() => null); if (r?.ok && r.j) return r.j; } return null; };
/** The well-known address that belongs to a path: the name goes between the host and the path. */
const known = (u, name) => { const x = new URL(u), p = x.pathname.replace(/\/$/, ''); return `${x.origin}/.well-known/${name}${p}`; };

/** Where a service wants people to sign in, and what it lets an app ask for. */
async function look(url) {
  const r = await ask(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'Krys', version: '1' } } }) });
  const said = k => new RegExp(`${k}="?([^",]+)`).exec(r.head)?.[1]?.trim(), res = await first([said('resource_metadata'), known(url, 'oauth-protected-resource'), new URL(url).origin + '/.well-known/oauth-protected-resource'].filter(Boolean));
  const at = res?.authorization_servers?.[0] || new URL(url).origin, as = await first([known(at, 'oauth-authorization-server'), known(at, 'openid-configuration'), at.replace(/\/$/, '') + '/.well-known/openid-configuration']);
  if (!as?.authorization_endpoint || !as.token_endpoint) throw new Error('This service has no sign-in that an app can use.');
  const scope = said('scope') || (res?.scopes_supported || []).join(' '), stay = (as.scopes_supported || []).includes('offline_access') && !scope.split(' ').includes('offline_access') ? ' offline_access' : ''; // without it some give no way to renew
  return { as, resource: res?.resource || url, scope: (scope + stay).trim() };
}

const form = (c, o) => { const h = { 'content-type': 'application/x-www-form-urlencoded' }, b = { ...o, client_id: c.id }; if (c.secret && c.how === 'client_secret_basic') h.authorization = 'Basic ' + Buffer.from(`${encodeURIComponent(c.id)}:${encodeURIComponent(c.secret)}`).toString('base64'); else if (c.secret) b.client_secret = c.secret; return { method: 'POST', headers: h, body: new URLSearchParams(b) }; };
const kept = (j, was) => ({ ...was, token: j.access_token, refresh: j.refresh_token || was.refresh || '', until: j.expires_in ? Date.now() + j.expires_in * 1000 : 0 });

/** One sign-in. browser(makeAddress): opens the address made for a redirect, and resolves to { query, redirect }. client: { id, secret } for a service that does not let apps register themselves. */
async function signIn(url, { browser, client = null, scope = '', extra = {} }) {
  const l = await look(url), verifier = crypto.randomBytes(48).toString('base64url'), state = crypto.randomBytes(16).toString('base64url'), want = scope || l.scope; let c = client && { ...client, how: 'client_secret_post' };
  const { query, redirect } = await browser(async back => {
    if (!c) {
      if (!l.as.registration_endpoint) throw new Error('This service takes only apps that were registered with it by hand.');
      const ways = l.as.token_endpoint_auth_methods_supported || [], r = await ask(l.as.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Krys', application_type: 'native', redirect_uris: [back], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: !ways.length || ways.includes('none') ? 'none' : ways[0], ...(want ? { scope: want } : {}) }) });
      if (!r.j?.client_id) throw new Error('This service does not take Krys.'); c = { id: r.j.client_id, secret: r.j.client_secret || '', how: r.j.token_endpoint_auth_method || 'client_secret_post' };
    }
    const u = new URL(l.as.authorization_endpoint); for (const [k, v] of Object.entries({ response_type: 'code', client_id: c.id, redirect_uri: back, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state, resource: l.resource, ...(want ? { scope: want } : {}), ...extra })) if (v) u.searchParams.set(k, v); return u.href;
  });
  if (query.get('error') || query.get('state') !== state) throw new Error(query.get('error') === 'access_denied' ? 'You did not allow it, so nothing was connected.' : `The sign-in was not finished${query.get('error_description') ? `: ${query.get('error_description')}` : '.'}`);
  const resource = 'resource' in extra ? extra.resource : l.resource, r = await ask(l.as.token_endpoint, form(c, { grant_type: 'authorization_code', code: query.get('code') || '', redirect_uri: redirect, code_verifier: verifier, ...(resource ? { resource } : {}) }));
  if (!r.j?.access_token) throw new Error(`The service did not finish the sign-in${r.j?.error_description ? `: ${r.j.error_description}` : '.'}`);
  return kept(r.j, { at: l.as.token_endpoint, client: c, resource });
}
/** A new token for a sign-in that ran out. Throws with ended: true when the user has to sign in again. */
async function renew(a) {
  const over = () => Object.assign(new Error('The sign-in has ended. Press Sign in.'), { ended: true }); if (!a.refresh) throw over();
  const r = await ask(a.at, form(a.client, { grant_type: 'refresh_token', refresh_token: a.refresh, ...(a.resource ? { resource: a.resource } : {}) })); if (r.j?.access_token) return kept(r.j, a);
  if (r.status === 400 || r.status === 401) throw over(); throw new Error('The service did not answer.');
}
module.exports = { signIn, renew, look };

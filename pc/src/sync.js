'use strict';
/** Keeps a Mind in step through one file in the user's own Google Drive or a secret GitHub gist. Either only ever sees ciphertext: AES-256-GCM, key from the passphrase by PBKDF2. */
const crypto = require('node:crypto'), http = require('node:http'), { promisify } = require('node:util');
const { Mind } = require('./mind');
const FILE = 'krys-sync.json', OLD = 'krys-history-', SEEN = 'krys-seen-', ROUNDS = 600000, AAD = Buffer.from('krys-sync-v1'), pbkdf2 = promisify(crypto.pbkdf2);

const derive = (pass, salt) => pbkdf2(pass.normalize('NFKC').trim(), salt, ROUNDS, 32, 'sha256');
function seal(doc, key, salt) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(AAD);
  const data = Buffer.concat([c.update(JSON.stringify(doc), 'utf8'), c.final(), c.getAuthTag()]);
  return JSON.stringify({ krys: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), data: data.toString('base64') });
}
function open(text, key) {
  const e = JSON.parse(text), b = Buffer.from(e.data, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(e.iv, 'base64'), { authTagLength: 16 });
  d.setAAD(AAD); d.setAuthTag(b.subarray(-16));
  try { return JSON.parse(Buffer.concat([d.update(b.subarray(0, -16)), d.final()]).toString('utf8')); } catch { throw new Error("That passphrase doesn't match the one on your other devices."); }
}

/** Where the locked copy lives. Each place can find, read, create, write and erase one file. */
class GitHub {
  constructor(token, base = 'https://api.github.com') { this.token = token; this.base = base; }
  async q(method, path, body, headers = {}) {
    let r;
    try {
      r = await fetch(this.base + path, { method, redirect: 'error', signal: AbortSignal.timeout(15000), body: body && JSON.stringify(body),
        headers: { authorization: 'Bearer ' + this.token, accept: 'application/vnd.github+json', 'x-github-api-version': '2026-03-10', 'user-agent': 'Krys', ...(body ? { 'content-type': 'application/json' } : {}), ...headers } });
    } catch { throw new Error("I can't reach GitHub right now."); }
    if (r.ok || r.status === 304) return r;
    throw fail(r.status, r.status === 401 ? "GitHub didn't accept that token. It may have expired." : r.status === 404 && method !== 'POST' ? 'The synced copy is gone.'
      : r.status === 403 || r.status === 404 ? 'GitHub refused. The token needs permission for gists.' : `GitHub returned error ${r.status}.`);
  }
  async find() {
    let found = null;
    for (let page = 1; page <= 10; page++) {
      const list = await (await this.q('GET', `/gists?per_page=100&page=${page}`)).json();
      for (const g of list) if (g.files?.[FILE] && (!found || g.created_at < found.created_at)) found = g;
      if (list.length < 100) break;
    }
    return found && found.id;
  }
  async read(id, tag) {
    const r = await this.q('GET', '/gists/' + id, undefined, tag ? { 'if-none-match': tag } : {});
    if (r.status === 304) return null;
    const f = (await r.json()).files?.[FILE]; if (!f || f.truncated) throw new Error(DAMAGED);
    return { text: f.content, tag: r.headers.get('etag') || '' };
  }
  async create(text) { return (await (await this.q('POST', '/gists', { description: 'Krys (encrypted)', public: false, files: { [FILE]: { content: text } } })).json()).id; }
  write(id, text) { return this.q('PATCH', '/gists/' + id, { files: { [FILE]: { content: text } } }); }
  erase(id) { return this.q('DELETE', '/gists/' + id); }
}

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
/** Waits on this computer for the browser to come back from a sign-in page. */
function loopback(address, go, stopped = () => false) {
  return new Promise((ok, no) => {
    let redirect, timer; const s = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (!u.searchParams.has('code') && !u.searchParams.has('error')) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Krys</title><body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#000;color:#eef4ff;font:20px system-ui"><h1 style="font-size:32px;margin:0 0 8px">' + (u.searchParams.has('code') ? 'You\'re in' : 'Nothing was changed') + '</h1><p style="margin:0;color:#98a3bd">You can close this page and go back to Krys.</p>'); end(ok, { query: u.searchParams, redirect }); });
    const end = (f, v) => { clearInterval(timer); setTimeout(() => { s.close(); s.closeAllConnections(); }, 300); f(v); }, until = Date.now() + 600000;
    s.on('error', no); s.listen(0, '127.0.0.1', () => { redirect = address(s.address().port); timer = setInterval(() => { if (stopped()) end(no, new Error('Signing in was cancelled.')); else if (Date.now() > until) end(no, new Error('Nobody finished signing in.')); }, 200); Promise.resolve(go(redirect)).catch(e => end(no, e)); });
  });
}

/** The user's own Google Drive, in the hidden folder only this app can open. The token is JSON: { client, secret, refresh }. */
class Google {
  constructor(token, base) { this.c = JSON.parse(token); this.api = base || 'https://www.googleapis.com'; this.auth = base || 'https://oauth2.googleapis.com'; this.access = ''; this.until = 0; }

  static async form(auth, path, o) {
    let r; try { r = await fetch(auth + path, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), body: new URLSearchParams(o) }); } catch { throw new Error(UNREACHED); }
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  }
  /** Signs in through the user's own browser and comes back by itself. open(url) shows the page. Resolves to the token to store. */
  static async signIn({ client, secret }, openUrl, { base, stopped, hint = '' } = {}) {
    const verifier = crypto.randomBytes(48).toString('base64url'), state = crypto.randomBytes(16).toString('base64url');
    const { query, redirect } = await loopback(port => `http://127.0.0.1:${port}`, r => openUrl((base || 'https://accounts.google.com') + '/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: client, redirect_uri: r, response_type: 'code', scope: SCOPE, state, access_type: 'offline', prompt: 'consent',
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...(hint ? { login_hint: hint } : {}) })), stopped);
    if (query.get('state') !== state) throw new Error("That answer didn't come from this sign-in. Try again.");
    if (query.get('error')) throw new Error(query.get('error') === 'access_denied' ? 'You chose not to allow it.' : 'Google said no: ' + query.get('error'));
    const r = await Google.form(base || 'https://oauth2.googleapis.com', '/token', { client_id: client, client_secret: secret, code: query.get('code') || '', code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect });
    if (!r.refresh_token) throw new Error('Google said no: ' + (r.error_description || r.error || r.status));
    if (r.scope && !r.scope.includes('drive.appdata')) throw new Error("The box for Krys's own folder wasn't ticked. Try again and tick it.");
    return JSON.stringify({ client, secret, refresh: r.refresh_token });
  }

  async q(method, path, body, type) {
    for (let again = false; ; again = true) {
      if (!this.access || Date.now() > this.until) {
        const t = await Google.form(this.auth, '/token', { client_id: this.c.client, client_secret: this.c.secret, refresh_token: this.c.refresh, grant_type: 'refresh_token' });
        if (!t.access_token) throw fail(t.status, t.error === 'invalid_grant' ? 'Google signed Krys out. Disconnect and sign in again.' : 'Google said no: ' + (t.error_description || t.error || t.status));
        this.access = t.access_token; this.until = Date.now() + ((t.expires_in || 3600) - 60) * 1000;
      }
      let r; try { r = await fetch(this.api + path, { method, redirect: 'error', signal: AbortSignal.timeout(20000), body, headers: { authorization: 'Bearer ' + this.access, ...(type ? { 'content-type': type } : {}) } }); } catch { throw new Error(UNREACHED); }
      if (r.ok) return r;
      if (r.status === 401 && !again) { this.access = ''; continue; }
      const e = await r.text();
      throw fail(r.status, r.status === 404 ? 'The synced copy is gone.' : /accessNotConfigured|SERVICE_DISABLED/.test(e) ? 'The Google Drive API is still off in your Google Cloud project. Turn it on, wait a minute and try again.' : /storageQuota/.test(e) ? 'Your Google Drive is full.' : `Google Drive returned error ${r.status}.`);
    }
  }
  async find() { return (await (await this.q('GET', `/drive/v3/files?spaces=appDataFolder&orderBy=createdTime&fields=files(id)&q=${encodeURIComponent(`name='${FILE}'`)}`)).json()).files?.[0]?.id || null; }
  async read(id, tag) {
    const now = (await (await this.q('GET', `/drive/v3/files/${id}?fields=md5Checksum`)).json()).md5Checksum || '';
    return now && now === tag ? null : { text: await (await this.q('GET', `/drive/v3/files/${id}?alt=media`)).text(), tag: now };
  }
  async create(text, name = FILE) {
    const b = 'krys' + crypto.randomBytes(12).toString('hex'), part = 'Content-Type: application/json; charset=UTF-8\r\n\r\n';
    return (await (await this.q('POST', '/upload/drive/v3/files?uploadType=multipart&fields=id', `--${b}\r\n${part}${JSON.stringify({ name, parents: ['appDataFolder'] })}\r\n--${b}\r\n${part}${text}\r\n--${b}--`, 'multipart/related; boundary=' + b)).json()).id;
  }
  write(id, text) { return this.q('PATCH', `/upload/drive/v3/files/${id}?uploadType=media&fields=id`, text, 'application/json'); }
  async erase(id) { for (const f of await this.files('krys-')) if (f.id !== id) await this.q('DELETE', '/drive/v3/files/' + f.id); return this.q('DELETE', '/drive/v3/files/' + id); }
  async files(start = OLD) { return (await (await this.q('GET', `/drive/v3/files?spaces=appDataFolder&orderBy=createdTime&pageSize=1000&fields=files(id,name,md5Checksum)&q=${encodeURIComponent(`name contains '${start}'`)}`)).json()).files || []; }
}
const DAMAGED = 'The synced copy is damaged. Erase it and connect again.', UNREACHED = "I can't reach Google right now.", fail = (status, m) => Object.assign(new Error(m), { status });
const place = (token, base) => token.startsWith('{') ? new Google(token, base) : new GitHub(token, base);

const JOIN = 'krys-join-', KEYS = 'krys-keys.json', spki = k => k.export({ type: 'spki', format: 'der' });
/** Six digits both devices show, so that the user approves the right one. Slow on purpose, so a look-alike can't be searched for in time. */
const digits = async pub => String((await pbkdf2(pub, 'krys-code-v1', 200000, 4, 'sha256')).readUInt32BE() % 1e6).padStart(6, '0').replace(/(...)/, '$1 ');
const wrapKey = (mine, theirs, a, b) => crypto.createHash('sha256').update('krys-join-v1').update(crypto.diffieHellman({ privateKey: mine, publicKey: crypto.createPublicKey({ key: Buffer.from(theirs, 'base64'), format: 'der', type: 'spki' }) })).update(a).update(b).digest();

class Sync {
  /** Joins the user's other devices, or is the first. The first makes the key; the others get it from a device the user already has, once they say yes there.
   *  Google never sees the key. waiting(code) runs while the answer is awaited. fresh: forget the old copy and start again. */
  static async join(token, mind, { base, name, waiting = () => {}, stopped = () => false, fresh = false, every = 3000 } = {}) {
    const at = place(token, base); let found = await at.find(); if (found && fresh) { await at.erase(found); found = null; }
    if (!found) {
      const key = crypto.randomBytes(32), salt = crypto.randomBytes(16), id = await at.create(seal(mind.d, key, salt)); found = await at.find();
      if (found === id) return { token, id, key, salt, first: true };
      await at.q('DELETE', '/drive/v3/files/' + id); // another device was first after all
    }
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), pub = spki(publicKey).toString('base64');
    const id = await at.create(JSON.stringify({ v: 1, name, t: Date.now(), pub }), JOIN + crypto.randomBytes(8).toString('hex') + '.json');
    try {
      waiting(await digits(pub));
      for (const end = Date.now() + 900000; Date.now() < end;) {
        await new Promise(r => setTimeout(r, every)); if (stopped()) throw new Error('Joining was cancelled.');
        let a; try { a = JSON.parse((await at.read(id)).text); } catch (e) { if (e.status === 404) throw new Error('The request was removed. Try again.'); continue; }
        if (a.no) throw new Error("The other device said no."); if (!a.key) continue;
        const { k } = open(a.key, wrapKey(privateKey, a.pub2, a.pub2, pub)), key = Buffer.from(k, 'base64'), { text } = await at.read(found); open(text, key);
        return { token, id: found, key, salt: Buffer.from(JSON.parse(text).salt, 'base64') };
      }
      throw new Error('No other device answered. Open Krys on one and try again.');
    } finally { await at.q('DELETE', '/drive/v3/files/' + id).catch(() => {}); }
  }
  /** Devices waiting to be let in. */
  async joins() {
    if (!this.google) return []; const out = [];
    for (const f of await this.at.files(JOIN)) { let j; try { j = JSON.parse((await this.at.read(f.id)).text); } catch { continue; }
      if (Date.now() - j.t > 864e5) await this.at.q('DELETE', '/drive/v3/files/' + f.id).catch(() => {}); else if (!j.key && !j.no && Date.now() - j.t < 36e5) out.push({ id: f.id, name: String(j.name || 'A device').slice(0, 40), code: await digits(j.pub), j }); }
    return out;
  }
  async answer(r, yes) {
    if (!yes) return this.at.write(r.id, JSON.stringify({ ...r.j, no: 1 }));
    const e = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), pub2 = spki(e.publicKey).toString('base64');
    return this.at.write(r.id, JSON.stringify({ ...r.j, pub2, key: seal({ k: this.link.key.toString('base64') }, wrapKey(e.privateKey, r.j.pub, pub2, r.j.pub), this.link.salt) }));
  }
  /** AI keys and chosen models, shared between approved devices only. mine: name -> { t, v }. Resolves to whatever is newer elsewhere. */
  async secrets(mine) {
    if (!this.google) return {}; const f = (await this.at.files(KEYS))[0]; if (f && f.md5Checksum === this.keysTag && JSON.stringify(mine) === this.keysMine) return {};
    const theirs = f ? open((await this.at.read(f.id)).text, this.link.key) : {}, all = { ...theirs }, news = {}; let send = !f && Object.keys(mine).length;
    for (const [k, x] of Object.entries(mine)) if (!all[k] || x.t > all[k].t) { all[k] = x; send = true; } for (const [k, x] of Object.entries(all)) if (!mine[k] || x.t > mine[k].t) news[k] = x;
    let tag = f?.md5Checksum; if (send) { const text = seal(all, this.link.key, this.link.salt); if (f) await this.at.write(f.id, text); else await this.at.create(text, KEYS); tag = crypto.createHash('md5').update(text).digest('hex'); }
    this.keysTag = tag; this.keysMine = JSON.stringify({ ...mine, ...news }); return news;
  }
  /** link: { token, id, key, salt } with key and salt as Buffers */
  constructor(link, base) { this.link = link; this.at = place(link.token, base); this.tag = ''; this.remote = null; }
  get google() { return this.at instanceof Google; }

  /** Joins the copy your other devices use, or starts it. Returns the link to store. */
  static async connect(token, pass, mind, base) {
    token = token.trim(); Sync.checkPass(pass);
    const at = place(token, base), found = await at.find();
    if (found) {
      const { text } = await at.read(found); let salt; try { salt = Buffer.from(JSON.parse(text).salt, 'base64'); } catch { throw new Error(DAMAGED); }
      const key = await derive(pass, salt); open(text, key);
      return { token, id: found, key, salt };
    }
    const salt = crypto.randomBytes(16), key = await derive(pass, salt);
    return { token, id: await at.create(seal(mind.d, key, salt)), key, salt };
  }
  static checkPass(pass) { if (pass.trim().length < 12) throw new Error('Use a passphrase of at least 12 characters, such as four random words.'); }

  /** Pull, merge, and push only when the shared copy lacks something. Resolves to true if the mind changed. */
  async run(mind) {
    const { id, key, salt } = this.link, r = await this.at.read(id, this.tag);
    let changed = false;
    if (r) { const remote = new Mind(open(r.text, key)); remote.tidy(); this.remote = remote.mark(); this.tag = r.tag; changed = mind.merge(remote.d); }
    const mark = mind.mark();
    if (mark !== this.remote) { await this.at.write(id, seal(mind.d, key, salt)); this.remote = mark; this.tag = ''; }
    return changed;
  }
  /** The full history, one file a month, Google Drive only. seen: month -> what the shared copy looked like last time. */
  async history(h, seen, wiped = 0) {
    if (!this.google) return false;
    const { key, salt } = this.link, months = {}; let changed = 0;
    for (const f of await this.at.files()) (months[f.name.slice(OLD.length, OLD.length + 7)] ||= []).push(f);
    for (const m of new Set([...Object.keys(months), ...h.dirty])) {
      const fs = months[m] || [], tag = fs.map(f => f.md5Checksum).join(); if (seen[m] === tag && !h.dirty.has(m)) continue;
      const there = new Set(); for (const f of fs) { const turns = open((await this.at.read(f.id)).text, key).turns; turns.forEach(t => there.add(t.id)); changed += h.add(turns, wiped); }
      const mine = h.doc(m), text = mine.length !== there.size || mine.some(t => !there.has(t.id)) || fs.length > 1 ? seal({ v: 1, turns: mine }, key, salt) : null;
      if (text) { if (fs.length) { await this.at.write(fs[0].id, text); for (const f of fs.slice(1)) await this.at.q('DELETE', '/drive/v3/files/' + f.id); } else await this.at.create(text, `${OLD}${m}.json`); }
      seen[m] = text ? crypto.createHash('md5').update(text).digest('hex') : tag; if (JSON.stringify(h.doc(m)) === JSON.stringify(mine)) h.dirty.delete(m); else h.dirty.add(m);
    }
    return changed > 0;
  }
  /** Screen memory, one file per day and device, Google Drive only. A device that has it off still erases what the user erased. */
  async screens(s, on) {
    if (!this.google) return false; const { key, salt } = this.link, there = {}; let changed = false;
    for (const f of await this.at.files(SEEN)) { const n = f.name.slice(SEEN.length, -5); if (there[n]) await this.at.q('DELETE', '/drive/v3/files/' + f.id); else there[n] = f; }
    for (const [n, f] of Object.entries(there)) if (s.tags[n] !== f.md5Checksum && !s.dirty.has(n)) { s.take(n, open((await this.at.read(f.id)).text, key)); s.tags[n] = f.md5Checksum; changed = true; }
    s.tidy();
    for (const n of [...s.dirty]) { const doc = s.doc(n), f = there[n];
      if (!doc) { if (f) await this.at.q('DELETE', '/drive/v3/files/' + f.id); delete s.tags[n]; }
      else if (on || f) { const text = seal(doc, key, salt); if (f) await this.at.write(f.id, text); else await this.at.create(text, `${SEEN}${n}.json`); s.tags[n] = crypto.createHash('md5').update(text).digest('hex'); }
      s.dirty.delete(n); }
    s.state(); return changed;
  }
  erase() { return this.at.erase(this.link.id); }
}
module.exports = { Sync, Google, loopback, seal, open, derive };

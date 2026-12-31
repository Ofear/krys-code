'use strict';
const fs = require('node:fs'), path = require('node:path');
const { Mind, SHARED } = require('./mind'), { Sync } = require('./sync'), { History } = require('./history');
/** A name of its own for every file put aside: two within the same millisecond must not overwrite each other. */
let asides = 0; const putAside = p => `${p}.aside-${Date.now()}-${process.pid}-${++asides}`;
/** The PC's copy of the mind: kept encrypted on disk, synced in the background when connected. */
class Brain {
  constructor({ file, store, device, base, onChange = () => {} }) {
    Object.assign(this, { file, store, device, base, onChange, error: '', at: 0, running: null, again: false });
    this.mind = new Mind(); this.locked = 0; this.reopened = [];
    // A keychain that isn't open yet, for example right after signing in to the computer, must never cost the user their memory. What can't be read is put aside untouched, and joined in at the first start that can read it.
    const dir = path.dirname(file), base_ = path.basename(file); let all = []; try { all = fs.readdirSync(dir).filter(f => f === base_ || f.startsWith(base_ + '.aside-')); } catch { /* first run */ }
    for (const f of all) { const p = path.join(dir, f); try { this.mind.merge(this.read(p)); if (f !== base_) this.reopened.push(p); } catch { this.locked++; if (f === base_) try { fs.renameSync(p, putAside(p)); } catch { this.frozen = true; } } }
    if (this.reopened.length) { this.save(); for (const p of this.reopened) fs.rmSync(p, { force: true }); }
    // this device's own settings count only where nothing newer is known
    for (const k of SHARED) if (this.mind.get(k) === undefined && store.d[k] !== undefined) this.mind.set(k, this.out(k), 1);
    this.openHistory(); this.link();
  }
  read(p) { return JSON.parse(this.store.safe.decryptString(Buffer.from(fs.readFileSync(p, 'utf8'), 'base64'))); }
  openHistory() { // one encrypted file a month, next to the mind
    this.dir = this.file + '-history'; this.old = new History(); this.seen = {};
    const back = []; let files = []; try { files = fs.readdirSync(this.dir); } catch { /* first run */ }
    for (const f of files) { const p = path.join(this.dir, f), aside = f.includes('.aside-');
      try { const j = this.read(p); if (f === 'state') { this.seen = j.seen; this.pendingDirty = j.dirty; } else if (!f.startsWith('state')) this.old.add(j); if (aside) back.push(p); } catch { this.locked++; if (!aside) try { fs.renameSync(p, putAside(p)); } catch { /* stays */ } } }
    const again = back.length > 0; this.old.dirty = new Set(again ? Object.keys(this.old.months) : this.pendingDirty || []); this.unsaved = new Set(); this.gather(); if (again) { this.saveHistory(true); for (const p of back) fs.rmSync(p, { force: true }); }
  }
  /** Everything in the shared conversation belongs to the history too, whichever device it came from. */
  gather() { const w = this.mind.get('wiped') || 0, was = new Set(this.old.dirty); for (const m of this.old.setDeleted(this.mind.deletedHistory())) this.unsaved.add(m); this.old.wipe(w); this.old.add(this.mind.d.turns, w); for (const m of this.old.dirty) if (!was.has(m)) this.unsaved.add(m); this.saveHistory(); }
  saveHistory(all) {
    const put = (n, o) => fs.writeFileSync(path.join(this.dir, n), this.store.safe.encryptString(JSON.stringify(o)).toString('base64'), { mode: 0o600 });
    try { fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 }); for (const m of all ? Object.keys(this.old.months) : this.unsaved) put(m, this.old.doc(m)); put('state', { seen: this.seen, dirty: [...this.old.dirty] }); this.unsaved.clear(); } catch { /* without a keychain it lives in memory only */ }
  }
  /** Keeps an exchange. */
  said(q, a, did) { this.mind.heardName(q); this.keepOld(this.mind.add(q, a, this.device, { did })); }
  /** A request that never got its answer: kept for the user to find, but not part of the conversation. how: failed or stopped. */
  unanswered(q, how, did = []) { this.keepOld({ id: require('node:crypto').randomBytes(6).toString('hex'), t: Date.now(), d: this.device, q: String(q), a: '', s: how, ...(did.length ? { did } : {}) }); }
  keepOld(t) { this.old.add([t]); this.unsaved.add(new Date(t.t).toISOString().slice(0, 7)); this.saveHistory(); this.changed(); }
  deleteHistory(id) { if (!this.old.all().some(x => x.id === id)) return; this.mind.deleteHistory(id); this.gather(); this.saveHistory(true); this.changed(); }
  wipeHistory() { this.mind.set('wiped', this.mind.now()); this.mind.newChat(); this.gather(); this.saveHistory(true); this.changed(); }

  out(k) { const v = this.store.get(k); return k === 'voice' && v === 'system' ? 'own' : v; }
  link() {
    this.sync = null;
    try { const l = JSON.parse(this.store.key('sync')); this.sync = new Sync({ ...l, key: Buffer.from(l.key, 'base64'), salt: Buffer.from(l.salt, 'base64') }, this.base); } catch { /* not connected */ }
  }
  save() { if (this.frozen) return; try { fs.writeFileSync(this.file + '.tmp', this.store.safe.encryptString(JSON.stringify(this.mind.d)).toString('base64'), { mode: 0o600 }); fs.renameSync(this.file + '.tmp', this.file); } catch { /* without a keychain it lives in memory only */ } }
  /** Call after any change made here. */
  changed() { this.save(); this.onChange(); clearTimeout(this.timer); this.timer = setTimeout(() => this.pull(), 400); }
  setting(k) { if (SHARED.includes(k)) { this.mind.set(k, this.out(k)); if (k === 'gender') this.mind.set('voice', this.out('voice')); this.changed(); } }

  /** Brings both sides level. Never throws; one run at a time. */
  pull() {
    if (!this.sync) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      do {
        this.again = false;
        try {
          if (await this.sync.run(this.mind)) { for (const k of SHARED) { const v = this.mind.get(k); if (v !== undefined) this.store.d[k] = v === 'own' ? 'system' : v; } this.store.save(); this.save(); }
          this.gather(); const late = await this.sync.history(this.old, this.seen, this.mind.get('wiped') || 0); this.saveHistory(late);
          if (this.screens && (this.screens.hurry || Date.now() - (this.screensAt || 0) > 300000)) { this.screens.hurry = false; this.screensAt = Date.now(); await this.sync.screens(this.screens, this.store.get('seen')); }
          const news = await this.sync.secrets(this.store.shared()); if (Object.keys(news).length) this.store.takeShared(news);
          this.error = ''; this.at = Date.now();
        } catch (e) { this.error = e.message; if (e.status === 404) this.disconnect(); }
      } while (this.again && this.sync);
    })().finally(() => { this.running = null; this.onChange(); });
    return this.running;
  }
  /** One button: joins the user's other devices, or is the first. */
  async join(token, o) { await this.keep(await Sync.join(token, this.mind, { base: this.base, name: this.device, ...o })); }
  async connect(token, pass) { await this.keep(await Sync.connect(token, pass, this.mind, this.base)); }
  async keep(l) {
    this.store.setKey('sync', JSON.stringify({ ...l, key: l.key.toString('base64'), salt: l.salt.toString('base64') }));
    this.error = ''; this.link(); await this.pull();
    if (this.error) throw new Error(this.error);
  }
  disconnect() { this.sync = null; if (this.screens) { this.screens.tags = {}; for (const n of this.screens.names()) if (n.endsWith('~' + this.screens.me)) this.screens.dirty.add(n); } this.seen = {}; for (const m of Object.keys(this.old.months)) this.old.dirty.add(m); this.saveHistory(); this.at = 0; this.store.dropKey('sync'); }
  async erase() { if (this.sync) await this.sync.erase(); this.disconnect(); }
  view() { return { on: !!this.sync, locked: this.locked > 0, where: this.sync?.google ? 'Google' : 'GitHub', at: this.at, error: this.error, memories: this.mind.memories().map(m => ({ id: m.id, text: m.x, learned: !!m.l, read: !!m.s, before: m.w || '' })), turns: this.mind.d.turns.length, history: this.old.size }; }
}
module.exports = { Brain };

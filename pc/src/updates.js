'use strict';
/** Knows this version, looks for a newer one twice a day or when asked, and says plainly how that went.
 *  state: idle, checking, newest, loading, ready, failed. `ready` means the user can press Update now. */
const RELEASES = 'https://github.com/Ofear/krys-code/releases', LATEST = 'https://api.github.com/repos/Ofear/krys-code/releases/latest';
const newer = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }) > 0;
class Updates {
  /** o: { now, updater (or null when this copy can't replace itself), get(url) -> json, changed(), own: false when run from source } */
  constructor(o) {
    Object.assign(this, { state: 'idle', next: '', percent: 0, at: 0, why: '', updater: null, own: true, get: async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); } }, o);
    const u = this.updater; if (!u) return;
    u.on('update-available', i => this.to('loading', { next: i.version, percent: 0 }));
    u.on('download-progress', p => { const n = Math.floor(p.percent || 0); if (this.state === 'loading' && n >= this.percent + 2) this.to('loading', { percent: n }); });
    u.on('update-not-available', () => { if (this.state !== 'ready') this.to('newest', { at: Date.now() }); });
    u.on('update-downloaded', i => this.to('ready', { next: i.version, at: Date.now() }));
    u.on('error', e => this.fail(e));
  }
  to(state, more = {}) { Object.assign(this, { state, why: '' }, more); this.changed(); }
  fail(e) { if (this.state === 'ready') return; const m = String(e?.message || e); this.to('failed', { why: /ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|ERR_INTERNET|ERR_NAME|ERR_NETWORK|ERR_CONNECTION|ERR_PROXY|ERR_ADDRESS|fetch failed|timeout|aborted/i.test(m) ? 'No connection to the update server' : /403|429/.test(m) ? 'The update server is busy. Try again in an hour' : 'The update server gave no usable answer' }); }
  async check() {
    if (this.state === 'checking' || this.state === 'loading' || this.state === 'ready') return;
    this.to('checking');
    try {
      if (this.updater) { const r = await this.updater.checkForUpdates(); r?.downloadPromise?.catch(() => {}); if (this.state === 'checking') this.to('newest', { at: Date.now() }); return; } // the events tell the rest
      const v = String((await this.get(LATEST)).tag_name || '').replace(/^v/, ''); if (!/^\d+\.\d+/.test(v)) throw new Error('no version');
      if (newer(v, this.now)) this.to('ready', { next: v, at: Date.now() }); else this.to('newest', { at: Date.now() });
    } catch (e) { this.fail(e); }
  }
  get ready() { return this.state === 'ready' ? this.next : ''; }
  view() { return { state: this.state, next: this.next, percent: this.percent, at: this.at, why: this.why, self: !!this.updater, own: this.own }; }
}
module.exports = { Updates, RELEASES, newer };

'use strict';
/** Lets the user's own devices do things for each other, through the same hidden Drive folder and key as everything else. Each task is two small encrypted files: the asking side writes one, the working side the other.
 *  A device takes tasks only after its own switch is turned on, on that device. The same protocol as Reach.java. */
const { randomBytes } = require('node:crypto'), { seal, open } = require('./sync');
const DEV = 'krys-dev-', DO = 'krys-do-', FRESH = 600000, sleep = ms => new Promise(r => setTimeout(r, ms));

class Reach {
  /** sync() the live connection or null. me: { id, name }. allowed() this device's own switch. work(task) does one task here. seen: { get, set } remembers finished ids. */
  constructor(o) { Object.assign(this, { devices: [], busy: false, beat: 1200, wait: 45000, told: 0 }, o); }
  get at() { const s = this.sync(); return s?.google ? s.at : null; }
  put(o) { const l = this.sync().link; return seal(o, l.key, l.salt); }
  async take(id) { return open((await this.at.read(id)).text, this.sync().link.key); }
  del(id) { return this.at?.q('DELETE', '/drive/v3/files/' + id).catch(() => {}); }

  /** One look at the folder: says this device is here, learns who else is, and picks up a task meant for it. */
  async look() {
    if (!this.at || this.looking) return; this.looking = true;
    try {
      const all = await this.at.files('krys-d'), mine = all.find(f => f.name === `${DEV}${this.me.id}.json`), on = this.allowed();
      if (on && (!mine || Date.now() - this.told > 240000)) { const t = this.put({ v: 1, ...this.me, t: Date.now() }); if (mine) await this.at.write(mine.id, t); else await this.at.create(t, `${DEV}${this.me.id}.json`); this.told = Date.now(); }
      else if (!on && mine) { await this.del(mine.id); this.told = 0; }
      const out = []; for (const f of all) if (f.name.startsWith(DEV) && f !== mine) { const known = this.devices.find(d => d.tag === f.md5Checksum); if (known) { out.push(known); continue; } try { const d = await this.take(f.id); if (Date.now() - d.t > 30 * 864e5) await this.del(f.id); else out.push({ id: String(d.id), name: String(d.name).slice(0, 40), t: d.t, tag: f.md5Checksum }); } catch { /* another key, or gone */ } }
      this.devices = out;
      if (on && !this.busy) for (const f of all) if (f.name.startsWith(DO) && f.name.endsWith('-a.json')) { let j; try { j = await this.take(f.id); } catch { continue; }
        if (Date.now() - j.t > FRESH * 6) { await this.del(f.id); continue; }
        if (j.to !== this.me.id || Math.abs(Date.now() - j.t) > FRESH || this.seen.get().includes(j.id) || f.name !== `${DO}${j.id}-a.json`) continue;
        this.seen.set([...this.seen.get(), j.id].slice(-200)); this.serve(f.id, j); break; }
    } finally { this.looking = false; }
  }

  /** The working side. */
  async serve(file, j) {
    this.busy = true; let mine, state = { v: 1, id: j.id, state: 'working', status: '' }, dirty = false, over = false, n = 0, answers = {}; const stop = new AbortController(), waiting = new Map();
    const pump = async () => { while (!over) { await sleep(this.beat); try { if (dirty) { dirty = false; await this.at.write(mine, this.put(state)); } const a = await this.take(file); if (a.stop) stop.abort(); answers = a.answers || {}; for (const [k, f] of waiting) if (k in answers) { waiting.delete(k); f(answers[k]); } } catch (e) { if (e.status === 404) stop.abort(); } } };
    try {
      mine = await this.at.create(this.put(state), `${DO}${j.id}-b.json`); const p = pump();
      const say = s => { state.status = String(s).slice(0, 300); dirty = true; };
      const ask = (text, always) => new Promise(ok => { const k = String(++n); state.ask = { n: k, text: String(text).slice(0, 1200), always: always || '' }; dirty = true; waiting.set(k, v => { delete state.ask; dirty = true; ok(v); }); stop.signal.addEventListener('abort', () => ok(false), { once: true }); });
      let r; try { r = await this.work({ q: String(j.q).slice(0, 4000), said: String(j.said || '').slice(0, 2000), from: String(j.name || 'another device').slice(0, 40), say, ask, signal: stop.signal }); } catch (e) { r = { failed: e.message }; }
      over = true; await p; state = { v: 1, id: j.id, state: r.failed ? 'failed' : 'done', text: String(r.failed || r.text || '').slice(0, 12000), ...(r.pic && !r.failed ? { pic: r.pic } : {}) }; await this.at.write(mine, this.put(state)).catch(() => {});
    } catch { over = true; } finally { this.busy = false; setTimeout(() => mine && this.del(mine), 90000).unref?.(); }
  }

  /** The asking side. host: { status, confirm(text, always) }. Resolves to what to tell the AI. */
  async send(name, q, said, { status, confirm, signal }) {
    if (!this.at) return "NOT done: this device isn't linked to others. The user can link them in the settings, under Your devices.";
    await this.look().catch(() => {}); const d = this.devices.find(d => d.name === name); if (!d) return `NOT done: ${name} isn't there. On that device, under Your devices, "Let my other devices use this one" must be on.`;
    const id = randomBytes(9).toString('hex'), a = { v: 1, id, to: d.id, from: this.me.id, name: this.me.name, t: Date.now(), q, said, answers: {} }; let fa, fb, heard = Date.now(), asked = '', last = '';
    try {
      fa = await this.at.create(this.put(a), `${DO}${id}-a.json`); status(`Asking your ${name}…`);
      for (const end = Date.now() + 900000; Date.now() < end;) {
        await sleep(this.beat); if (signal?.aborted) { a.stop = 1; await this.at.write(fa, this.put(a)); await sleep(this.beat * 3); signal.throwIfAborted(); }
        let b; try { fb ||= (await this.at.files(`${DO}${id}-b`))[0]?.id; if (fb) b = await this.take(fb); } catch (e) { if (e.status === 404) return `NOT done: ${name} stopped answering.`; continue; }
        if (!b) { if (Date.now() - heard > this.wait) return `NOT done: ${name} didn't answer. It may be off, asleep or offline.`; continue; }
        if (b.state === 'done') return typeof b.pic === 'string' && b.pic.length < 4e6 ? { text: `On ${name}: ${b.text}`, pic: b.pic } : `On ${name}: ${b.text}`; if (b.state === 'failed') return `NOT done. ${name} says: ${b.text}`;
        if (b.ask && b.ask.n !== asked) { asked = b.ask.n; const v = await confirm(`On your ${name}: ${b.ask.text}`, b.ask.always); a.answers[asked] = v; await this.at.write(fa, this.put(a)); }
        else if (b.status && b.status !== last) status(`${name}: ${last = b.status}`);
      }
      a.stop = 1; await this.at.write(fa, this.put(a)); return `NOT done: it took ${name} too long.`;
    } finally { if (fa) setTimeout(() => this.del(fa), signal?.aborted ? 5000 : 0); if (fb) this.del(fb); }
  }
}
module.exports = { Reach };

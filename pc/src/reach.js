'use strict';
/** Lets the user's own devices do things for each other, through the same hidden Drive folder and key as everything else. Each task is two small encrypted files: the asking side writes one, the working side the other.
 *  While one works, the asking side can watch: it sets watch, and the working side then keeps its screen in a third encrypted file, replaced every couple of seconds and removed at the end.
 *  A device takes tasks only after its own switch is turned on, on that device. The same protocol as Reach.java. */
const { randomBytes, createHash } = require('node:crypto'), { seal, open } = require('./sync'), ident = require('./ident');
const DEV = 'krys-dev-', DO = 'krys-do-', FRESH = 600000, sleep = ms => new Promise(r => setTimeout(r, ms));

class Reach {
  /** sync() the live connection or null. me: { id, name }. allowed() this device's own switch. work(task) does one task here. seen: { get, set } remembers finished ids. frame(): this screen as a small JPEG in base64, or '' ; watched(from or ''): someone started or stopped watching. */
  /** keys: { pub, key } this device's own pair. pins: { get, set } the devices known here, by id: { pub, name, ok }. strict(): only a device allowed here may ask. noted(rule, what). */
  constructor(o) { Object.assign(this, { devices: [], busy: false, beat: 1200, pace: 1500, wait: 45000, frame: null, watched: () => {}, told: 0, keys: null, pins: { get: () => ({}), set: () => {} }, strict: () => false, noted: () => {} }, o); }
  /** This device's own keys now: given as they are, or as a way to get them, since a locked keychain opens later. */
  get pair() { try { return typeof this.keys === 'function' ? this.keys() : this.keys; } catch { return null; } }
  /** Is this request really from a device the user knows here? '' when it is, otherwise why not. A device seen for the first time is remembered; it counts at once only while the newer rules just note. */
  knows(j) {
    const pins = this.pins.get(), pin = pins[j.from], pub = String(j.pub || ''), name = String(j.name || 'another device').slice(0, 40);
    if (!j.sig || !pub) return 'it is not signed'; if (!ident.verify(pin?.pub || pub, ident.asked(j), j.sig)) return pin ? 'its key is not the one known here' : 'its signature is wrong';
    if (!pin) { this.pins.set({ ...pins, [j.from]: { pub, name, ok: !this.strict(), t: Date.now() } }); return this.strict() ? 'it is new here' : ''; }
    return pin.ok ? '' : 'it is not allowed here yet';
  }
  get at() { const s = this.sync(); return s?.google ? s.at : null; }
  put(o) { const l = this.sync().link; return seal(o, l.key, l.salt); }
  async take(id) { return open((await this.at.read(id)).text, this.sync().link.key); }
  del(id) { return this.at?.q('DELETE', '/drive/v3/files/' + id).catch(() => {}); }

  /** One look at the folder: says this device is here, learns who else is, and picks up a task meant for it. */
  async look() {
    if (!this.at || this.looking) return; this.looking = true;
    try {
      const all = await this.at.files('krys-d'), mine = all.find(f => f.name === `${DEV}${this.me.id}.json`), on = this.allowed();
      if (on && (!mine || Date.now() - this.told > 240000)) { const t = this.put({ v: 1, ...this.me, t: Date.now(), ...(this.pair ? { pub: this.pair.pub } : {}) }); if (mine) await this.at.write(mine.id, t); else await this.at.create(t, `${DEV}${this.me.id}.json`); this.told = Date.now(); }
      else if (!on && mine) { await this.del(mine.id); this.told = 0; }
      const out = []; for (const f of all) if (f.name.startsWith(DEV) && f !== mine) { const known = this.devices.find(d => d.tag === f.md5Checksum); if (known) { out.push(known); continue; } try { const d = await this.take(f.id); if (Date.now() - d.t > 30 * 864e5) await this.del(f.id); else out.push({ id: String(d.id), name: String(d.name).slice(0, 40), t: d.t, tag: f.md5Checksum, pub: String(d.pub || '') }); } catch { /* another key, or gone */ } }
      this.devices = out;
      if (on && !this.busy) for (const f of all) if (f.name.startsWith(DO) && f.name.endsWith('-a.json')) { let j; try { j = await this.take(f.id); } catch { continue; }
        if (Date.now() - j.t > FRESH * 6) { await this.del(f.id); continue; }
        if (j.to !== this.me.id || Math.abs(Date.now() - j.t) > FRESH || this.seen.get().includes(j.id) || f.name !== `${DO}${j.id}-a.json`) continue;
        this.seen.set([...this.seen.get(), j.id].slice(-200)); const why = this.knows(j); if (why) this.noted('device', `${String(j.name || 'A device').slice(0, 40)}: ${why}`);
        if (why && this.strict()) { const text = `this ${this.me.name} does not take requests from your ${String(j.name || 'device').slice(0, 40)} yet, because ${why}. ${why === 'it is not signed' ? 'Krys there needs its newest version' : 'Allow it there, in the settings under Your devices'}.`; this.at.create(this.put(this.signed({ v: 1, id: j.id, state: 'failed', text })), `${DO}${j.id}-b.json`).then(id => setTimeout(() => this.del(id), 90000).unref?.(), () => {}); continue; }
        this.serve(f.id, j); break; }
    } finally { this.looking = false; }
  }

  /** An answer with this device's name under it. */
  signed(state) { const k = this.pair; return k && (state.state === 'done' || state.state === 'failed') ? { ...state, sig: ident.sign(k.key, ident.answered(state.id, state.state, state.text)) } : state; }
  /** The working side. */
  async serve(file, j) {
    this.busy = true; let mine, state = { v: 1, id: j.id, state: 'working', status: '', ...(this.frame ? { view: 1 } : {}) }, dirty = false, over = false, watch = false, film = null, n = 0, answers = {}; const stop = new AbortController(), waiting = new Map();
    const pump = async () => { while (!over) { await sleep(this.beat); try { if (dirty) { dirty = false; await this.at.write(mine, this.put(state)); } const a = await this.take(file); if (a.stop) stop.abort(); answers = a.answers || {}; if (this.frame && !!a.watch !== watch) { watch = !!a.watch; this.watched(watch ? String(j.name || 'another device').slice(0, 40) : ''); } for (const [k, f] of waiting) if (k in answers) { waiting.delete(k); f(answers[k]); } } catch (e) { if (e.status === 404) stop.abort(); } } };
    // Pictures only while someone watches, and only when something changed.
    const shoot = async last => { const s = await this.frame().catch(() => ''); if (!s) return; const h = createHash('md5').update(s).digest('hex'); if (h === shoot.was && !last) return; shoot.was = h; const t = this.put({ v: 1, id: j.id, n: shoot.n = (shoot.n || 0) + 1, jpeg: s }); if (film) await this.at.write(film, t); else { film = await this.at.create(t, `${DO}${j.id}-v.json`); state.film = film; dirty = true; } };
    const show = async () => { while (!over) { if (watch && !stop.signal.aborted) await shoot().catch(() => {}); await sleep(this.pace); } if (watch) await shoot(true).catch(() => {}); };
    try {
      mine = await this.at.create(this.put(state), `${DO}${j.id}-b.json`); const p = Promise.all([pump(), show()]);
      const say = s => { state.status = String(s).slice(0, 300); dirty = true; };
      const ask = (text, always) => new Promise(ok => { const k = String(++n); state.ask = { n: k, text: String(text).slice(0, 1200), always: always || '' }; dirty = true; waiting.set(k, v => { delete state.ask; dirty = true; ok(v); }); stop.signal.addEventListener('abort', () => ok(false), { once: true }); });
      let r; try { r = await this.work({ q: String(j.q).slice(0, 4000), said: String(j.said || '').slice(0, 2000), from: String(j.name || 'another device').slice(0, 40), say, ask, signal: stop.signal }); } catch (e) { r = { failed: e.message }; }
      over = true; await p; state = { v: 1, id: j.id, state: r.failed ? 'failed' : 'done', text: String(r.failed || r.text || '').slice(0, 12000), ...(r.pic && !r.failed ? { pic: r.pic } : {}), ...(r.did?.length ? { did: r.did.slice(0, 20) } : {}), ...(film ? { film } : {}) }; await this.at.write(mine, this.put(this.signed(state))).catch(() => {});
    } catch { over = true; } finally { this.busy = false; if (watch) this.watched(''); if (film) setTimeout(() => this.del(film), 30000).unref?.(); setTimeout(() => mine && this.del(mine), 90000).unref?.(); }
  }

  /** The asking side. host: { status, confirm(text, always), viewable({ start(onFrame), stop() } or null) }. onFrame gets { jpeg, n }, then null when it is over. Resolves to what to tell the AI. */
  async send(name, q, said, { status, confirm, signal, viewable = () => {}, did = () => {} }) {
    if (!this.at) return "NOT done: this device isn't linked to others. The user can link them in the settings, under Your devices.";
    await this.look().catch(() => {}); const d = this.devices.find(d => d.name === name); if (!d) return `NOT done: ${name} isn't there. On that device, under Your devices, "Let my other devices use this one" must be on.`;
    const id = randomBytes(9).toString('hex'), a = { v: 1, id, to: d.id, from: this.me.id, name: this.me.name, t: Date.now(), q, said, answers: {} }; const mine_ = this.pair; if (mine_) { a.pub = mine_.pub; a.sig = ident.sign(mine_.key, ident.asked(a)); }
    /** Did the answer come from the device that was asked? Its key is the one it showed when it was first seen here. */
    const theirs = b => { const pins = this.pins.get(), pub = pins[d.id]?.pub || d.pub; if (pub && !pins[d.id]) this.pins.set({ ...pins, [d.id]: { pub, name, ok: !this.strict(), t: Date.now() } }); const ok = !!pub && !!b.sig && ident.verify(pub, ident.answered(id, b.state, b.text), b.sig); if (!ok) this.noted('device', `${name}: its answer is not signed with the key known here`); return ok || !this.strict(); }; let fa, fb, heard = Date.now(), asked = '', last = '', film = '', on = null, offered = false, over = false, chain = Promise.resolve(); const save = () => (chain = chain.catch(() => {}).then(async () => { for (let i = 0; ; i++) try { return await this.at.write(fa, this.put(a)); } catch (e) { if (i > 2 || e.status === 404) throw e; await sleep(this.beat); } }));
    // Watching runs beside the task, so a question waiting for an answer doesn't freeze the picture.
    const eye = { start: f => { if (over) return; const mine = on = { f }; a.watch = 1; save().catch(() => {}); (async () => { let n = 0; while (on === mine) { if (!film && fb) try { film = String((await this.take(fb)).film || ''); } catch { /* not yet */ } if (film) try { const v = await this.take(film); if (v.n > n && typeof v.jpeg === 'string' && v.jpeg.length < 3e6) { n = v.n; if (on === mine) f({ jpeg: v.jpeg, n }); } } catch { /* the next one */ } await sleep(this.beat); } })(); }, stop: () => { if (!on) return; on = null; if (!over) { a.watch = 0; save().catch(() => {}); } } };
    const end_ = async () => { over = true; if (on) { const { f } = on; if (film) try { f({ ...(await this.take(film)), last: true }); } catch { /* the last one shown stays */ } on = null; f(null); } viewable(null); };
    try {
      fa = await this.at.create(this.put(a), `${DO}${id}-a.json`); status(`Asking your ${name}…`);
      for (const end = Date.now() + 900000; Date.now() < end;) {
        await sleep(this.beat); if (signal?.aborted) { a.stop = 1; await save(); await sleep(this.beat * 3); signal.throwIfAborted(); }
        let b; try { fb ||= (await this.at.files(`${DO}${id}-b`))[0]?.id; if (fb) b = await this.take(fb); } catch (e) { if (e.status === 404) return `NOT done: ${name} stopped answering.`; continue; }
        if (!b) { if (Date.now() - heard > this.wait) return `NOT done: ${name} didn't answer. It may be off, asleep or offline.`; continue; }
        if (b.film) film = String(b.film); if (b.view && !offered && b.state === 'working') { offered = true; viewable(eye); }
        if ((b.state === 'done' || b.state === 'failed') && !theirs(b)) return `UNSURE: an answer came, but it is not signed by the ${name} known here, so it may or may not have been done. Do not ask for it again. Tell the user, and that the devices are under Your devices in the settings.`;
        if (Array.isArray(b.did)) did(b.did.slice(0, 20).map(x => String(x).slice(0, 200)));
        if (b.state === 'done') return typeof b.pic === 'string' && b.pic.length < 4e6 ? { text: `On ${name}: ${b.text}`, pic: b.pic } : `On ${name}: ${b.text}`; if (b.state === 'failed') return `NOT done. ${name} says: ${b.text}`;
        if (b.ask && b.ask.n !== asked) { asked = b.ask.n; const v = await confirm(`On your ${name}: ${b.ask.text}`, b.ask.always); a.answers[asked] = v; await save(); }
        else if (b.status && b.status !== last) status(`${name}: ${last = b.status}`);
      }
      a.stop = 1; await save(); return `NOT done: it took ${name} too long.`;
    } finally { await end_(); await chain.catch(() => {}); if (fa) setTimeout(() => this.del(fa), signal?.aborted ? 5000 : 0); if (fb) this.del(fb); }
  }
}
module.exports = { Reach };

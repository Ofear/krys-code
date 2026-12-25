'use strict';
/** Remembers what was on the screen, as words. Off until the user turns it on. One encrypted file per day and device; each device writes only its own, so copies never disagree. The same rules as Seen.java. */
const fs = require('node:fs'), path = require('node:path'), { randomBytes } = require('node:crypto'), { words, DAY } = require('./history');
const NEVER = ['1password', 'bitwarden', 'keepass', 'lastpass', 'dashlane', 'password', 'passwords', 'authenticator', 'incognito', 'inprivate', 'private browsing', 'bank', 'banking', 'paypal', 'keychain', 'wallet', 'leumi', 'hapoalim', 'poalim', 'mizrahi', 'סיסמ', 'בנק', 'לאומי', 'הפועלים', 'מזרחי', 'דיסקונט', 'גלישה בסתר', 'גלישה פרטית'];
const SECRET = /(?:\d[ -]?){13,19}|pass(?:word|code|phrase)|\bcvv\b|\bpin\b|(?:one[- ]time|verification|security|login) code|secret key|api key|סיסמ|קוד (?:אימות|חד|אבטחה|סודי)|\b(?:sk|pk|ghp|gho|xox[a-z]|AKIA|AIza|GOCSPX)[-_A-Za-z0-9]{12,}|(?<![\w/.])(?=[\w+=-]*\d)(?=[\w+=-]*[A-Za-z])[\w+=-]{32,}/i;
const TEXT = 6000, DAYSIZE = 2e6, PICS = 14 * DAY, MAXPICS = 3000, day = t => new Date(t).toISOString().slice(0, 10), NAME = /^\d{4}-\d\d-\d\d~[\w-]{1,24}$/;

/** Lines that look like a secret are never kept, nor the short line after them, where the code itself often stands. */
function safe(text) { const out = []; let after = false; for (const l of String(text).split('\n')) { const s = SECRET.test(l); if (!s && !(after && l.trim().length < 40 && (/\d/.test(l) || !/\s/.test(l.trim())))) out.push(l.trim()); after = s; } return out.filter(Boolean).join('\n'); }
/** Is this something the user never wants kept? Judged by the app and window, or by the top of the screen where the window has no known name. */
function barred(app, title, text, list) { const top = `${app} ${title}`.trim() || String(text).split('\n').slice(0, 9).join(' '), h = top.toLowerCase(); return [...NEVER, ...list].some(w => { w = w.trim().toLowerCase(); return w && (/^[a-z0-9 ]+$/.test(w) ? new RegExp(`(?<![a-z0-9])${w}(?![a-z0-9])`).test(h) : h.includes(w)); }); }

class Seen {
  /** list(): what else is never kept. cuts(): ranges the user erased, from any device. */
  constructor({ dir, safe: box, me, name, days = () => 90, list = () => [], cuts = () => [], now = () => Date.now() }) { Object.assign(this, { dir, box, me, name, days, list, cuts, now }); this.docs = null; this.dirty = new Set(); this.tags = {}; this.last = null; try { const s = this.get(path.join(dir, 'state')); this.tags = s.tags; this.dirty = new Set(s.dirty); } catch { /* first run */ } }
  get(f) { return JSON.parse(this.box.decryptString(fs.readFileSync(f))); }
  put(f, o) { fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); fs.writeFileSync(f + '.tmp', this.box.encryptString(JSON.stringify(o)), { mode: 0o600 }); fs.renameSync(f + '.tmp', f); }
  state() { this.put(path.join(this.dir, 'state'), { tags: this.tags, dirty: [...this.dirty] }); }
  names() { try { return fs.readdirSync(this.dir).filter(n => NAME.test(n)); } catch { return []; } }
  /** All days, read when something is looked for and let go a few minutes later. */
  open() { clearTimeout(this.timer); if (!this.docs) { this.docs = {}; for (const n of this.names()) try { this.docs[n] = this.get(path.join(this.dir, n)); } catch { /* the keychain is closed; it stays on disk */ } } this.timer = setTimeout(() => { this.docs = null; }, 300000); this.timer.unref?.(); return this.docs; }
  one(n) { if (this.docs) return this.docs[n]; try { return this.get(path.join(this.dir, n)); } catch { return null; } }
  save(n, doc, mine = true) { if (doc.list.length) this.put(path.join(this.dir, n), doc); else fs.rmSync(path.join(this.dir, n), { force: true }); if (this.docs) if (doc.list.length) this.docs[n] = doc; else delete this.docs[n]; if (mine) { this.dirty.add(n); this.state(); } }

  /** One look. What was already there a moment ago is not kept twice: scrolling adds only the new lines. Returns the entry, or null when nothing was kept. */
  add({ app = '', title = '', text = '', pic = '' }) {
    if (barred(app, title, text, this.list())) { this.last = null; return null; }
    app = String(app).slice(0, 60); title = safe(String(title)).slice(0, 160); text = safe(text); if (text.length < 12) return null;
    const t = this.now(), n = `${day(t)}~${this.me}`, had = this.one(n); if (!had && fs.existsSync(path.join(this.dir, n))) return null; // it can't be read now, so it must not be overwritten
    const doc = had || { v: 1, d: this.name, list: [] }, last = doc.list.at(-1), near = last && last.a === app && t - last.e < 10 * 60000;
    if (JSON.stringify(doc).length > DAYSIZE) return null;
    const have = new Set(near ? doc.list.slice(-4).flatMap(x => x.x.split('\n')) : []), fresh = text.split('\n').filter(l => !have.has(l)).join('\n'), some = fresh.length > 24 && words(fresh).length > 3;
    let x;
    if (near && last.w === title && (last.x.length + fresh.length < TEXT || !some)) { x = last; x.e = t; if (some) x.x += '\n' + fresh; }
    else { if (!some) return null; x = { id: randomBytes(4).toString('hex'), t, e: t, a: app, w: title, x: fresh.slice(0, TEXT) }; doc.list.push(x); }
    if (pic && some) { try { fs.mkdirSync(path.join(this.dir, 'pic'), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(this.dir, 'pic', x.id), this.box.encryptString(pic), { mode: 0o600 }); x.p = 1; } catch { /* words are enough */ } }
    this.save(n, doc); return x;
  }
  picture(id) { if (!/^[a-f0-9]{8}$/.test(String(id))) return ''; try { return this.box.decryptString(fs.readFileSync(path.join(this.dir, 'pic', String(id)))); } catch { return ''; } }
  all() { return Object.values(this.open()).flatMap(d => d.list.map(x => ({ ...x, d: d.d }))); }

  search(queries, { after = 0, before = Infinity, max = 10 } = {}) {
    const l = this.all().filter(x => x.e >= after && x.t < before), want = [...new Set([].concat(queries).flatMap(words))]; if (!want.length) return l.sort((a, b) => b.t - a.t).slice(0, max).map(x => ({ ...x, s: x.x.slice(0, 400) }));
    const df = {}, docs = l.map(x => { const c = {}; for (const w of words(`${x.a} ${x.w} ${x.w} ${x.x}`)) c[w] = (c[w] || 0) + 1; for (const w of want) if (c[w]) df[w] = (df[w] || 0) + 1; return { x, c }; });
    for (const d of docs) d.s = want.reduce((s, w) => s + (d.c[w] ? Math.log(1 + docs.length / df[w]) * (1 + Math.min(1, Math.log(d.c[w]) / 3)) : 0), 0);
    return docs.filter(d => d.s > 0).sort((a, b) => b.s - a.s || b.x.t - a.x.t).slice(0, max).map(({ x }) => ({ ...x, s: this.around(x.x, want) }));
  }
  /** Minutes in front of each app and window, most first. Between two looks it counts what was there, up to a few minutes. */
  time(after) {
    const l = this.all().filter(x => x.e >= after), by = {}; for (const d of new Set(l.map(x => x.d))) { const o = l.filter(x => x.d === d).sort((a, b) => a.t - b.t); o.forEach((x, i) => { const end = Math.max(x.e, Math.min(o[i + 1]?.t ?? x.e + 60000, x.e + 5 * 60000)), n = [x.a, x.w].filter(Boolean).join(': ').replace(/\s+/g, ' ').slice(0, 90) || 'something without a name'; by[n] = (by[n] || 0) + Math.max(20000, end - Math.max(after, x.t)); }); }
    return Object.entries(by).map(([name, ms]) => ({ name, min: Math.round(ms / 60000) })).filter(x => x.min).sort((a, b) => b.min - a.min);
  }
  /** The last things on the screens in few words, for thinking ahead. */
  digest(after) { const f = t => new Date(t).toLocaleString('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }); return this.all().filter(x => x.e >= after).sort((a, b) => a.t - b.t).slice(-60).map(x => `- ${f(x.t)} ${[x.a, x.w].filter(Boolean).join(': ').slice(0, 100)}: ${x.x.replace(/\s+/g, ' ').slice(0, 220)}`).join('\n') || 'nothing'; }
  /** The lines that match, and the ones beside them. */
  around(text, want) { const l = text.split('\n'), hit = l.map(s => { const w = new Set(words(s)); return want.filter(q => w.has(q)).length; }), top = hit.map((h, i) => [h, i]).filter(h => h[0]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(h => h[1]), show = new Set(top.flatMap(i => [i - 1, i, i + 1])); return (top.length ? l.filter((_, i) => show.has(i)) : l.slice(0, 5)).join('\n').slice(0, 700); }

  /** Drops what is too old, and what the user erased anywhere. */
  tidy() {
    const old = this.now() - this.days() * DAY, cuts = this.cuts(), out = x => x.t < old || cuts.some(c => x.t <= c.to && x.e >= c.from);
    for (const n of this.names()) { const d = this.one(n); if (!d) { if (Date.parse(n.slice(0, 10)) + DAY < old) fs.rmSync(path.join(this.dir, n), { force: true }); continue; } const keep = d.list.filter(x => !out(x)); if (keep.length !== d.list.length) { for (const x of d.list) if (out(x)) fs.rmSync(path.join(this.dir, 'pic', x.id), { force: true }); this.save(n, { ...d, list: keep }); this.last = null; } }
    try { const dir = path.join(this.dir, 'pic'), l = fs.readdirSync(dir).map(f => [f, fs.statSync(path.join(dir, f)).mtimeMs]).sort((a, b) => b[1] - a[1]); l.forEach(([f, t], i) => { if (i >= MAXPICS || t < Date.now() - PICS) fs.rmSync(path.join(dir, f), { force: true }); }); } catch { /* none */ }
  }
  dropPictures() { fs.rmSync(path.join(this.dir, 'pic'), { recursive: true, force: true }); }
  /** What a sync needs: a day as it should be everywhere, and taking one in. */
  doc(n) { return this.one(n); }
  take(n, doc) { if (!NAME.test(n) || n.endsWith('~' + this.me) && fs.existsSync(path.join(this.dir, n)) || !Array.isArray(doc?.list)) return; this.save(n, { v: 1, d: String(doc.d || 'device').slice(0, 40), list: doc.list.filter(x => x && x.id && x.t && typeof x.x === 'string').map(({ p, ...x }) => x) }, false); }
  view() { const today = this.one(`${day(this.now())}~${this.me}`); let bytes = 0; const n = this.names(); for (const f of n) try { bytes += fs.statSync(path.join(this.dir, f)).size; } catch { /* gone */ } return { days: new Set(n.map(f => f.slice(0, 10))).size, devices: new Set(n.map(f => f.slice(11))).size, today: today?.list.length || 0, last: today?.list.at(-1)?.e || 0, mb: Math.round(bytes / 1e5) / 10 }; }
}
module.exports = { Seen, safe, barred, NEVER };

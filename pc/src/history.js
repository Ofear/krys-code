'use strict';
/** Everything ever said, kept by month and searchable. Months merge by exchange id, in any order. The same rules as History.java. */
const DAY = 864e5, K1 = 1.4, B = .6;
const PREFIX = 'והבלכמש';
const month = t => new Date(t).toISOString().slice(0, 7);
const STOP = new Set('the and for you that this with are was what when did about from have how can our your not but של את על לא מה זה אני עם יש איך האם אם גם הוא היא'.split(' '));
/** Words as they are searched: lower case, Hebrew words with and without attached prefixes, English ones without common endings. */
function words(s) {
  const out = [];
  for (let w of String(s).normalize('NFKC').toLowerCase().replace(/[\u0591-\u05c7]/g, '').match(/[\p{L}\p{N}]+/gu) || []) {
    if (w.length < 2 || STOP.has(w)) continue;
    if (/^[\u05d0-\u05ea]+$/.test(w)) for (let r = w, i = 0; i < 2 && r.length > 3 && PREFIX.includes(r[0]); i++) out.push(r = r.slice(1)); // the first letter may be a prefix or part of the word, so both count
    else if (/^[a-z]+$/.test(w) && w.length > 4) w = w.replace(/(?:ing|ed|es|s)$/, '');
    out.push(w);
  }
  return out;
}

class History {
  constructor() { this.months = {}; this.dirty = new Set(); this.deleted = new Set(); } // month -> { id: turn }
  add(turns, wiped = 0) { let n = 0; for (const x of turns) if (x && x.id && !this.deleted.has(x.id) && x.t > wiped) { const m = month(x.t), b = this.months[m] ||= {}; if (!b[x.id]) { b[x.id] = x; this.dirty.add(m); n++; } } return n; }
  setDeleted(ids) { const removed = new Set(); this.deleted = new Set(ids); for (const [m, b] of Object.entries(this.months)) for (const id of this.deleted) if (b[id]) { delete b[id]; this.dirty.add(m); removed.add(m); } return removed; }
  wipe(until) { for (const [m, b] of Object.entries(this.months)) for (const x of Object.values(b)) if (x.t <= until) { delete b[x.id]; this.dirty.add(m); } }
  all() { return Object.values(this.months).flatMap(b => Object.values(b)); }
  get size() { return Object.values(this.months).reduce((n, b) => n + Object.keys(b).length, 0); }
  doc(m) { return Object.values(this.months[m] || {}).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)); }

  /** One page for the user to read, newest first. before: only older than this. device: only from there. query: only what matches. */
  page({ query = '', before = Infinity, device = '', max = 30 } = {}) {
    const all = (String(query).trim() ? this.search([query], { max: Infinity }) : this.all()).filter(x => x.t < before && (!device || x.d === device)).sort((a, b) => b.t - a.t), devices = [...new Set(this.all().map(x => x.d))].filter(Boolean).sort();
    return { list: all.slice(0, max), more: all.length > max, devices, total: this.size };
  }

  /** Best matches for any of the queries (BM25), newest first among equals. */
  search(queries, { after = 0, before = Infinity, max = 6 } = {}) {
    const docs = this.all().filter(x => x.t >= after && x.t < before).map(x => ({ x, w: words(x.q + ' ' + x.q + ' ' + x.a) })), avg = docs.reduce((n, d) => n + d.w.length, 0) / (docs.length || 1) || 1, df = {};
    const wanted = [...new Set([].concat(queries).flatMap(words))];
    if (!wanted.length) return docs.map(d => d.x).sort((a, b) => b.t - a.t).slice(0, max);
    for (const d of docs) { d.n = {}; for (const w of d.w) d.n[w] = (d.n[w] || 0) + 1; for (const w of wanted) if (d.n[w]) df[w] = (df[w] || 0) + 1; }
    for (const d of docs) d.s = wanted.reduce((s, w) => { const f = d.n[w]; return f ? s + Math.log(1 + (docs.length - df[w] + .5) / (df[w] + .5)) * f * (K1 + 1) / (f + K1 * (1 - B + B * d.w.length / avg)) : s; }, 0);
    return docs.filter(d => d.s > 0).sort((a, b) => b.s - a.s || b.x.t - a.x.t).slice(0, max).map(d => d.x);
  }
}
module.exports = { History, words, month, DAY };

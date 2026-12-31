'use strict';
/** What makes Krys one being: the conversation, memories and character. Any two copies merge to the same result, in any order. */
const { randomBytes } = require('node:crypto');
const KEEP = 40, SEND = 16, MEMORIES = 200, SHARED = ['about', 'gender', 'voice', 'style'];
const SECRET = /(?:\d[ -]?){13,19}|password|passcode|\bcvv\b|סיסמ/i;
const id = () => randomBytes(3).toString('hex');
const cut = (s, n) => String(s).slice(0, n);

/** "My name is…", said outright, is kept at once. It is too basic to depend on an AI choosing to note it. */
const NAME = /(?:^|[.!?,]\s*|\b(?:hi|hey|hello)[,!]?\s+)(?:my name is|my name's|call me|קוראים לי|שמי|השם שלי הוא|תקרא לי|תקראי לי)\s+([\p{L}][\p{L}'’-]{1,24}(?:\s+\p{Lu}[\p{L}'’-]{1,24})?)(?=$|[\s.,!?])/iu, NOT = /^(?:not|a|an|the|the|when|if|back|later|what|tomorrow|crazy|please|לא|מה|מחר|אחר)$/i;
const nameIn = t => { const m = NAME.exec(String(t)), n = m && m[1].trim(); return n && !NOT.test(n.split(/\s/)[0]) ? n.replace(/\s+(?=[a-zא-ת])\S+$/u, '') : ''; };
const IS_NAME = /^The user's name is /;

class Mind {
  constructor(d) { this.d = Mind.clean(d); }
  static clean(d) {
    d = d && typeof d === 'object' ? d : {};
    return { v: 1, cleared: Number(d.cleared) || 0, turns: Array.isArray(d.turns) ? d.turns.filter(t => t && t.id && t.t) : [], mem: Array.isArray(d.mem) ? d.mem.filter(m => m && m.id && m.t) : [], life: Array.isArray(d.life) ? d.life.filter(m => m && m.id && m.t && m.k) : [],
      set: d.set && typeof d.set === 'object' ? { ...d.set } : {} };
  }
  /** Always later than anything known, so a device with a slow clock still gets its say. */
  now() { return Math.max(Date.now(), this.d.cleared + 1, ...this.d.turns.map(t => t.t + 1)); }

  /** more: what was done for it (did), or how it ended when there was no answer (s). */
  add(q, a, device, more = {}) { const t = { id: id() + id(), t: this.now(), d: device, q: cut(q, 4000), a: cut(a, 4000), ...(more.did?.length ? { did: more.did.map(String) } : {}) }; this.d.turns.push(t); this.tidy(); return t; }
  deletedHistory() { return new Set(this.items('historyDeleted').map(x => x.target)); }
  deleteHistory(id) { if (!this.deletedHistory().has(id)) this.d.life.push({ id: 'historyDeleted:' + id, k: 'historyDeleted', target: id, t: Date.now() }); this.tidy(); }
  newChat() { this.d.cleared = this.now(); this.tidy(); }
  messages() { return this.d.turns.slice(-SEND).flatMap(t => [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }]); }

  memories() { return this.d.mem.filter(m => !m.gone); }
  /** replaces: the id of a memory this one brings up to date; what it said before is kept beside it. learned: worked out by Krys, not asked for. */
  /** learned: worked out from what the user said. read: it came up after something from outside was read, so it is not the user's own sentence. */
  remember(text, replaces, learned, read) {
    text = cut(text, 400).trim();
    if (!text) return 'There was nothing to remember.';
    if (SECRET.test(text)) return "Passwords and card numbers aren't kept in memory.";
    if (this.memories().some(m => m.x === text)) return 'Already remembered.';
    const old = replaces && this.memories().find(m => m.id === String(replaces));
    if (old) { old.w = old.x; old.x = text; old.t = Math.max(Date.now(), old.t + 1); if (learned) old.l = 1; else delete old.l; if (read) old.s = 1; else delete old.s; return 'Remembered on all devices, in place of the old one.'; }
    if (this.memories().length >= MEMORIES) return 'Memory is full. Ask the user what to forget.';
    this.d.mem.push({ id: id(), t: Date.now(), x: text, ...(learned ? { l: 1 } : {}), ...(read ? { s: 1 } : {}) }); return 'Remembered on all devices.';
  }
  /** Notes the user's name from their own words. True if something changed. */
  heardName(text) { const n = nameIn(text); if (!n) return false; const old = this.memories().find(m => IS_NAME.test(m.x)); if (old && old.x === `The user's name is ${n}.`) return false; this.remember(`The user's name is ${n}.`, old?.id); return true; }
  /** Memories that share a word with any of the queries. */
  about(queries, words) { const w = new Set([].concat(queries).flatMap(words)); return this.memories().filter(m => words(m.x + ' ' + (m.w || '')).some(x => w.has(x))); }
  forget(which) { const m = this.memories().find(m => m.id === String(which)); if (!m) return 'There is no memory with that id.'; m.gone = 1; m.x = ''; delete m.w; m.t = Math.max(Date.now(), m.t + 1); return 'Forgotten on all devices.'; }

  /** Everything else that makes a second self: promises, decisions, routines, standing tasks. k is which. Each entry merges on its own; the newest change wins. */
  items(k) { return this.d.life.filter(x => !x.gone && (!k || x.k === k)); }
  item(id) { return this.d.life.find(x => x.id === String(id) && !x.gone); }
  keep(k, o) { const x = { id: id(), k, at: Date.now(), ...o, t: Date.now() }; this.d.life.push(x); const all = this.items(k); if (all.length > 300) for (const o of all.sort((a, b) => a.t - b.t).slice(0, all.length - 300)) this.drop(o.id); return x; }
  change(id, o) { const x = this.item(id); if (!x) return null; Object.assign(x, o); x.t = Math.max(Date.now(), x.t + 1); return x; }
  drop(id) { const x = this.item(id); if (!x) return false; const t = Math.max(Date.now(), x.t + 1), k = x.k; for (const f of Object.keys(x)) if (f !== 'id') delete x[f]; Object.assign(x, { k, t, gone: 1 }); return true; }

  set(k, v, t) { const s = this.d.set[k]; this.d.set[k] = { t: t || Math.max(Date.now(), (s?.t || 0) + 1), v }; }
  get(k) { return this.d.set[k]?.v; }

  tidy() {
    const d = this.d, seen = new Set(), old = Date.now() - 180 * 864e5;
    const deleted = this.deletedHistory();
    d.turns = d.turns.filter(t => !deleted.has(t.id) && t.t > d.cleared && !seen.has(t.id) && seen.add(t.id)).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)).slice(-KEEP);
    d.mem = d.mem.filter(m => !m.gone || m.t > old).sort((a, b) => a.id < b.id ? -1 : 1);
    d.life = d.life.filter(m => !m.gone || m.t > old).sort((a, b) => a.id < b.id ? -1 : 1);
  }
  merge(other) {
    const o = Mind.clean(other), d = this.d, before = this.mark();
    d.cleared = Math.max(d.cleared, o.cleared);
    d.turns.push(...o.turns);
    for (const m of o.mem) { const i = d.mem.findIndex(x => x.id === m.id); if (i < 0) d.mem.push(m); else if (m.t > d.mem[i].t || (m.t === d.mem[i].t && m.gone && !d.mem[i].gone)) d.mem[i] = m; }
    for (const m of o.life) { const i = d.life.findIndex(x => x.id === m.id); if (i < 0) d.life.push(m); else if (m.t > d.life[i].t || (m.t === d.life[i].t && m.gone && !d.life[i].gone)) d.life[i] = m; }
    for (const [k, s] of Object.entries(o.set)) { const c = d.set[k]; if (s && (!c || s.t > c.t || (s.t === c.t && String(s.v) > String(c.v)))) d.set[k] = s; }
    this.tidy();
    return this.mark() !== before;
  }
  /** Equal marks mean equal content. */
  mark() { const d = this.d; return JSON.stringify([d.cleared, d.turns.map(t => t.id), d.mem.map(m => [m.id, m.t, m.gone || 0]), d.life.map(m => [m.id, m.t, m.gone || 0]), Object.keys(d.set).sort().map(k => [k, d.set[k].t, d.set[k].v])]); }

  /** The part of the instructions that makes it the same Krys everywhere. */
  prompt(device, linked = true, extra = '') {
    const when = t => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), m = this.memories(), t = this.d.turns.slice(-SEND);
    const known = m.length ? '\n\nWHAT YOU KNOW ABOUT THE PERSON YOU ARE TALKING TO. These facts are yours; use them as a friend would, without being asked, and never say you don\'t know something that is here (id in brackets, never say it aloud):\n' + [...m].sort((a, b) => IS_NAME.test(b.x) - IS_NAME.test(a.x)).map(x => `[${x.id}] ${x.x} (${new Date(x.t).toISOString().slice(0, 10)}${x.w ? '; before that: ' + x.w : ''})`).join('\n') + '\n\n' : ' You have no memories about the user yet.';
    return (linked ? ` You are one being on all of the user's devices, with one memory and one ongoing conversation, whichever AI model is doing the thinking; carry on naturally from what was said elsewhere. Right now you are on the ${device}.`
      : ` You are on the user's ${device}. This device is not linked to their other devices yet, so what they told you elsewhere is not here. If they expect you to know something from another device, say that, and that pressing Continue with Google under Your devices in the settings links them.`)
      + (t.length ? ' Where the exchanges so far took place, oldest first: ' + t.map(x => `${x.d}, ${when(x.t)}`).join('; ') + '.' : '')
      + ' Use the remember tool when the user asks you to remember something, or states a lasting fact or preference about themselves that will clearly help later; when a memory has changed, call remember with its id in replaces; use forget when they ask. Only recent exchanges are shown to you, but everything ever said is kept: when they refer to something you don\'t see here, use recall before saying you don\'t know. The same goes for anything about the user themselves.'
      + known + (extra ? '\n\n' + extra + '\n\n' : '');
  }
}
module.exports = { Mind, SHARED, nameIn };

'use strict';
/** What makes Krys one being: the conversation, memories and character. Any two copies merge to the same result, in any order. */
const { randomBytes } = require('node:crypto');
const KEEP = 40, SEND = 16, MEMORIES = 200, SHARED = ['about', 'gender', 'voice', 'style'];
const SECRET = /(?:\d[ -]?){13,19}|password|passcode|\bcvv\b|סיסמ/i;
const id = () => randomBytes(3).toString('hex');
const cut = (s, n) => String(s).slice(0, n);

class Mind {
  constructor(d) { this.d = Mind.clean(d); }
  static clean(d) {
    d = d && typeof d === 'object' ? d : {};
    return { v: 1, cleared: Number(d.cleared) || 0, turns: Array.isArray(d.turns) ? d.turns.filter(t => t && t.id && t.t) : [], mem: Array.isArray(d.mem) ? d.mem.filter(m => m && m.id && m.t) : [],
      set: d.set && typeof d.set === 'object' ? { ...d.set } : {} };
  }
  /** Always later than anything known, so a device with a slow clock still gets its say. */
  now() { return Math.max(Date.now(), this.d.cleared + 1, ...this.d.turns.map(t => t.t + 1)); }

  add(q, a, device) { const t = { id: id() + id(), t: this.now(), d: device, q: cut(q, 4000), a: cut(a, 4000) }; this.d.turns.push(t); this.tidy(); return t; }
  newChat() { this.d.cleared = this.now(); this.tidy(); }
  messages() { return this.d.turns.slice(-SEND).flatMap(t => [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }]); }

  memories() { return this.d.mem.filter(m => !m.gone); }
  /** replaces: the id of a memory this one brings up to date; what it said before is kept beside it. learned: worked out by Krys, not asked for. */
  remember(text, replaces, learned) {
    text = cut(text, 400).trim();
    if (!text) return 'There was nothing to remember.';
    if (SECRET.test(text)) return "Passwords and card numbers aren't kept in memory.";
    if (this.memories().some(m => m.x === text)) return 'Already remembered.';
    const old = replaces && this.memories().find(m => m.id === String(replaces));
    if (old) { old.w = old.x; old.x = text; old.t = Math.max(Date.now(), old.t + 1); if (learned) old.l = 1; else delete old.l; return 'Remembered on all devices, in place of the old one.'; }
    if (this.memories().length >= MEMORIES) return 'Memory is full. Ask the user what to forget.';
    this.d.mem.push({ id: id(), t: Date.now(), x: text, ...(learned ? { l: 1 } : {}) }); return 'Remembered on all devices.';
  }
  forget(which) { const m = this.memories().find(m => m.id === String(which)); if (!m) return 'There is no memory with that id.'; m.gone = 1; m.x = ''; delete m.w; m.t = Math.max(Date.now(), m.t + 1); return 'Forgotten on all devices.'; }

  set(k, v, t) { const s = this.d.set[k]; this.d.set[k] = { t: t || Math.max(Date.now(), (s?.t || 0) + 1), v }; }
  get(k) { return this.d.set[k]?.v; }

  tidy() {
    const d = this.d, seen = new Set(), old = Date.now() - 180 * 864e5;
    d.turns = d.turns.filter(t => t.t > d.cleared && !seen.has(t.id) && seen.add(t.id)).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)).slice(-KEEP);
    d.mem = d.mem.filter(m => !m.gone || m.t > old).sort((a, b) => a.id < b.id ? -1 : 1);
  }
  merge(other) {
    const o = Mind.clean(other), d = this.d, before = this.mark();
    d.cleared = Math.max(d.cleared, o.cleared);
    d.turns.push(...o.turns);
    for (const m of o.mem) { const i = d.mem.findIndex(x => x.id === m.id); if (i < 0) d.mem.push(m); else if (m.t > d.mem[i].t || (m.t === d.mem[i].t && m.gone && !d.mem[i].gone)) d.mem[i] = m; }
    for (const [k, s] of Object.entries(o.set)) { const c = d.set[k]; if (s && (!c || s.t > c.t || (s.t === c.t && String(s.v) > String(c.v)))) d.set[k] = s; }
    this.tidy();
    return this.mark() !== before;
  }
  /** Equal marks mean equal content. */
  mark() { const d = this.d; return JSON.stringify([d.cleared, d.turns.map(t => t.id), d.mem.map(m => [m.id, m.t, m.gone || 0]), Object.keys(d.set).sort().map(k => [k, d.set[k].t, d.set[k].v])]); }

  /** The part of the instructions that makes it the same Krys everywhere. */
  prompt(device) {
    const when = t => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), m = this.memories(), t = this.d.turns.slice(-SEND);
    return ` You are one being on all of the user's devices, with one memory and one ongoing conversation, whichever AI model is doing the thinking; carry on naturally from what was said elsewhere. Right now you are on the ${device}.`
      + (t.length ? ' Where the exchanges so far took place, oldest first: ' + t.map(x => `${x.d}, ${when(x.t)}`).join('; ') + '.' : '')
      + ' Use the remember tool when the user asks you to remember something, or states a lasting fact or preference about themselves that will clearly help later; when a memory has changed, call remember with its id in replaces; use forget when they ask. Only recent exchanges are shown to you, but everything ever said is kept: when they refer to something you don\'t see here, use recall before saying you don\'t know.'
      + (m.length ? ' What you remember (id in brackets, never say it aloud):\n' + m.map(x => `[${x.id}] ${x.x} (${new Date(x.t).toISOString().slice(0, 10)}${x.w ? '; before that: ' + x.w : ''})`).join('\n') : ' You have no memories yet.');
  }
}
module.exports = { Mind, SHARED };

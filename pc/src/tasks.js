'use strict';
/** Every request that is more than talk, so that none gets lost: the one at work, the ones waiting their turn, the ones that need the user, and how the rest ended.
 *  They live in the shared mind as "task", so every device shows the same list. The same as Tasks.java. */
const ROOM = 280, STEP = 5000, cut = s => String(s || '').trim();
const ORDER = ['working', 'waiting', 'queued', 'stopped', 'failed', 'done'];
/** Looking something up is not yet a task. */
const LOOKS = new Set(['recall', 'my_usage', 'search_screen_memory', 'show_screen_memory', 'see_screen', 'read_screen', 'find_tools', 'read_attachment', 'read_clipboard', 'what_i_did', 'my_tasks', 'brief_me', 'phone_status', 'use_routine', 'use_skill', 'write_skill', 'ask_user', 'ask_future_me', 'media', 'volume', 'brightness', 'flashlight', 'remember', 'forget', 'copy_text', 'show_user', 'queue_task',
  'open_app', 'open_link', 'set_timer', 'set_alarm', 'calendar_event', 'hide_crystal', 'always_allow', 'undo', 'teach_me', 'find_time', 'note_promise', 'note_decision', 'decision_outcome', 'watch_for', 'do_tonight', 'done_with', 'change_routine', 'note_slip', 'use_idea', 'start_goal', 'answer_goal', 'note_aim', 'answer_hint', 'hold_notifications']);

class Tasks {
  /** mind(), me: { id, name }. doing: { get, set } a small list on this device alone, of what is at work right now: whatever is still in it at a start was cut off. changed() saves and syncs. trusts(): whether this device takes work from the user's others. */
  constructor(o) { Object.assign(this, { now: () => Date.now() }, o); }
  list() { return this.mind().items('task').sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.state === 'queued' ? a.at - b.at : (b.ended || b.at) - (a.ended || a.at))); }
  /** said: what the user really said. ai: the AI put it here, so its text is not the user's. from: another device asked. */
  add(q, { dev = this.me().id, name = this.me().name, said = q, from = '', ai = false } = {}) {
    const x = this.mind().keep('task', { q: cut(q), said: cut(said), state: 'queued', dev, name, by: this.me().id, ...(from ? { from } : {}), ...(ai ? { ai: 1 } : {}) }); this.tidy(); this.changed(); return x;
  }
  /** How many come before this one on the same device. */
  before(x) { return this.list().filter(t => t.dev === x.dev && t.id !== x.id && (t.state === 'working' || t.state === 'queued' && t.at <= x.at)).length; }
  /** The next one this device should do. */
  next() { return this.list().find(t => t.state === 'queued' && t.dev === this.me().id); }

  /** A request starts. Returns what follows it to its end. item: the waiting task it is, if it was one. agent: the name of another AI agent that asked. log(): its steps so far. */
  begin(q, item, { said = q, from = '', agent = '', log = () => [] } = {}) {
    const t = this.now(), key = t + ':' + Math.random().toString(36).slice(2, 8), note = o => this.doing.set({ ...this.doing.get(), [key]: o }), mind = this.mind(), name = this.me().name, dev = this.me().id;
    const before = item?.okay && item.log || [], all = () => [...before, ...log()]; // after a yes it goes on, so what was done before the question stays
    let id = item?.id || '', told = 0, over = false; note({ q: cut(q), t, id, said: cut(said), from });
    if (id) { mind.change(id, { state: 'working', started: t, step: '', log: before }); this.changed(); }
    const make = () => { if (!id) { id = mind.keep('task', { q: cut(q), said: cut(said), state: 'working', started: t, dev, name, by: dev, ...(from ? { from } : {}), ...(agent ? { agent } : {}) }).id; note({ q: cut(q), t, id, said: cut(said), from }); this.tidy(); } return id; };
    return {
      get id() { return id; },
      step: (tool, what) => { if (over || LOOKS.has(tool)) return; const fresh = !id; make(); if (what && (fresh || this.now() - told > STEP)) { told = this.now(); mind.change(id, { step: cut(what), log: all() }); this.changed(); } else if (fresh) this.changed(); },
      /** state: done, failed, stopped, waiting, or joined when a later request took it over. */
      end: (state, { a = '', why = '', ask = '', core = ask, did = [] } = {}) => {
        if (over) return; over = true; if (state === 'joined') { if (id) mind.drop(id); } else if (state === 'failed' || state === 'waiting') make();
        const d = { ...this.doing.get() }; delete d[key]; this.doing.set(d);
        if (!id || state === 'joined') return void (id && this.changed());
        mind.change(id, { state, ended: this.now(), step: '', log: all(), a: cut(a), why: cut(why), ask: cut(ask), core: cut(core), did: state === 'done' ? [] : did.map(x => cut(x)), okay: '', okBy: '' }); this.tidy(); this.changed();
      },
    };
  }
  /** After a start: what was cut off by the last end of the app. */
  recover() {
    const d = this.doing.get(); if (!d) return []; // it can't be read yet, so it is left for the next start
    const out = [], mind = this.mind(), why = 'Krys was closed before this was finished.';
    for (const { q, t, id, said = q, from = '' } of Object.values(d)) { const x = id && mind.item(id); if (id && !x) continue; if (x) mind.change(id, { state: 'stopped', ended: this.now(), step: '', why, log: closed(x.log) }); else if (q) mind.keep('task', { q, said, ...(from ? { from } : {}), state: 'stopped', started: t, ended: this.now(), why, dev: this.me().id, name: this.me().name, by: this.me().id }); out.push(q); }
    for (const x of mind.items('task')) if (x.state === 'working' && x.dev === this.me().id) { mind.change(x.id, { state: 'stopped', ended: this.now(), step: '', why, log: closed(x.log) }); out.push(x.q); }
    this.doing.set({}); if (out.length) this.changed(); return out;
  }
  /** again: once more from the start. yes: what it asked for is allowed, exactly that and once. drop: away with it. Returns the task, or null. */
  act(id, what) {
    const x = this.mind().item(id); if (x?.k !== 'task') return null;
    if (what === 'drop') this.mind().drop(id); else if (what === 'again' && x.state !== 'working') this.mind().change(id, { state: 'queued', why: '', ask: '', okay: '', okBy: this.me().id });
    else if (what === 'yes' && x.state === 'waiting') this.mind().change(id, { state: 'queued', okay: x.core || x.ask, ask: '', okBy: this.me().id }); else return null;
    this.changed(); return x;
  }
  /** The mind holds 300 entries of a kind and would drop the oldest, open or not. Before that, the oldest finished ones make room. */
  tidy() { const all = this.mind().items('task'), over = all.filter(t => /^(?:done|failed|stopped)$/.test(t.state)).sort((a, b) => (a.ended || a.at) - (b.ended || b.at)); for (const t of over.slice(0, Math.max(0, all.length - ROOM))) this.mind().drop(t.id); }
  /** For the AI. */
  words() { const l = this.list(); return l.length ? l.map(t => `[${t.id}] ${t.state}${t.dev === this.me().id ? '' : ` on the ${t.name}`}: ${t.q}${t.step ? `. Now: ${t.step}` : ''}${t.ask ? `. It needs a yes for: ${t.ask}` : ''}${t.why ? `. ${t.why}` : ''}${t.a ? `. Result: ${t.a}` : ''}`).join('\n') : 'The list is empty.'; }
}
/** The steps of a task that was cut off when Krys closed: what was open did not end. */
const closed = l => (l || []).map(s => s.s === 'now' ? { ...s, s: 'stopped' } : s);
const line = t => `${{ working: 'being done', waiting: 'waiting for the user’s yes', queued: 'in the queue', stopped: 'stopped before the end', failed: 'did not work' }[t.state] || t.state}: ${t.q}`;
module.exports = { Tasks, LOOKS, line };

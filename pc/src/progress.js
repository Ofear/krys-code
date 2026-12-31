'use strict';
/** What Krys does for one request, step by step, so the user can see how far it is. The same as Progress.java. */
const words = (v, n = 120) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const BAD = /^(?:NOT (?:done|kept|shown)|That didn't work|It FAILED|The user said no|YOU CANNOT)/;

/** A step in words that are right before, while and after it is done. service: the name of the connected service it belongs to. */
function label(name, a = {}, service = '') {
  const on = a.app ? ` in ${words(a.app, 40)}` : '';
  switch (name) {
    case 'run_command': return words(a.why) || `Run ${words(a.command)}`;
    case 'see_screen': case 'read_screen': return 'Look at the screen';
    case 'click': case 'tap': return `Click “${words(a.what, 80)}”${on}`;
    case 'drag': return `Drag ${words(a.what, 80)}${on}`;
    case 'type_text': return `Type “${words(a.text, 80)}”${on}`;
    case 'press_keys': return `Press ${[].concat(a.keys || []).join('+')}${on}`;
    case 'scroll': return `Scroll ${words(a.direction, 10) || 'the page'}`;
    case 'open_app': return `Open ${words(a.name)}`;
    case 'open_link': return `Open ${words(a.url)}`;
    case 'own_browser': return a.action === 'open' ? `Read ${words(a.url)}` : a.action === 'type' ? `Type “${words(a.text, 80)}” in my own browser` : a.action === 'press' ? 'Press something in my own browser' : a.action === 'close' ? 'Close my own browser' : 'Read on in my own browser';
    case 'recall': return 'Search what we said before';
    case 'search_screen_memory': return 'Search what was on your screens';
    case 'read_attachment': return `Read ${words(a.file, 60) || 'the file'}`;
    case 'read_clipboard': return 'Read what you copied';
    case 'ask_user': return `Ask you: ${words(a.question)}`;
    case 'use_device': return `Ask your ${words(a.device, 40)}: ${words(a.task)}`;
    case 'ask_agent': return `Ask ${words(a.agent, 40)}: ${words(a.message)}`;
    case 'use_skill': return `Use my skill ${words(a.name, 60)}`;
    case 'write_skill': return `Write a skill for myself: ${words(a.name, 60)}`;
    case 'queue_task': return `Put in the queue: ${words(a.task)}`;
    case 'show_user': return `Show you ${words(a.title || a.source)}`;
    case 'remember': return `Remember: ${words(a.fact)}`;
    case 'find_tools': return `Look for a tool: ${words(a.query)}`;
  }
  const plain = words(name === 'use_tool' ? a.name : name).replace(/_/g, ' '); return service ? `Use ${service}: ${plain}` : plain[0].toUpperCase() + plain.slice(1);
}

class Progress {
  /** changed(): something to show has changed. */
  constructor(q, changed = () => {}, now = Date.now) { Object.assign(this, { q, changed, now, started: now(), ended: 0, how: '', steps: [] }); }
  /** A step starts. Returns what to call with its outcome; without one it was cut off. */
  begin(x) {
    const s = { x, t: this.now(), ms: 0, s: 'now' }; this.steps.push(s); this.changed();
    return out => { if (s.s !== 'now') return; s.ms = this.now() - s.t; s.s = out === undefined ? 'stopped' : BAD.test(out) ? 'failed' : 'done'; this.changed(); };
  }
  /** how: done, failed, stopped or waiting, as in the list of tasks. */
  end(how) {
    if (this.ended) return; this.ended = this.now(); this.how = how;
    for (const s of this.steps) if (s.s === 'now') { s.ms = this.ended - s.t; s.s = 'stopped'; }
    this.changed();
  }
  /** Kept with the task. */
  log() { return this.steps.map(({ x, ms, s }) => ({ x, ms, s })); }
  view() { return { q: this.q, started: this.started, ended: this.ended, how: this.how, steps: this.steps.map(s => ({ ...s })) }; }
}
module.exports = { Progress, label };

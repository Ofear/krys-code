'use strict';
/** What Krys does for one request, step by step, so the user can see how far it is. The same as Progress.java. */
const words = v => String(v || '').replace(/\s+/g, ' ').trim();
const BAD = /^(?:NOT |The user (?:said no|has to)|That (?:didn't|kind|is|can't|isn't|number)|There (?:is|was|are) no|Say |Look before|It (?:FAILED|can't)|YOU CANNOT|Passwords|No app|Not (?:allowed|found)|The (?:field|tap) didn't|The phone is locked|Android refused)/;

/** A step in words that are right before, while and after it is done. service: the name of the connected service it belongs to. */
function label(name, a = {}, service = '') {
  const on = a.app ? ` in ${words(a.app)}` : '';
  switch (name) {
    case 'run_command': return words(a.why) || `Run ${words(a.command)}`;
    case 'see_screen': case 'read_screen': return 'Look at the screen';
    case 'click': case 'tap': return a.what ? `Click “${words(a.what)}”${on}` : 'Click something on the screen';
    case 'drag': return `Drag ${words(a.what)}${on}`;
    case 'type_text': return `Type “${words(a.text)}”${on}`;
    case 'press_keys': return `Press ${[].concat(a.keys || []).join('+')}${on}`;
    case 'scroll': return `Scroll ${words(a.direction) || 'the page'}`;
    case 'open_app': return `Open ${words(a.name)}`;
    case 'volume': return a.level !== undefined ? `Set the volume to ${a.level}%` : 'Change the volume';
    case 'brightness': return `Set the brightness to ${a.level}%`;
    case 'media': return `Press ${words(a.action)} on what is playing`;
    case 'set_timer': return `Start a timer${a.label ? `: ${words(a.label)}` : ''}`;
    case 'copy_text': return `Copy “${words(a.text)}”`;
    case 'my_tasks': return 'Look at the list of tasks';
    case 'what_i_did': return 'Look at what I did before';
    case 'open_link': return `Open ${words(a.url)}`;
    case 'own_browser': return a.action === 'open' ? `Read ${words(a.url)}` : a.action === 'type' ? `Type “${words(a.text)}” in my own browser` : a.action === 'press' ? 'Press something in my own browser' : a.action === 'close' ? 'Close my own browser' : 'Read on in my own browser';
    case 'recall': return 'Search what we said before';
    case 'search_screen_memory': return 'Search what was on your screens';
    case 'read_attachment': return `Read ${words(a.file) || 'the file'}`;
    case 'read_clipboard': return 'Read what you copied';
    case 'ask_user': return `Ask you: ${words(a.question)}`;
    case 'use_device': return `Ask your ${words(a.device)}: ${words(a.task)}`;
    case 'ask_agent': return `Ask ${words(a.agent)}: ${words(a.message)}`;
    case 'use_skill': return `Use my skill ${words(a.name)}`;
    case 'write_skill': return `Write a skill for myself: ${words(a.name)}`;
    case 'queue_task': return `Put in the queue: ${words(a.task)}`;
    case 'show_user': return `Show you ${words(a.title || a.source)}`;
    case 'remember': return `Remember: ${words(a.fact)}`;
    case 'forget': return 'Forget something I remember';
    case 'note_promise': return `Keep your promise: ${words(a.what)}`;
    case 'note_decision': return `Keep your decision: ${words(a.what)}`;
    case 'decision_outcome': return 'Keep how a decision turned out';
    case 'watch_for': return `Watch for you: ${words(a.what)}`;
    case 'do_tonight': return `Put on tonight’s list: ${words(a.task)}`;
    case 'done_with': return 'Take it off your lists';
    case 'note_aim': return `Keep what matters to you: ${words(a.what)}`;
    case 'start_goal': return `Take on a goal: ${words(a.goal)}`;
    case 'answer_goal': return a.pause === true ? 'Pause a goal' : 'Go on with a goal';
    case 'answer_hint': return 'Keep your answer';
    case 'note_slip': return 'Keep what did not work, to learn from it';
    case 'always_allow': return 'Look at what I may do without asking';
    case 'ask_future_me': return 'Ask you, one year from now';
    case 'brief_me': return `Look up what I know about ${words(a.person)}`;
    case 'use_routine': return `Do your routine ${words(a.name)}`;
    case 'change_routine': return `Bring the routine ${words(a.name)} up to date`;
    case 'teach_me': return `Watch how you do it: ${words(a.name)}`;
    case 'find_time': return 'Work out a time that suits you both';
    case 'my_usage': return 'Look at how much I used';
    case 'undo': return 'Take something back';
    case 'use_idea': return a.yes === true ? 'Take up an idea for getting better' : 'Drop an idea for getting better';
    case 'show_screen_memory': return 'Show a picture from your screens';
    case 'forget_screens': return 'Erase what I saw on your screens';
    case 'hide_crystal': return 'Hide';
    case 'fill_form': return `Fill in ${[].concat(a.fields || []).map(f => words(f.field)).join(', ')}${a.press ? ` and press ${words(a.press.what)}` : ''}${on}`;
    case 'phone_status': return 'Look at how the phone is doing';
    case 'flashlight': return `Turn the flashlight ${a.on ? 'on' : 'off'}`;
    case 'set_alarm': return `Set an alarm for ${String(a.hour).padStart(2, '0')}:${String(a.minute).padStart(2, '0')}`;
    case 'calendar_event': return `Put in your calendar: ${words(a.title)}`;
    case 'hold_notifications': return 'Hold your notifications';
    case 'held_notifications': return 'Look at the notifications I held';
    case 'release_notifications': return 'Let your notifications through again';
    case 'find_tools': return `Look for a tool: ${words(a.query)}`;
  }
  const plain = words(String(name === 'use_tool' ? a.name : name).replace(/^.+?__/, '').replace(/_/g, ' ')); return service ? `Use ${service}: ${plain}` : plain ? plain[0].toUpperCase() + plain.slice(1) : 'Work';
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

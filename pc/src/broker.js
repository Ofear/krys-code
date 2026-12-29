'use strict';
/** One way to describe anything Krys does, and one place each such action passes: what kind it is, how much it can change, whether something leaves this device, and on whose word it is done.
 *  It keeps a record of every one, and counts them, so a request that runs in circles is seen. The rules that decide are still where they were; this is where they meet. The same as Broker.java. */
const fs = require('node:fs');
const KINDS = {
  look: 'recall my_usage search_screen_memory show_screen_memory see_screen read_screen find_tools read_attachment read_clipboard what_i_did my_tasks phone_status held_notifications scroll find_time',
  hands: 'click drag type_text press_keys tap tap_at press',
  command: 'run_command', service: 'use_tool', device: 'use_device', agent: 'ask_agent',
  memory: 'remember forget forget_screens teach_me queue_task note_promise note_decision note_aim note_slip watch_for do_tonight done_with change_routine start_goal answer_goal use_idea',
  setting: 'volume brightness media flashlight hide_crystal set_timer set_alarm hold_notifications calendar_event',
  open: 'open_app open_link show_user copy_text read_aloud',
  permission: 'always_allow undo',
};
const KIND = Object.fromEntries(Object.entries(KINDS).flatMap(([k, l]) => l.split(' ').map(n => [n, k])));
/** 0 only looks. 1 is easy to take back. 2 acts for the user. 3 reaches beyond this device. 4 changes what Krys itself may do. */
const LEVEL = { look: 0, setting: 1, open: 1, memory: 1, hands: 2, command: 2, service: 2, device: 3, agent: 3, permission: 4 };
/** origin: user, device, agent, queue (the AI put it there) or self (work nobody is there for). seen: something from outside was read in this request. reads: a connected tool that only reads. sends: a command that can send data out. */
function describe(name, { origin = 'user', seen = false, task = '', reads = false, sends = false } = {}) {
  const kind = KIND[name] || 'service', out = kind === 'device' || kind === 'agent' || kind === 'service' && !reads || name === 'open_link' || kind === 'command' && sends;
  return { tool: String(name), kind, level: out ? Math.max(3, LEVEL[kind]) : kind === 'service' && reads ? 0 : LEVEL[kind], out, origin, seen: !!seen, task: String(task) };
}
/** How it ended, from what the AI was told. */
const ended = text => /^The user said no/.test(text) ? 'no' : /^(?:NOT |That didn't work|It FAILED|That is Krys|Passwords are|Nobody is there|That is switched off|Only looking)/.test(text) ? 'stopped' : 'done';

class Broker {
  /** file and safe: where the record is kept, encrypted, on this device only. strict(): the newer rules count. noted(rule, what): they only note. */
  constructor({ file = '', safe = null, strict = () => false, noted = () => {}, most = 300, same = 30 } = {}) { Object.assign(this, { file, safe, strict, noted, most, same, n: new Map() }); try { this.l = JSON.parse(safe.decryptString(Buffer.from(fs.readFileSync(file, 'utf8'), 'base64'))); } catch { this.l = []; } }
  /** Before an action: null to go on, or what to tell the AI when this request has run in circles. */
  over(action, a) {
    if (!action.task) return null; const all = action.task + ':', one = all + action.tool + JSON.stringify(a || {}).slice(0, 400), up = k => { const v = (this.n.get(k) || 0) + 1; this.n.set(k, v); return v; };
    if (this.n.size > 4000) this.n.clear(); const total = up(all), again = up(one); if (total <= this.most && again <= this.same) return null;
    if (total === this.most + 1 || again === this.same + 1) this.noted('limit', action.tool);
    return this.strict() ? `NOT done: this request has already taken ${total > this.most ? total - 1 + ' steps' : 'the same step ' + (again - 1) + ' times'}. Stop, and tell the user where it stands.` : null;
  }
  /** After it: one line in the record. */
  see(action, text, how = '') { this.l.push({ t: Date.now(), ...action, how, end: ended(String(text || '')) }); if (this.l.length > 1000) this.l = this.l.slice(-1000); this.save(); }
  save() { if (!this.file || !this.safe) return; clearTimeout(this.t); this.t = setTimeout(() => { try { fs.writeFileSync(this.file, this.safe.encryptString(JSON.stringify(this.l)).toString('base64'), { mode: 0o600 }); } catch { /* memory only */ } }, 800); this.t.unref?.(); }
  list(n = 100) { return this.l.slice(-n).reverse(); }
}
module.exports = { Broker, describe, ended, KIND, LEVEL };

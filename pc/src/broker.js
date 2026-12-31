'use strict';
/** One way to describe anything Krys does, and one place each such action passes: what kind it is, how much it can change, whether something leaves this device, and on whose word it is done.
 *  It keeps a record of every one, and counts them, so a request that runs in circles is seen. The rules that decide are still where they were; this is where they meet. The same as Broker.java. */
const fs = require('node:fs');
const KINDS = {
  look: 'recall my_usage search_screen_memory show_screen_memory see_screen read_screen find_tools read_attachment read_clipboard what_i_did my_tasks phone_status held_notifications scroll find_time use_routine use_skill ask_user ask_future_me brief_me',
  hands: 'click drag type_text fill_form press_keys tap tap_at press',
  command: 'run_command', service: 'use_tool', device: 'use_device', agent: 'ask_agent',
  memory: 'remember forget forget_screens teach_me queue_task note_promise note_decision note_aim note_slip watch_for do_tonight done_with change_routine write_skill start_goal answer_goal use_idea decision_outcome answer_hint',
  setting: 'volume brightness media flashlight hide_crystal set_timer set_alarm hold_notifications calendar_event',
  open: 'open_app open_link show_user copy_text read_aloud own_browser',
  permission: 'always_allow undo',
};
const KIND = Object.fromEntries(Object.entries(KINDS).flatMap(([k, l]) => l.split(' ').map(n => [n, k])));
/** 0 only looks. 1 is easy to take back. 2 acts for the user. 3 reaches beyond this device. 4 changes what Krys itself may do. */
const LEVEL = { look: 0, setting: 1, open: 1, memory: 1, hands: 2, command: 2, service: 2, device: 3, agent: 3, permission: 4 };
/** origin: user, device, agent, queue (the AI put it there) or self (work nobody is there for). seen: something from outside was read in this request. reads: a connected tool that only reads. sends: a command that can send data out. */
function describe(name, { origin = 'user', seen = false, task = '', reads = false, sends = false } = {}) {
  const kind = Object.hasOwn(KIND, name) ? KIND[name] : 'service', out = kind === 'device' || kind === 'agent' || kind === 'service' && !reads || name === 'open_link' || name === 'own_browser' || (kind === 'command' || name === 'queue_task') && sends;
  return { tool: String(name), kind, level: out ? Math.max(3, LEVEL[kind]) : kind === 'service' && reads ? 0 : LEVEL[kind], out, origin, seen: !!seen, task: String(task) };
}
/** What must not leave this device or reach an AI by accident: keys, passwords and card numbers. Returns what kind was found, or ''. */
const KEYS = /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[^-]*-----END [A-Z ]*PRIVATE KEY-----)?|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abprs]-[A-Za-z0-9-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/,
  WORD = String.raw`(?<![A-Za-z])(?:pass(?:word|wd|code)?|secret|api[_-]?key|(?:access|auth|api|bearer|refresh|session|secret)[_-]?token|סיסמ[הא])`, VALUE = String.raw`(?:"[^"\n]{6,}"|'[^'\n]{6,}'|[^\s"',;]{6,})`,
  NAMED = String.raw`(${WORD}["']?\s*[:=]\s*)${VALUE}`, INLINK = String.raw`(:\/\/[^\s/:@"',]+:)[^\s/@"',]{4,}@`, PASS = new RegExp(`${NAMED}|${INLINK}`, 'i'), DIGITS = /(?<!\d)\d+(?:[ -]\d+)*(?!\d)/g, CARDISH = /card|visa|master|amex|כרטיס|אשראי/i;
const luhn = d => { let s = 0; for (let i = d.length - 1, alt = false; i >= 0; i--, alt = !alt) { let n = +d[i]; if (alt && (n *= 2) > 9) n -= 9; s += n; } return s % 10 === 0; };
/** A card number inside a run of digits: 15 to 19 of them, in whole groups, that add up the way cards do. Returns where it starts and ends in the run, or null. */
function cardIn(run) {
  const parts = run.split(/[ -]/); for (let a = 0, from = 0; a < parts.length; from += parts[a++].length + 1) for (let b = a, d = '', to = from; b < parts.length; b++) { d += parts[b]; to += parts[b].length + (b > a ? 1 : 0); if (d.length > 19) break; if (d.length >= 15 && !/^(\d)\1+$/.test(d) && luhn(d)) return [from, to]; }
  return null;
}
/** Digits count as a card when they are written in groups, as cards are, or when the words before them say so. A bare long number is far more often an id. */
const cards = t => [...String(t).matchAll(DIGITS)].map(m => { const at = cardIn(m[0]); return at && (/[ -]/.test(m[0].slice(at[0], at[1])) || CARDISH.test(String(t).slice(Math.max(0, m.index - 40), m.index))) ? [m.index + at[0], m.index + at[1]] : null; }).filter(Boolean);
const card = t => cards(t).length > 0;
const secret = t => { t = String(t || ''); return KEYS.test(t) ? 'key' : PASS.test(t) ? 'password' : card(t) ? 'card number' : ''; };
/** The same text with every key, password and card number in it covered. */
function cover(t) {
  t = String(t).replace(new RegExp(KEYS.source, 'g'), '[a key, kept from you]').replace(new RegExp(NAMED, 'gi'), '$1[kept from you]').replace(new RegExp(INLINK, 'gi'), '$1[kept from you]@');
  for (const [from, to] of cards(t).reverse()) t = t.slice(0, from) + '[a card number, kept from you]' + t.slice(to); return t;
}
/** How it ended, from what the AI was told. */
const ended = text => /^The user said no/.test(text) ? 'no' : /^UNSURE/.test(text) ? 'unsure' : /^(?:NOT |That didn't work|It FAILED|That is Krys|Passwords are|Nobody is there|That is switched off|Only looking)/.test(text) ? 'stopped' : 'done';

class Broker {
  /** file and safe: where the record is kept, encrypted, on this device only. strict(): the newer rules count. noted(rule, what): they only note. */
  constructor({ file = '', safe = null, strict = () => false, noted = () => {}, most = 300, same = 30, odd = 5 } = {}) { Object.assign(this, { file, safe, strict, noted, most, same, odd, n: new Map() }); try { this.l = JSON.parse(safe.decryptString(Buffer.from(fs.readFileSync(file, 'utf8'), 'base64'))); } catch { this.l = []; } }
  /** Before an action: null to go on, or what to tell the AI when this request has run in circles. */
  over(action, a) {
    if (!action.task) return null; const all = action.task + ':', one = all + action.tool + JSON.stringify(a || {}).slice(0, 400), up = k => { const v = (this.n.get(k) || 0) + 1; this.n.set(k, v); return v; };
    if (this.n.size > 4000) this.n.clear(); const total = action.kind === 'look' ? this.n.get(all) || 0 : up(all), again = action.kind === 'look' || action.kind === 'hands' ? 0 : up(one); if (total <= this.most && again <= this.same) return null;
    if (total === this.most + 1 || again === this.same + 1) this.noted('limit', action.tool);
    return this.strict() ? `NOT done: this request has already taken ${total > this.most ? total - 1 + ' steps' : 'the same step ' + (again - 1) + ' times'}. Stop, and tell the user where it stands.` : null;
  }
  /** Before something goes out to a connected tool, another agent, another device, a web address or a command that sends: null to go on, or what to tell the AI. */
  leaves(action, a) {
    const kind = action.out ? secret(typeof a === 'string' ? a : JSON.stringify(a || {}).replace(/\\(.)/g, '$1')) : ''; if (!kind) return null; this.noted('leak', `${kind} in ${action.tool}`);
    return this.strict() ? `NOT done: this holds what looks like a ${kind}. Keys, passwords and card numbers stay on this device. Do it without it, or tell the user.` : null;
  }
  /** What comes back from a command, the clipboard, a file or a connected tool, before the AI reads it. Once the newer rules count, a key or a password in it is covered. */
  shown(action, text) {
    if (!/^(?:command|service|look)$/.test(action.kind) || !secret(text)) return text; this.noted('shown', `${secret(text)} from ${action.tool}`); if (!this.strict()) return text;
    return cover(text);
  }
  /** After it: one line in the record. */
  see(action, text, how = '') { const end = ended(String(text || '')); this.l.push({ t: Date.now(), ...action, how, end });
    if (action.out && action.seen && action.task && end === 'done') { const k = action.task + ':out', n = (this.n.get(k) || 0) + 1; this.n.set(k, n); if (n === this.odd) this.noted('unusual', `${n} things went out in one request after something from outside was read`); }
    if (this.l.length > 1000) this.l = this.l.slice(-1000); this.save(); }
  save() { if (!this.file || !this.safe) return; clearTimeout(this.t); this.t = setTimeout(() => { try { fs.writeFileSync(this.file, this.safe.encryptString(JSON.stringify(this.l)).toString('base64'), { mode: 0o600 }); } catch { /* memory only */ } }, 800); this.t.unref?.(); }
  list(n = 100) { return this.l.slice(-n).reverse(); }
}
module.exports = { Broker, describe, ended, secret, cover, KIND, LEVEL };

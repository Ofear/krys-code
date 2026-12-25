'use strict';
/** The tools and rules behind promises, decisions, routines and standing tasks. The same as Life.java. Everything is kept in the shared mind, so it is the same on every device. */
const s = d => ({ type: 'string', description: d }), i = d => ({ type: 'integer', description: d }), b = d => ({ type: 'boolean', description: d });
const T = (name, description, properties = {}, required = []) => ({ name, description, parameters: { type: 'object', properties, required } });
const specs = [
  T('note_promise', 'Keep something the user said they would do for someone, or by some time. Use it whenever they say so, without being asked. You will have a draft or a reminder ready in time.', { what: s('What they promised, in a few words'), to: s('To whom, if anyone'), due: s('When, as local YYYY-MM-DDTHH:MM. Work out words like "tomorrow". Leave out if no time was given') }, ['what']),
  T('note_decision', 'Keep a decision the user made and why, so they can ask about it later. Use it whenever they settle something that matters and give a reason.', { what: s('What was decided'), why: s('Their reasons, in their own terms'), instead: s('What they decided against') }, ['what', 'why']),
  T('decision_outcome', 'Note how an earlier decision turned out.', { id: s('Id of the decision'), outcome: s('What happened'), regret: b('true if they would choose differently now') }, ['id', 'outcome']),
  T('watch_for', 'Keep an eye on something and tell the user when it happens, for example a price, a page or a reply. Give check to look every so often, or notification to wait for a notification on the phone.', { what: s('What to look for, complete enough to judge it later without this conversation'), how: { type: 'string', enum: ['check', 'notification'], description: 'check: look it up regularly. notification: a message or alert arriving on the phone' }, every_minutes: i('How often to check, at least 15'), app: s('For notification: only from this app'), words: s('For notification: only when it contains this name or word'), until: s('When to stop, as local YYYY-MM-DDTHH:MM; two weeks if left out') }, ['what', 'how']),
  T('do_tonight', 'Put something on the list for the night, when the user wants it ready by morning: research, comparing, drafting, summing up. It can look things up and write, but not send or change anything.', { task: s('The whole task, complete without this conversation') }, ['task']),
  T('done_with', 'Finish or remove a promise, standing task, night task, routine or decision.', { id: s('Its id') }, ['id']),
  T('use_routine', 'Get the steps of a routine the user taught you, then carry them out.', { name: s('Its name') }, ['name']),
  T('change_routine', 'Bring a routine up to date after its steps no longer fitted, for example because the app has changed. First finish the job another way and see that it worked; then give the complete new steps.', { name: s('Its name'), steps: s('All the steps, numbered, as they work now'), why: s('What had changed, in a few words') }, ['name', 'steps', 'why']),
  T('note_slip', 'Note that you could not do something the user wanted, or did it badly, so you can work on it later.', { what: s('What was wanted and what went wrong, in one sentence') }, ['what']),
  T('use_idea', 'Only when the user has answered one of your ideas for getting better: whether to use it.', { id: s('Its id'), yes: b('true to use it, false to drop it') }, ['id', 'yes']),
  T('ask_future_me', 'For a big decision, or when the user asks for it: hear the user as they will be a year from now, built from their own past decisions and how those turned out. Pass on what it says.', { question: s('The decision, with everything relevant that was said') }, ['question']),
  T('brief_me', 'What to know before meeting or talking to someone: promises, facts, the last things said about them.', { person: s('Their name') }, ['person']),
];
const LATE = 14 * 864e5, when = (d, other = 0) => { const t = d ? new Date(/T/.test(d) ? d : d + 'T09:00').getTime() : NaN; return Number.isFinite(t) ? t : other; };
const day = t => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const line = x => x.k === 'promise' ? `promised${x.to ? ` ${x.to}` : ''}: ${x.what}${x.due ? `, due ${day(x.due)}` : ''}${x.draft ? ' (a draft is ready)' : ''}` : x.k === 'decision' ? `decided: ${x.what}. Why: ${x.why}${x.instead ? `. Instead of: ${x.instead}` : ''}${x.outcome ? `. How it went: ${x.outcome}${x.regret ? ' (regrets it)' : ''}` : ''}`
  : x.k === 'watch' ? `watching for: ${x.what}${x.last ? `. Last look: ${x.last}` : ''}` : x.k === 'night' ? `for tonight: ${x.what}` : x.k === 'routine' ? `routine "${x.name}"${x.about ? `: ${x.about}` : ''}` : '';

/** One call of a tool. mind: the shared mind. me: { id, name } of this device. future(question): asks the AI as the user a year on. Undefined when the name isn't one of these. */
async function run(name, a, { mind, me, future, words, better }) {
  const t = v => String(v || '').trim();
  switch (name) {
    case 'note_promise': { if (!t(a.what)) return 'Say what was promised.'; const same = mind.items('promise').find(p => p.what.toLowerCase() === t(a.what).toLowerCase()); if (same) { mind.change(same.id, { due: when(a.due, same.due), to: t(a.to) || same.to }); return `Already kept, brought up to date [${same.id}].`; } const x = mind.keep('promise', { what: t(a.what).slice(0, 300), to: t(a.to).slice(0, 60), due: when(a.due), dev: me.id }); return `Kept [${x.id}].${x.due ? ` It will be prepared before ${day(x.due)}.` : ''}`; }
    case 'note_decision': { if (!t(a.what) || !t(a.why)) return 'Both the decision and the reason are needed.'; const x = mind.keep('decision', { what: t(a.what).slice(0, 300), why: t(a.why).slice(0, 600), instead: t(a.instead).slice(0, 300) }); return `Kept [${x.id}].`; }
    case 'decision_outcome': { const x = mind.item(a.id); if (x?.k !== 'decision') return 'There is no decision with that id.'; mind.change(x.id, { outcome: t(a.outcome).slice(0, 400), regret: a.regret === true }); return 'Noted.'; }
    case 'watch_for': { if (!t(a.what)) return 'Say what to look for.'; if (mind.items('watch').length >= 20) return 'There are 20 already. Ask which one to drop.'; const n = a.how === 'notification'; if (n && !t(a.app) && !t(a.words)) return 'Give the app, a name or a word, so not every notification is looked at.';
      const x = mind.keep('watch', { what: t(a.what).slice(0, 500), how: n ? 'notification' : 'check', every: Math.max(15, Math.min(10080, Number(a.every_minutes) || 60)), app: t(a.app).slice(0, 40), words: t(a.words).slice(0, 60), until: when(a.until, Date.now() + LATE), dev: me.id, next: Date.now() + 60000 }); return `Watching [${x.id}] until ${day(x.until)}.${n ? ' This works on the phone, once Krys may see notifications there.' : ` Checking every ${x.every} minutes from this ${me.name} while it is on.`}`; }
    case 'do_tonight': { if (!t(a.task)) return 'Say what to do.'; const x = mind.keep('night', { what: t(a.task).slice(0, 1200), dev: me.id }); return `On tonight's list [${x.id}]. This ${me.name} has to stay on; if it sleeps, it is done when it wakes.`; }
    case 'done_with': { const x = mind.item(a.id); if (!x) return 'There is nothing with that id.'; mind.drop(x.id); return 'Done.'; }
    case 'use_routine': { const w = t(a.name).toLowerCase(), x = mind.items('routine').find(r => r.name.toLowerCase() === w) || mind.items('routine').find(r => r.name.toLowerCase().includes(w) || w.includes(r.name.toLowerCase())); if (!x) return 'There is no routine by that name. Routines: ' + (mind.items('routine').map(r => r.name).join(', ') || 'none'); return `The user taught you this on their ${x.on}. Do the same, adapting to what is on the screen and to what they ask for now. Steps that send, pay or delete still ask them. If a step no longer fits, find the new way, check that it worked, and then use change_routine.\n${x.steps}`; }
    case 'change_routine': { const w = t(a.name).toLowerCase(), x = mind.items('routine').find(r => r.name.toLowerCase() === w); if (!x) return 'There is no routine by that name.'; if (t(a.steps).length < 10 || !t(a.why)) return 'Give all the steps, and what had changed.'; mind.change(x.id, { steps: t(a.steps).slice(0, 6000), was: x.steps, fixed: Date.now(), whyFixed: t(a.why).slice(0, 200) }); return 'The routine is up to date. Tell the user in one sentence what had changed.'; }
    case 'note_slip': return better ? (better.slip('gave up', t(a.what)), 'Noted. Now tell the user plainly what did not work.') : 'Noted.';
    case 'use_idea': return better ? better.answer(t(a.id), a.yes === true) : 'That is not possible here.';
    case 'ask_future_me': return 'The user, a year from now, says:\n' + await future(t(a.question));
    case 'brief_me': { const p = t(a.person).toLowerCase(); if (!p) return 'Say who.'; const f = brief(mind, p, words); return f.length ? f.join('\n') : `Nothing is kept about ${a.person}. Try recall for earlier conversations.`; }
  }
}
/** What is worth knowing about a person, most pressing first. */
function brief(mind, name, words) {
  const n = String(name).toLowerCase().trim(), has = x => (' ' + String(x || '').toLowerCase() + ' ').match(new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u')); void words;
  return [...mind.items('promise').filter(p => has(p.to) || has(p.what)).sort((a, b) => (a.due || 9e15) - (b.due || 9e15)).map(p => `You promised${p.to ? ` ${p.to}` : ''}: ${p.what}${p.due ? ` (${day(p.due)})` : ''}`), ...mind.memories().filter(m => has(m.x)).map(m => m.x), ...mind.items('decision').filter(d => has(d.what) || has(d.why)).map(d => `Decided: ${d.what}`)].slice(0, 8);
}
/** What the AI should always have in mind. */
function prompt(mind) {
  const p = mind.items('promise').sort((a, b) => (a.due || 9e15) - (b.due || 9e15)).slice(0, 25), w = mind.items('watch'), n = mind.items('night').filter(x => !x.result), r = mind.items('routine'), d = mind.items('decision').sort((a, b) => b.at - a.at).slice(0, 12), out = [];
  const add = (h, l) => { if (l.length) out.push(h + '\n' + l.map(x => `[${x.id}] ${line(x)}`).join('\n')); };
  add('Open promises the user made:', p); add('Standing tasks:', w); add('On the list for tonight:', n); add('Routines the user taught you (get the steps with use_routine):', r); add('Their latest decisions:', d);
  return 'You are meant to be a second self for the user, not a tool they operate: notice promises and decisions in what they say and keep them with note_promise and note_decision without making a fuss, and use what you know. Always be open that you are Krys, never pretend to be the user to other people.' + (out.length ? '\n' + out.join('\n') : '');
}
const search = (mind, queries, words) => { const w = new Set([].concat(queries).flatMap(words)); return mind.items().filter(x => words(line(x)).some(k => w.has(k))).map(x => `[${x.id}] ${day(x.at)}: ${line(x)}`); };
module.exports = { specs, run, prompt, line, brief, search, when, day };

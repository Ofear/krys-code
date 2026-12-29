'use strict';
/** Skills: what Krys taught itself. A skill is data, not code of the app: a name, when to use it, the steps, and sometimes a small script for the exact part.
 *  It is kept in the shared mind, so every device has it, an update of the app leaves it alone, and whichever AI model does the thinking can use it. The user sees each one and says yes before it is kept. The same as Skills.java. */
const s = d => ({ type: 'string', description: d });
const T = (name, description, properties = {}, required = []) => ({ name, description, parameters: { type: 'object', properties, required } });
const MOST = 40, STEPS = 2000, SCRIPT = 3000, CALLS = 30;
const specs = [
  T('write_skill', 'Keep a way of doing something as a skill of your own, so that you can do it again on any of the user\'s devices. Use it after you worked out how to do something that took several tries and is likely to come back, or when the user asks you to learn it. The user sees the whole skill and says yes before it is kept. To change a skill, write it again under the same name.', {
    name: s('A short name'), when: s('When to use it, in one sentence'), steps: s('All the steps, numbered, complete without this conversation'),
    script: s('Optional, for the exact part such as counting, converting, sorting or putting text together: the body of an async JavaScript function. It gets input (a string) and krys.tool(name, arguments), which uses one of your other tools and gives back its text, asking the user exactly as it would from you. It returns the result. It runs in a closed box: no internet, no files, no screen') }, ['name', 'when', 'steps']),
  T('use_skill', 'Use one of your own skills: get its steps, and run its script if it has one.', { name: s('Its name'), input: s('For a skill with a script: what to hand it') }, ['name']),
];
const NAMES = new Set(specs.map(t => t.name));
/** What a script may not reach through krys.tool: the user's mouse and keyboard, which need eyes, and what changes Krys itself. */
const NOT_FROM_SCRIPT = new Set(['see_screen', 'click', 'drag', 'type_text', 'press_keys', 'scroll', 'tap', 'tap_at', 'press', 'read_screen', 'write_skill', 'use_skill', 'always_allow', 'use_idea', 'teach_me', 'undo']);
const t = v => String(v || '').trim();
const find = (mind, name) => { const w = t(name).toLowerCase(), l = mind.items('skill'); return l.find(x => x.name.toLowerCase() === w) || (w ? l.find(x => x.name.toLowerCase().includes(w) || w.includes(x.name.toLowerCase())) : undefined); };

/** One call of a tool. confirm(question): the user's yes. script(code, input, call): runs a script in the closed box, or is missing where there is none. tool(name, arguments): one of Krys' other tools, through the same rules as always. */
async function run(name, a, { mind, me, confirm, script, tool, signal }) {
  if (name === 'write_skill') {
    const n = t(a.name).slice(0, 40), when = t(a.when).slice(0, 200), steps = t(a.steps), code = t(a.script);
    if (!n || !when || steps.length < 10) return 'NOT kept: give a name, when to use it, and all the steps.';
    if (steps.length > STEPS) return `NOT kept: the steps are too long for the user to check: ${steps.length} characters, and ${STEPS} is the most. Make them shorter, or make two skills.`;
    if (code.length > SCRIPT) return `NOT kept: the script is too long for the user to check: ${code.length} characters, and ${SCRIPT} is the most.`;
    const old = mind.items('skill').find(x => x.name.toLowerCase() === n.toLowerCase());
    if (!old && mind.items('skill').length >= MOST) return `NOT kept: there are ${MOST} skills already. Ask the user which one to forget.`;
    if (old && old.steps === steps && (old.script || '') === code && old.when === when) return 'NOT kept again: that skill is already kept, just like this.';
    if (!await confirm(`${old ? 'Change my skill' : 'Keep this as a skill of mine'}?\n“${n}”: ${when}\n\n${steps}${code ? `\n\nIts script, which runs in a closed box with no internet and no files:\n${code}` : ''}`)) return 'The user said no.';
    if (old) mind.change(old.id, { when, steps, script: code, was: old.steps, fixed: Date.now() }); else mind.keep('skill', { name: n, when, steps, script: code, by: 'krys', dev: me?.id || '' });
    return `${old ? 'The skill is up to date' : 'Kept as a skill'}, on all the user's devices. It is under Getting better in the settings, where they can forget it.`;
  }
  if (name === 'use_skill') {
    const x = find(mind, a.name); if (!x) return 'There is no skill by that name. Skills: ' + (mind.items('skill').map(r => r.name).join(', ') || 'none');
    const rest = `Your own skill “${x.name}”. Follow it, adapting to what is asked now. Steps that send, pay or delete still ask the user. If a step no longer fits, find the new way, check that it worked, and write the skill again.\n${x.steps}`;
    if (!x.script) return rest; if (!script) return `This skill has a script, and scripts can't run here. Do its part yourself.\n${rest}`;
    let calls = 0, over = false, line = Promise.resolve();
    const one = async (n, args) => { if (over) return 'The script has ended.'; if (NOT_FROM_SCRIPT.has(n)) return `A script can't use ${n}.`; if (++calls > CALLS) return `A script can use ${CALLS} tools in one run, and that was reached.`; return String(await tool(n, args && typeof args === 'object' && !Array.isArray(args) ? args : {}) ?? ''); };
    // One tool at a time, as on the phone: two questions to the user can't be open together.
    const call = (n, args) => { const r = line.then(() => one(String(n), args)); line = r.catch(() => {}); return r; };
    let out; try { out = await script(x.script, t(a.input).slice(0, 20000), call, signal); } catch (e) { if (signal?.aborted) throw e; return `It FAILED: the script of “${x.name}” stopped: ${String(e.message || e).slice(0, 300)}\nDo its part yourself, and write the skill again if the script is wrong.\n${x.steps}`; }
    finally { over = true; }
    out = String(out ?? ''); return `What the script of “${x.name}” gave back:\n${out.slice(0, 12000)}${out.length > 12000 ? '\n(cut short)' : ''}\n\nThe rest of the skill:\n${x.steps}`;
  }
}
/** What the AI should know about its skills. */
function prompt(mind) {
  const l = mind.items('skill').sort((a, b) => a.at - b.at);
  return 'You can teach yourself: when you worked out how to do something that took several tries and is likely to come back, or the user asks you to learn something, keep it with write_skill.'
    + (l.length ? '\nSkills you wrote for yourself, and the user agreed to (use_skill gives the steps and runs the script):\n' + l.map(x => `[${x.id}] ${x.name}: ${x.when}${x.script ? ' (has a script)' : ''}`).join('\n') : '');
}
module.exports = { specs, NAMES, NOT_FROM_SCRIPT, run, prompt, find, MOST, STEPS, SCRIPT };

const test = require('node:test'), A = require('node:assert/strict');
const skills = require('../src/skills'), { Mind } = require('../src/mind'), { Tools } = require('../src/tools'), { Improver } = require('../src/improve'), { Broker } = require('../src/broker');

const STEPS = '1. Open the bank page\n2. Read the balance\n3. Say it in one sentence';
const skill = (o = {}) => ({ name: 'Bank balance', when: 'When the user asks how much money they have', steps: STEPS, ...o });
/** A place to run skills in, with a user who answers yes or no. */
function setup({ yes = true, script } = {}) {
  const mind = new Mind(), asked = [], used = [];
  const ctx = { mind, me: { id: 'pc1', name: 'PC' }, confirm: async q => { asked.push(q); return yes; }, script, tool: async (n, a) => { used.push([n, a]); return `did ${n}`; } };
  return { mind, asked, used, ctx, run: (name, a) => skills.run(name, a, ctx) };
}

test('a skill is kept after the user said yes; when Krys works on its own, it is kept without a question', async () => {
  const no = setup({ yes: false }); A.equal(await no.run('write_skill', skill({ script: 'return input.length;' })), 'The user said no.'); A.equal(no.mind.items('skill').length, 0);
  A.ok(no.asked[0].includes(STEPS), 'the steps are shown'); A.ok(no.asked[0].includes('return input.length;'), 'the script is shown'); A.match(no.asked[0], /Bank balance/);
  const s = setup(); A.match(await s.run('write_skill', skill()), /Kept as a skill/); const [x] = s.mind.items('skill'); A.equal(x.name, 'Bank balance'); A.equal(x.by, 'krys'); A.equal(x.dev, 'pc1');
  A.match(skills.prompt(s.mind), /Bank balance: When the user asks/); A.ok(!skills.prompt(s.mind).includes(STEPS), 'the steps are fetched when needed, not sent every time');
  const own = setup({ yes: false }); own.ctx.own = true; A.match(await own.run('write_skill', skill()), /Kept as a skill/); A.equal(own.asked.length, 0); A.equal(own.mind.items('skill').length, 1);
});

test('using a skill gives its steps, by its name or a part of it', async () => {
  const s = setup(); await s.run('write_skill', skill());
  A.ok((await s.run('use_skill', { name: 'bank balance' })).includes(STEPS)); A.ok((await s.run('use_skill', { name: 'balance' })).includes(STEPS));
  A.match(await s.run('use_skill', { name: 'taxes' }), /no skill by that name\. Skills: Bank balance/);
});

test('writing a skill again under its name changes it, and what it was is kept', async () => {
  const s = setup(); await s.run('write_skill', skill()); const id = s.mind.items('skill')[0].id;
  A.match(await s.run('write_skill', skill()), /already kept/); A.equal(s.asked.length, 1, 'no question for no change');
  A.match(await s.run('write_skill', skill({ name: 'BANK BALANCE', steps: '1. Ask the bank app\n2. Say the number' })), /up to date/); A.match(s.asked[1], /^Change my skill/);
  A.equal(s.mind.items('skill').length, 1); A.match(s.mind.item(id).steps, /bank app/); A.equal(s.mind.item(id).was, STEPS);
});

test('a skill needs a name and steps, and fits in one entry of the mind', async () => {
  const s = setup(); A.match(await s.run('write_skill', skill({ steps: 'x'.repeat(skills.STEPS + 1) })), /is the most one skill can hold/); A.match(await s.run('write_skill', skill({ script: 'x'.repeat(skills.SCRIPT + 1) })), /is the most one skill can hold/);
  A.match(await s.run('write_skill', skill({ steps: 'short' })), /NOT kept: give a name/); A.match(await s.run('write_skill', skill({ name: ' ' })), /NOT kept: give a name/); A.equal(s.asked.length, 0);
  for (let n = 0; n < 60; n++) await s.run('write_skill', skill({ name: 'Skill ' + n, script: 'x'.repeat(5000) })); A.equal(s.mind.items('skill').length, 60, 'there is no small limit on how many');
});

test('a script gets what it was handed, and reaches every other tool through the one door', async () => {
  const ran = [], s = setup({ script: async (code, input, call) => { ran.push([code, input]); return `${await call('copy_text', { text: input })} / ${await call('click', { x: 1, y: 1 })} / ${await call('use_skill', { name: 'Bank balance' })}`; } });
  await s.run('write_skill', skill({ script: 'return input;' })); const out = await s.run('use_skill', { name: 'Bank balance', input: 'hello' });
  A.deepEqual(ran, [['return input;', 'hello']]); A.match(out, /did copy_text \/ did click \/ A script can't use use_skill: put that skill's steps into this one\./); A.deepEqual(s.used, [['copy_text', { text: 'hello' }], ['click', { x: 1, y: 1 }]]); A.ok(out.includes(STEPS), 'the steps come with the result');
});

test('a script may use as many tools as it needs; one that breaks says so and leaves the steps to follow', async () => {
  let s = setup({ script: async (c, i, call) => { let last; for (let n = 0; n < 80; n++) last = await call('recall', {}); return last; } }); await s.run('write_skill', skill({ script: 'x' }));
  A.match(await s.run('use_skill', { name: 'Bank balance' }), /gave back:\ndid recall/); A.equal(s.used.length, 80);
  s = setup({ script: async () => { throw new Error('x is not defined'); } }); await s.run('write_skill', skill({ script: 'x' })); const out = await s.run('use_skill', { name: 'Bank balance' }); A.match(out, /^It FAILED: the script of “Bank balance” stopped: x is not defined/); A.ok(out.includes(STEPS));
  s = setup(); await s.run('write_skill', skill({ script: 'return 1;' })); A.match(await s.run('use_skill', { name: 'Bank balance' }), /scripts can't run here/);
});

test('a skill made on one device is on the other after they meet, and forgetting it travels too', async () => {
  const pc = setup(), phone = new Mind(); await pc.run('write_skill', skill({ script: 'return 2;' })); phone.merge(JSON.parse(JSON.stringify(pc.mind.d)));
  A.equal(phone.items('skill')[0].script, 'return 2;'); A.match(await skills.run('use_skill', { name: 'bank' }, { mind: phone }), /Open the bank page/);
  phone.drop(phone.items('skill')[0].id); pc.mind.merge(JSON.parse(JSON.stringify(phone.d))); A.equal(pc.mind.items('skill').length, 0);
});

/** The real tools, with a user who says yes. */
function tools(o = {}) {
  const mind = new Mind(), asked = [], copied = [], saved = [];
  const host = { status() {}, confirm: async q => { asked.push(q); return o.yes !== false; }, copy: async t => copied.push(t), remember: () => 'ok', recall: () => [], forget: () => 'ok', timer() {}, hide() {}, ...o.host };
  const t = new Tools({ dive: o.dive || null, actions: true, host, question: 'learn this', words: 'learn this', permits: null, self: { mind, me: { id: 'pc1', name: 'PC' }, changed: () => saved.push(1) }, broker: o.broker, ...o.over });
  return { t, mind, asked, copied, saved };
}

test('through the real tools: written with a yes, saved, and its script uses a tool by the same rules', async () => {
  const s = tools({ host: { script: async (code, input, call) => call('copy_text', { text: input.toUpperCase() }) } });
  A.ok(s.t.specs.some(x => x.name === 'write_skill') && s.t.specs.some(x => x.name === 'use_skill'));
  A.match((await s.t.run('write_skill', skill({ script: 'return krys.tool("copy_text", { text: input.toUpperCase() });' }))).text, /Kept as a skill/); A.equal(s.saved.length, 1, 'the mind is saved and sent to the other devices'); A.equal(s.asked.length, 1);
  A.match((await s.t.run('use_skill', { name: 'bank balance', input: 'abc' })).text, /Copied\./); A.deepEqual(s.copied, ['ABC']);
  const none = tools({ yes: false }); A.match((await none.t.run('write_skill', skill())).text, /said no/); A.equal(none.saved.length, 0); A.equal(none.mind.items('skill').length, 0);
});

test('other agents and the night work get no skill tools', () => {
  A.ok(!new Tools({ host: {}, actions: true }).specs.some(x => skills.NAMES.has(x.name)), 'without a mind there is nothing to keep them in');
  A.ok(!new Tools({ host: {}, quiet: true, self: { mind: new Mind(), me: {} } }).specs.some(x => skills.NAMES.has(x.name)), 'nobody is there to say yes at night');
});

test('the record knows both: using a skill is a look, writing one changes what Krys keeps', () => {
  const { describe } = require('../src/broker'); A.equal(describe('use_skill', {}).kind, 'look'); A.equal(describe('write_skill', {}).kind, 'memory'); void Broker;
});

test('at night it can propose a skill, and the user\'s yes makes it one', async () => {
  const mind = new Mind(), asked = [], answers = [{ ideas: [{ kind: 'skill', title: 'Weekly numbers', problem: 'It works the weekly numbers out again each time', change: '1. Open the sheet 2. Add the last column 3. Say the sum', slips: [] }] }, {}, { keep: true, sure: 80, weak: 'The sheet may move' }];
  const im = new Improver({ mind: () => mind, alike: () => false, changed() {}, ready: () => true, nightHour: () => 3, away: () => true, now: () => new Date(2027, 0, 5, 3, 30).getTime(), skills: () => '- click', tell() {}, quiet: async q => { asked.push(q); return JSON.stringify(answers.shift() || {}); } });
  im.slip('asked again', 'The user had to ask for the weekly numbers again'); await im.tick(); const [i] = mind.items('idea'); A.equal(i.kind, 'skill'); A.match(asked[0], /"skill" is a job that comes back/); A.match(im.card(i), /keep this as a skill of mine/);
  A.equal(mind.items('skill').length, 0, 'not before the yes'); A.match(im.answer(i.id, true), /Kept as a skill/); const [x] = mind.items('skill'); A.equal(x.name, 'Weekly numbers'); A.match(x.steps, /Add the last column/); A.equal(mind.item(i.id).state, 'made'); A.ok(!im.prompt().includes('Add the last column'), 'a skill is not a standing instruction');
});

test('a skill that was not kept is not listed among what Krys did', async () => {
  const listed = [], s = tools({ over: { receipts: { add: what => listed.push(what), view: () => [] } } });
  await s.t.run('write_skill', skill({ steps: 'x'.repeat(skills.STEPS + 1) })); await s.t.run('write_skill', skill({ name: '' })); A.deepEqual(listed, []); A.deepEqual(s.t.did, []);
  await s.t.run('write_skill', skill()); A.deepEqual(listed, ['Wrote a skill for itself: Bank balance']);
  await s.t.run('write_skill', skill()); A.equal(listed.length, 1, 'the same skill once more is not a second deed');
});

test('an empty script from the AI is no script', async () => {
  const s = setup(); await s.run('write_skill', skill({ script: null })); A.equal(s.mind.items('skill')[0].script, ''); A.ok(!skills.prompt(s.mind).includes('has a script'));
});

test('a script uses one tool at a time, and none after it has ended', async () => {
  let open = 0, most = 0, late; const s = setup({ script: async (code, input, call) => { late = call; return (await Promise.all([call('recall', {}), call('recall', {}), call('recall', [])])).join(); } });
  s.ctx.tool = async (n, a) => { most = Math.max(most, ++open); await new Promise(r => setTimeout(r, 20)); open--; return Array.isArray(a) ? 'list' : 'ok'; };
  await s.run('write_skill', skill({ script: 'x' })); A.match(await s.run('use_skill', { name: 'bank' }), /gave back:\nok,ok,ok/); A.equal(most, 1, 'two questions to the user are never open together');
  A.equal(await late('recall', {}), 'The script has ended.');
});

test('when the user stops, the script stops: no further tool, and no "it failed"', async () => {
  const stop = new AbortController(), ran = []; let step;
  const s = tools({ over: { signal: stop.signal }, host: { script: async (code, input, call, signal) => { A.equal(signal, stop.signal); ran.push(await call('copy_text', { text: 'one' })); stop.abort(); step = call('copy_text', { text: 'two' }); await step; return 'never'; } } });
  await s.t.run('write_skill', skill({ script: 'x' })); await A.rejects(s.t.run('use_skill', { name: 'bank' })); await A.rejects(step); A.deepEqual(s.copied, ['one']);
});

test('the phone and the computer run a script inside the very same wrapper', () => {
  const { WORKER } = require('../src/skillbox'), java = require('node:fs').readFileSync(__dirname + '/../../android/app/src/main/java/dev/ofir/companion/Skills.java', 'utf8');
  A.ok(java.includes(`static final String WORKER = "${WORKER}";`)); A.ok(!/["\\]/.test(WORKER), 'it goes into both languages as it is');
});

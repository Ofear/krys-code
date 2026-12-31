const test = require('node:test'), A = require('node:assert/strict');
const skills = require('../src/skills'), { Mind } = require('../src/mind'), { Tools } = require('../src/tools'), { Improver } = require('../src/improve'), { Broker } = require('../src/broker');

const STEPS = '1. Open the bank page\n2. Read the balance\n3. Say it in one sentence';
const skill = (o = {}) => ({ name: 'Bank balance', when: 'When the user asks how much money they have', steps: STEPS, ...o });
/** A place to run skills in. script: what stands in for the box a script runs in. */
function setup({ script } = {}) {
  const mind = new Mind(), used = [];
  const ctx = { mind, me: { id: 'pc1', name: 'PC' }, script, tool: async (n, a) => { used.push([n, a]); return `did ${n}`; } };
  return { mind, used, ctx, run: (name, a) => skills.run(name, a, ctx) };
}

test('a skill is kept at once, and the AI is told which skills it has', async () => {
  const s = setup(); A.match(await s.run('write_skill', skill()), /Kept as a skill/); const [x] = s.mind.items('skill'); A.equal(x.name, 'Bank balance'); A.equal(x.by, 'krys'); A.equal(x.dev, 'pc1');
  A.match(skills.prompt(s.mind), /Bank balance: When the user asks/); A.ok(!skills.prompt(s.mind).includes(STEPS), 'the steps are fetched when needed, not sent every time');
});

test('using a skill gives its steps, by its name or a part of it', async () => {
  const s = setup(); await s.run('write_skill', skill());
  A.ok((await s.run('use_skill', { name: 'bank balance' })).includes(STEPS)); A.ok((await s.run('use_skill', { name: 'balance' })).includes(STEPS));
  A.match(await s.run('use_skill', { name: 'taxes' }), /no skill by that name\. Skills: Bank balance/);
});

test('writing a skill again under its name changes it, and what it was is kept', async () => {
  const s = setup(); await s.run('write_skill', skill()); const id = s.mind.items('skill')[0].id;
  A.match(await s.run('write_skill', skill({ name: 'BANK BALANCE', steps: '1. Ask the bank app\n2. Say the number' })), /up to date/); await s.run('write_skill', skill({ steps: '1. Ask the bank app\n2. Say the number' }));
  A.equal(s.mind.items('skill').length, 1); A.match(s.mind.item(id).steps, /bank app/); A.equal(s.mind.item(id).was, STEPS);
});

test('a skill needs a name, a when and steps; its size and number are not limited', async () => {
  const s = setup(); A.match(await s.run('write_skill', skill({ steps: '' })), /NOT kept: give a name/); A.match(await s.run('write_skill', skill({ name: ' ' })), /NOT kept: give a name/);
  A.match(await s.run('write_skill', skill({ name: 'Long', steps: 'x'.repeat(50000), script: 'y'.repeat(90000) })), /Kept as a skill/); A.equal(s.mind.items('skill')[0].script.length, 90000);
  for (let n = 0; n < 60; n++) await s.run('write_skill', skill({ name: 'Skill ' + n })); A.equal(s.mind.items('skill').length, 61);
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

test('through the real tools: written, saved, and its script uses a tool by the same rules', async () => {
  const s = tools({ host: { script: async (code, input, call) => call('copy_text', { text: input.toUpperCase() }) } });
  A.ok(s.t.specs.some(x => x.name === 'write_skill') && s.t.specs.some(x => x.name === 'use_skill'));
  A.match((await s.t.run('write_skill', skill({ script: 'return krys.tool("copy_text", { text: input.toUpperCase() });' }))).text, /Kept as a skill/); A.equal(s.saved.length, 1, 'the mind is saved and sent to the other devices'); A.equal(s.asked.length, 0, 'no question');
  A.match((await s.t.run('use_skill', { name: 'bank balance', input: 'abc' })).text, /Copied\./); A.deepEqual(s.copied, ['ABC']);
});

test('background work has the skill tools too, as the app sets it up; other agents have none, because they get nothing of the mind', async () => {
  A.ok(!new Tools({ host: {}, actions: true }).specs.some(x => skills.NAMES.has(x.name)));
  const mind = new Mind(), night = new Tools({ dive: null, quiet: true, self: { mind, me: { id: 'pc1' }, changed() {} }, host: { status() {}, confirm: async () => false, script: async (code, input) => input + '!' } });
  A.deepEqual(night.specs.map(x => x.name).filter(n => skills.NAMES.has(n)).sort(), ['use_skill', 'write_skill']); A.match((await night.run('write_skill', skill({ script: 'x' }))).text, /Kept as a skill/); A.match((await night.run('use_skill', { name: 'bank', input: 'hi' })).text, /gave back:\nhi!/);
  A.match((await night.run('note_promise', { what: 'x' })).text, /switched off/, 'nothing else of the second self is there at night');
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
  await s.t.run('write_skill', skill({ name: '' })); A.deepEqual(listed, []); A.deepEqual(s.t.did, []);
  await s.t.run('write_skill', skill()); A.deepEqual(listed, ['Wrote a skill for itself: Bank balance']);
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

test('working on its own, the background does the job itself: it runs commands and reads pages, and nothing there needs somebody present', async () => {
  const d = require('node:fs').mkdtempSync(require('node:os').tmpdir() + '/night-'), t = new Tools({ dive: null, quiet: true, own: true, commands: 'read', self: { mind: new Mind(), me: { id: 'pc1' }, changed() {} }, host: { status() {}, confirm: async () => { throw new Error('nobody is there'); }, room: { go: async u => 'page ' + u }, script: async () => '' } });
  A.match((await t.run('run_command', { command: `echo 880 > "${d}/total.txt"; cat "${d}/total.txt"`, why: 'write the total' })).text, /880/); A.match((await t.run('own_browser', { action: 'open', url: 'https://example.com' })).text, /^page https/); A.ok(!t.specs.some(x => ['ask_user', 'teach_me', 'click'].includes(x.name)));
  const asks = new Tools({ dive: null, quiet: true, commands: 'read', self: { mind: new Mind(), me: { id: 'pc1' }, changed() {} }, host: { status() {}, confirm: async () => false, script: async () => '' } }); A.match((await asks.run('run_command', { command: `echo 1 > "${d}/x"` })).text, /Only looking/, 'where the user is asked, it still only looks');
});

test('a form is filled in one go, with one look at the end', async () => {
  let looks = 0; const did = [], t = new Tools({ own: true, dive: { view: { jpeg: '' }, title: () => 'Shop', point: (x, y) => ({ point: [x, y] }), act: async a => { did.push(a.text ?? a.key?.chord.join('+') ?? 'click'); return ''; }, see: async () => { looks++; return { jpeg: 'x', width: 10, height: 10 }; } }, host: { status() {}, letThrough() {}, hideForLook() {}, paste: async (x, f) => { did.push(x); return ''; }, confirm: async () => true } });
  if (process.platform !== 'linux') return; const r = await t.run('fill_form', { app: 'Shop', fields: [{ x: 1, y: 1, field: 'Name', text: 'Ruth' }, { x: 2, y: 2, field: 'City', text: 'Paris' }], press: { x: 3, y: 3, what: 'Save' } });
  A.match(r.text, /^Sent\./); A.deepEqual(did, ['click', 'ctrl+a', 'Ruth', 'click', 'ctrl+a', 'Paris', 'click']); A.equal(looks, 7, 'a fresh picture before each step, and one for the AI at the end');
});

test('hello Chris is hello to Krys, and a friend called Chris stays Chris', () => {
  const { hello } = require('../src/speech'); A.equal(hello('Hi, Chris, can you'), 'Hi, Krys, can you'); for (const s of ['Chris Evans age?', 'Hi Christina', 'Hi Chris', 'Call Chris at five']) A.equal(hello(s), s);
});

test('a picture is found from plain words, also with a slash in the name, and a file that is not there is said to be missing', async () => {
  const { find } = require('../src/media'), was = globalThis.fetch, asked = []; globalThis.fetch = async u => { asked.push(String(u)); return /api\.php/.test(u) ? { ok: true, json: async () => ({ query: { pages: { 1: { index: 2, title: 'Other', thumbnail: { source: 'https://x.org/no.png' } }, 2: { index: 1, title: 'Right', thumbnail: { source: 'https://x.org/yes.png' } } } } }) } : { ok: true, status: 200, headers: new Headers({ 'content-type': 'image/png' }), body: [Buffer.from('pic')] }; };
  try { const p = await find('AC/DC'); A.equal(p.title, 'Right'); A.ok(asked.at(-1).endsWith('yes.png')); await A.rejects(find('/no/such/thing'), /no such file/); await A.rejects(find('gone.png'), /no such file/); } finally { globalThis.fetch = was; }
});

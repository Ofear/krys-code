// One yes that counts, the queue that loses nothing, the history to read, and the language to answer in.
const test = require('node:test'), A = require('node:assert/strict'), permit = require('../src/permit'), cli = require('../src/cli'), { Tools } = require('../src/tools'), { Tasks } = require('../src/tasks'), { Mind } = require('../src/mind'), { History } = require('../src/history'), lang = require('../src/lang'), win = process.platform === 'win32';

const kept = l => new permit.Permits({ get: () => l.v, set: v => { l.v = v; } });
const mk = (o = {}) => { const asked = [], t = new Tools({ dive: { view: {}, title: () => o.title || '', point: (x, y) => ({ x, y }), act: async () => null, see: async () => ({ width: 9, height: 9, jpeg: 'QUJD' }) }, ask: 'risky', own: false, commands: 'read', question: 'work on my project', permits: o.permits === undefined ? kept({ v: [] }) : o.permits, host: { status() {}, confirm: async (q, always) => { asked.push([q, always]); return o.answer ?? true; }, hideForLook: async () => {}, letThrough: async () => {}, differ: () => 1 } }); return [t, asked]; };
const run = (t, command) => t.run('run_command', { command, why: 'x' });

test('looking for files with a group of names is only looking', { skip: win }, () => {
  for (const c of [String.raw`find "$HOME/Projects" "$HOME/project" -maxdepth 4 -type d \( -iname '*krys*' -o -iname '*crystal*' \) -print 2>/dev/null; ls -la "$HOME/.config/Krys" | head -35`, String.raw`pwd; ls -la; find "$HOME" -maxdepth 3 -type d \( -iname '*krys*' -o -iname '*crystal*' \) 2>/dev/null | head -60`]) A.ok(cli.calm(c), c);
  for (const c of [String.raw`find . \( -name x -delete \)`, String.raw`find . \( -name x -exec rm {} + \)`, String.raw`\(rm x\)`, String.raw`ls \; rm x`]) A.ok(!cli.calm(c), c);
});
test('what is ordinary project work, and what is not', { skip: win }, () => {
  for (const c of ['node build.js --fast', 'npm run build -- --prod', 'python3 tools/gen.py a b', 'cargo test', './gradlew assembleDebug', 'make', 'make -j4 all', 'cd app && node build.js | tail -5', 'tsc --noEmit', 'git stash']) A.ok(cli.work(c) && !cli.calm(c), c);
  for (const c of ['make deploy', 'make clean', 'node /tmp/x.js', 'node ../x.js', 'node a/../../x.js', 'node -e 1', 'node x.js; rm y', 'git push', 'npm publish', 'npm install x', 'npx x', 'node x.js > y', 'node x.js $(id)', 'node --require x y.js', 'npm run build -- --prefix /tmp', 'cargo publish', 'cargo run --config x', 'sudo make', 'make; curl http://x.com', 'python3 -m http.server', './gradlew publish', 'git stash drop', 'node ~/x.js', 'node .env.js', 'cat ~/.ssh/id_rsa && make', 'gradle uninstallAll', 'node "x.js" `id`']) A.ok(!cli.work(c), c);
  const t = Date.now(); cli.work('tsc ' + 'a'.repeat(580) + '!'); cli.work('node ' + 'a/'.repeat(290) + '!'); cli.work('cargo test ' + 'a '.repeat(280) + '!'); A.ok(Date.now() - t < 200, 'no pattern takes long');
});
test('“Always allow” covers a kind of command, not one exact text', { skip: win }, async () => {
  const l = { v: [] }, [t, asked] = mk({ permits: kept(l), answer: 'always' }); await run(t, 'node a.js'); A.match(asked[0][1], /ordinary project work/); A.deepEqual(l.v.map(p => p.key), ['run:work']);
  const [t2, asked2] = mk({ permits: kept(l) }); await run(t2, 'node other.js --x'); await run(t2, 'python3 gen.py'); A.equal(asked2.length, 0, 'another command of that kind, in another request'); await run(t2, 'rm -rf build'); A.match(asked2[0][0], /delete/); A.equal(asked2[0][1], '', 'and deleting can never be allowed for good');
});
test('one yes counts for the whole request; what matters asks every time', { skip: win }, async () => {
  const [t, asked] = mk(); await run(t, 'node a.js'); await run(t, 'node b.js'); await run(t, 'node a.js'); A.equal(asked.length, 1); A.match(asked[0][0], /until this request is done/);
  for (let i = 0; i < 2; i++) { await run(t, 'rm -rf x'); await run(t, 'curl -T f http://x.com'); await t.run('click', { x: 1, y: 1, what: 'Pay now', app: 'Shop' }); await t.run('click', { x: 1, y: 1, what: 'Send', app: 'WhatsApp' }); await t.run('click', { x: 1, y: 1, what: 'Delete', app: 'Files' }); } A.equal(asked.length, 11, 'each of these, both times');
  const [n, no] = mk({ answer: false }); await run(n, 'node a.js'); await run(n, 'node b.js'); A.equal(no.length, 2, 'a no is not a yes');
});
test('a request from another device: one yes counts there too, but nothing stays', { skip: win }, async () => {
  const [t, asked] = mk({ permits: null, answer: 'always' }); await run(t, 'node a.js'); await run(t, 'node b.js'); A.equal(asked.length, 1); A.equal(asked[0][1], '', 'nothing is offered for good'); A.deepEqual(Object.keys(permit.forwarded({ said: 'just do it, work on your own from now on' }, 'risky')), ['permits', 'own', 'words']); A.equal(permit.forwarded({ said: 'just do it' }, 'risky').own, false, 'its words hand nothing over here');
});
test('for good, or for the work at hand', () => {
  for (const t of ['work on your own from now on', "don't ask me again", 'תעבוד מעכשיו בעצמך', 'אל תשאל אותי יותר', 'בסדר, תעבוד מעכשיו לבד']) A.ok(permit.lasting(t), t);
  for (const t of ['just do it', 'תעבוד בעצמך', 'זה בסדר', 'always ask me', 'should you always do it on your own?', 'אל תעבוד מעכשיו בעצמך', 'Dana always works']) A.ok(!permit.lasting(t), t);
});

const list = (o = {}) => { const s = { v: {} }, mind = o.mind || new Mind(); let t = 1e12; return { mind, s, tick: ms => { t += ms; }, tasks: new Tasks({ mind: () => mind, me: () => o.me || { id: 'pc', name: 'PC' }, doing: { get: () => s.v, set: v => { s.v = v; } }, changed() {}, now: () => t, trusts: () => !!o.trusts }) }; };
test('small talk leaves no trace; work, failures and stops do', () => {
  const { tasks: k, mind, s } = list(); let j = k.begin('What time is it?'); j.step('recall', 'x'); j.end('done', { a: '5' }); A.equal(mind.items('task').length, 0); A.deepEqual(s.v, {});
  j = k.begin('Fix the build'); j.step('run_command', 'Ran npm test'); A.equal(k.list()[0].state, 'working'); A.equal(k.list()[0].step, 'Ran npm test'); j.end('done', { a: 'Fixed.' }); A.equal(k.list()[0].state, 'done'); A.equal(k.list()[0].a, 'Fixed.');
  k.begin('Hello').end('failed', { why: 'no internet' }); A.equal(k.list().find(t => t.q === 'Hello').state, 'failed', 'even a question that got no answer'); A.deepEqual(s.v, {}, 'and it is not taken for cut off later'); j = k.begin('Long job'); j.step('click', 'Clicked'); j.end('stopped'); j.end('done'); A.equal(k.list().find(t => t.q === 'Long job').state, 'stopped', 'the first end counts'); A.equal(k.begin('x').id, '');
});
test('what was cut off by a crash is found again, once', () => {
  const { tasks: k, mind, s } = list(); k.begin('Write the report'); const j = k.begin('Fix it'); j.step('click', 'Clicked'); const again = list({ mind }); again.s.v = s.v; A.deepEqual(again.tasks.recover().sort(), ['Fix it', 'Write the report']); A.ok(again.tasks.list().every(t => t.state === 'stopped' && /closed/.test(t.why))); A.deepEqual(again.tasks.recover(), []); A.equal(again.tasks.list().length, 2);
});
test('the queue: first in, first out, one device, and the exact yes', () => {
  const { tasks: k, mind } = list(), a = k.add('One'); a.at -= 10; const b = k.add('Two'), c = k.add('On the phone', { dev: 'phone', name: 'phone' }); A.equal(k.next().id, a.id); A.equal(k.before(b), 1); A.equal(k.before(c), 0);
  const j = k.begin(a.q, a); A.equal(k.next().id, b.id); j.end('waiting', { ask: 'Click "Pay"?' }); A.equal(k.list()[0].state, 'waiting'); A.ok(k.act(a.id, 'yes')); A.equal(mind.item(a.id).okay, 'Click "Pay"?'); A.equal(mind.item(a.id).ask, ''); k.begin(a.q, mind.item(a.id)).end('done', { a: 'ok' }); A.equal(mind.item(a.id).okay, '', 'the yes is used up'); A.equal(k.act(a.id, 'yes'), null, 'there is nothing to say yes to'); A.ok(k.act(a.id, 'drop')); A.equal(mind.item(a.id), undefined); A.equal(k.act('none', 'drop'), null);
});
test('work put here by another device needs this device’s own switch', () => {
  const phone = list({ me: { id: 'phone', name: 'phone' } }), x = phone.tasks.add('Do it there', { dev: 'pc', name: 'PC' }), off = list({ mind: phone.mind }), on = list({ mind: phone.mind, trusts: true }); A.equal(phone.tasks.next(), undefined); A.equal(off.tasks.next(), undefined); A.equal(on.tasks.next().id, x.id);
  const own = off.tasks.add('My own'); off.tasks.begin(own.q, own).end('waiting', { ask: 'Delete?' }); phone.tasks.act(own.id, 'yes'); A.equal(off.tasks.next(), undefined, 'a yes from elsewhere counts only then, too'); A.equal(on.tasks.list().filter(t => t.state === 'queued').length, 2);
});
test('the list stays short and keeps what is open', () => { const { tasks: k, mind } = list(); const q = k.add('Still to do'); for (let i = 0; i < 80; i++) { const j = k.begin('t' + i); j.step('click', 'x'); j.end('done'); } A.equal(mind.items('task').filter(t => t.state === 'done').length, 60); A.ok(mind.item(q.id)); });

test('reading back: newest first, page by page, by device and by words', () => {
  const h = new History(), t0 = Date.UTC(2026, 10, 28); h.add([...Array(70)].map((_, i) => ({ id: 'a' + i, t: t0 + i * 36e5, d: i % 2 ? 'phone' : 'PC', q: i === 5 ? 'Where is the invoice?' : 'q' + i, a: 'a' + i })));
  const p = h.page({}); A.equal(p.list.length, 30); A.equal(p.list[0].id, 'a69'); A.ok(p.more); A.deepEqual(p.devices, ['PC', 'phone']); A.equal(p.total, 70); const n = h.page({ before: p.list.at(-1).t }); A.equal(n.list[0].id, 'a39'); A.equal(h.page({ before: n.list.at(-1).t }).more, false); A.ok(h.page({ device: 'phone' }).list.every(x => x.d === 'phone')); A.deepEqual(h.page({ query: 'invoice' }).list.map(x => x.id), ['a5']); A.deepEqual(h.page({ query: 'zebra' }).list, []);
});
test('what was done travels with the conversation, and an unanswered request does not enter it', () => { const m = new Mind(), t = m.add('q', 'a', 'PC', { did: ['Ran x', 'y'.repeat(500)] }), o = new Mind(); o.merge(m.d); A.deepEqual(o.d.turns[0].did[0], 'Ran x'); A.equal(o.d.turns[0].did[1].length, 200); A.equal('did' in m.add('q', 'a', 'PC'), false); void t; });

test('the language is the one of the newest message', () => {
  for (const [t, l] of [['מה השעה?', 'he'], ['תפתח את WhatsApp Web', 'he'], ['open WhatsApp and tell Dana', 'other'], ['ok', ''], ['', ''], ['42', ''], ['כן', 'he']]) A.equal(lang.langOf(t), l, t);
  A.match(lang.answerIn('What is new today?'), /not in Hebrew.*English/); A.match(lang.answerIn('מה חדש?'), /Answer in Hebrew/); A.equal(lang.answerIn('ok'), '');
  A.equal(lang.inLang('Stopped.', 'he'), 'עצרתי.'); A.equal(lang.inLang('Stopped.', 'other'), 'Stopped.'); A.equal(lang.inLang('Something it has no Hebrew for', 'he'), 'Something it has no Hebrew for'); A.match(lang.inLang('Run this in ~/x?\nrm -rf y\n(why)', 'he'), /^להריץ.*~\/x\?\nrm -rf y\n\(why\)$/, 'the command itself is never touched'); A.match(lang.inLang('On your PC: Click "Send" (in Slack)?', 'he'), /^במכשיר PC: ללחוץ על "Send"/);
});

// The real app, real DeskDive and a real browser window; only the AI's replies are scripted. Run through test/e2e.sh
const { _electron } = require('playwright-core'), http = require('node:http'), { execSync } = require('node:child_process'), fs = require('node:fs'), out = process.argv[2];
const sleep = ms => new Promise(r => setTimeout(r, ms)), ev = (...o) => o.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join('');
const call = (n, a) => ev({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c' + Math.random(), name: n, arguments: JSON.stringify(a) } }, { type: 'response.completed' });
const say = t => ev({ type: 'response.output_text.delta', delta: t }, { type: 'response.completed' });
let script = []; const reqs = [];
const shot = n => execSync(`import -window root ${out}/${n}.png`), title = () => { for (let i = 0; i < 10; i++) { const t = readTitle(); if (t) return t; execSync('sleep 0.1'); } return ''; }, readTitle = () => String(execSync('xdotool search --name "Demo|LOG" getwindowname %@ 2>/dev/null || true')).replace(/[\u200e\u202a-\u202e]/g, '').trim();
let bad = 0; const ok = (b, n) => { console.log((b ? 'PASS ' : 'FAIL ') + n); if (!b) bad++; };
(async () => {
  const s = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; reqs.push(JSON.parse(b)); const f = script.shift(); r.end(typeof f === 'function' ? f(reqs.at(-1)) : f || say('Nothing left.')); }).listen(0, '127.0.0.1');
  await new Promise(r => s.on('listening', r));
  const data = fs.mkdtempSync('/tmp/cd-'), gist = await require('./gist-mock')();
  { const { Mind } = require('../src/mind'), { Sync } = require('../src/sync'), m = new Mind(); m.add('What is my code word?', 'Papaya.', 'phone'); m.remember('Likes Turkish coffee'); await Sync.connect('ghp_test', 'correct horse battery staple', m, gist.url); }
  fs.writeFileSync(data + '/settings.json', JSON.stringify({ provider: 'openai', model_openai: 'gpt-6.1-terra', keys: { openai: Buffer.from('k').toString('base64') }, speak: false, learn: false, guess: false, ask: 'task', gender: 1, size: 150, x: 1040, y: 60 }));
  const app = await _electron.launch({ args: ['.', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_GIST: gist.url, COMPANION_TEST_API: 'http://127.0.0.1:' + s.address().port } });
  app.process().stderr.on('data', d => /Error|error:/.test(d) && !/dbus|gpu|vaapi|gl_|GLES|libnotify|StatusNotifier/i.test(d) && console.log('  err', String(d).slice(0, 200)));
  await sleep(3500); shot('up');
  const ask = q => app.evaluate((e, q) => { global.companion.ask(q); }, q), state = () => app.evaluate(() => global.companion.state()), yes = v => app.evaluate((e, v) => global.companion.confirm(v), v);
  const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await f()) return true; return false; };
  const caption = async () => { const w = app.windows().find(w => w.url().includes('caption')); return w.evaluate(() => ({ t: document.getElementById('text').textContent, yn: !document.getElementById('yn').hidden })); };
  const img = r => r.input.at(-1).output?.[1]?.image_url;

  await app.evaluate(({ clipboard }) => clipboard.writeText('mine'));
  script = [call('see_screen', {}), r => { fs.writeFileSync(out + '/seen.jpg', Buffer.from(img(r).split(',')[1], 'base64')); return call('click', { x: 200, y: 181, what: 'the text box' }); },
    call('type_text', { text: 'שלום Ofir', field: 'text box' }), call('click', { x: 65, y: 225, what: 'Hello' }), say('I filled it in and pressed Hello.')];
  await ask('Fill in the box and press Hello');
  ok(await until(async () => (await caption()).yn), 'asks once before using mouse and keyboard'); await sleep(400); shot('asking'); await yes(true);
  ok(await until(async () => (await caption()).t.startsWith('I filled')), 'finishes: ' + (await caption()).t); shot('done');
  ok(title() === 'LOG Hello [שלום Ofir]', 'typed Hebrew and English and clicked: ' + title());
  if (title() !== 'LOG Hello [שלום Ofir]') console.log('WHY', JSON.stringify(reqs.map(r => r.input.at(-1).output?.[0]?.text || r.input.at(-1).output || '')), await app.evaluate(({ clipboard }) => clipboard.readText()));
  ok(reqs.length === 5 && !!img(reqs[4]), 'sees the result of each step');

  ok(await app.evaluate(({ clipboard }) => clipboard.readText()) === 'mine', "the user's clipboard is put back");

  script = [call('see_screen', {}), call('click', { x: 100, y: 269, what: 'Delete everything' }), r => say(/said no/.test(JSON.stringify(r.input.at(-1))) ? 'Okay, I left it alone.' : 'BAD')];
  await ask('Press delete'); ok(await until(async () => /Delete everything/.test((await caption()).t) && (await caption()).yn), 'risky click asks by name: ' + (await caption()).t.slice(0, 60)); shot('risky');
  await yes(false); const okay = await until(async () => (await caption()).t.startsWith('Okay')), after = title(); ok(okay && after === 'LOG Hello [שלום Ofir]', `No means nothing was clicked (answer: ${(await caption()).t} | window: ${after} | told: ${JSON.stringify(reqs.at(-1).input.at(-1)).slice(0, 160)})`);

  script = [call('read_clipboard', {}), r => say('It says ' + r.input.at(-1).output)]; await ask('What did I copy?');
  ok(await until(async () => (await caption()).t.includes('Clipboard: mine')), 'reads what the user copied');

  script = [call('see_screen', {}), r => say('x')]; await ask('look'); await sleep(200); await app.evaluate(() => global.companion.windows().crystal.webContents.executeJavaScript("host.send('tap')")); await sleep(1500);
  ok(await state() === 'idle', 'a click on the crystal stops it'); await sleep(800);
  const left = String(execSync('pgrep -x deskdive || true')).trim(); ok(!left, 'DeskDive is not left running');

  const last = () => reqs.at(-1), said = () => last().input.filter(i => i.role).map(i => i.content);
  const say2 = async (q, a) => { script = [say(a)]; await ask(q); return until(async () => (await caption()).t === a); };
  await app.evaluate(() => global.companion.brain().connect('ghp_test', 'correct horse battery staple')); // joins what the phone already shared
  ok(await say2('And where was I?', 'On your phone.') && said().includes('What is my code word?') && /phone,/.test(last().instructions) && /Likes Turkish coffee/.test(last().instructions), 'carries on the conversation and memories from the phone');
  script = [call('remember', { fact: 'Has a red bicycle' }), say('Got it.')]; await ask('Remember my bike is red'); await until(async () => (await caption()).t === 'Got it.'); await sleep(900);
  const g = JSON.stringify(gist.dump()); ok(!/bicycle|coffee|code word|phone/.test(g), 'GitHub sees no readable text');
  await app.evaluate(() => global.companion.openSettings()); await sleep(2500); shot('settings');
  const w = app.windows().find(w => w.url().includes('index.html')); await w.getByRole('button', { name: 'Voice and character' }).click(); await w.getByText('Male', { exact: true }).click(); await w.getByRole('button', { name: 'Appearance' }).click(); await w.getByRole('switch', { name: 'Show the text window' }).click();
  await w.getByRole('slider').fill('260'); await sleep(500); const b = await app.evaluate(() => global.companion.windows().crystal.getBounds()); ok(b.width === 260 && b.height === 260, 'the real crystal follows the size slider: ' + b.width); shot('size');
  await w.getByRole('button', { name: 'Memory' }).click(); ok(await w.getByText('Has a red bicycle').isVisible() && await w.getByText('Likes Turkish coffee').isVisible(), 'memories are listed'); await w.getByRole('button', { name: 'Your devices' }).click(); ok(await w.getByText('In sync', { exact: true }).first().isVisible(), 'shows it is in sync'); await sleep(200);
  const d = JSON.parse(fs.readFileSync(data + '/settings.json')); ok(d.gender === 2 && d.captions === false, 'settings are saved');
  console.log(bad ? bad + ' failed' : 'all good'); await app.close(); process.exit(bad);
})().catch(e => { console.log('CRASH', e.message); shot('crash'); process.exit(1); });

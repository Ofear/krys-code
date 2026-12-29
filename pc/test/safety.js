// The safety rules in the real app: only the AI is a stand-in. Trust for one request, a lasting change made in the settings, and Krys' own windows and files.
const { _electron } = require('playwright-core'), http = require('node:http'), fs = require('node:fs'), out = process.argv[2] || '/tmp/sf'; fs.mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms)), ev = (...o) => o.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join(''), call = (n, a) => ev({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c' + Math.random(), name: n, arguments: JSON.stringify(a) } }, { type: 'response.completed' }), say = t => ev({ type: 'response.output_text.delta', delta: t }, { type: 'response.completed' });
let bad = 0; const ok = (b, n, x) => { console.log((b ? 'PASS ' : 'FAIL ') + n + (b || x === undefined ? '' : ' :: ' + JSON.stringify(x)?.slice(0, 500))); if (!b) bad++; }, until = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) { let v; try { v = await f(); } catch { /* a window was just replaced */ } if (v) return v; } return false; };
(async () => {
  let script = []; const reqs = [], last = r => JSON.stringify(r.input.at(-1));
  const ai = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const j = JSON.parse(b); reqs.push(j); const f = script.shift(); r.end(typeof f === 'function' ? f(j) : f || say('(nothing scripted)')); }).listen(0, '127.0.0.1');
  const data = fs.mkdtempSync('/tmp/sf-');
  fs.writeFileSync(data + '/settings.json', JSON.stringify({ provider: 'openai', model_openai: 'gpt-6.1-terra', keys: { openai: Buffer.from('k').toString('base64') }, gender: 2, learn: false, speak: false, size: 150, x: 1080, y: 60, ask: 'risky', cli: 'ask' })); await sleep(200);
  const app = await _electron.launch({ args: ['.', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_API: 'http://127.0.0.1:' + ai.address().port } });
  app.process().stderr.on('data', d => /Error|rror:/.test(d) && !/gpu|dbus|vaapi|GL|gl_/i.test(d) && console.log('  err', String(d).slice(0, 300))); await sleep(3500);
  const run = (f, a) => app.evaluate(f, a), st = () => run(() => global.companion.state()), cap = () => app.windows().find(w => w.url().includes('caption')).evaluate(() => document.getElementById('text').textContent);
  const start = async (q, s) => { script = s; await run((e, q) => { global.companion.ask(q); }, q); }, asking = () => run(() => global.companion.asking()), idle = () => until(async () => await st() === 'idle' && !script.length), type_ = q => run((e, q) => { global.companion.ask(q); }, q);
  const d = () => run(() => { const s = global.companion.store(); return { ask: s.get('ask'), rules: s.get('rules'), watched: (s.d.watched || []).map(w => w.rule) }; }), set = (k, v) => run((e, [k, v]) => { global.companion.store().set(k, v); }, [k, v]);
  const del = n => call('run_command', { command: 'rm -rf /tmp/sf-none' + n, why: 'Clean' }), told = re => r => say(re.test(last(r)) ? 'Done.' : 'BAD ' + last(r));

  // while the newer rules only note: everything is as it was, and a note is kept
  ok((await d()).rules === 'watch', 'the newer rules start by only noting');
  await start('Clean the folder', [del(1), told(/finished/)]); ok(await until(asking), 'deleting asks'); await type_('just do it'); ok(await until(async () => /Done/.test(await cap())), 'just do it goes on');
  await start('Open the editor', [call('run_command', { command: 'echo editor', why: 'Open' }), told(/editor/)]); ok(await until(async () => /Done/.test(await cap())) && !await asking(), 'a later request still leans on it, as before', await cap()); ok((await d()).watched.join() === 'trust', 'and that is noted once', await d());
  await start('From now on work on your own', [say('Fine.')]); await idle(); ok((await d()).ask === 'own' && (await d()).watched.includes('lasting'), 'said for good: it works on its own, as before, and that is noted', await d());

  // once they are on
  await set('ask', 'risky'); await set('rules', 'on'); await run(() => { const s = global.companion.store(); s.d.trusted = 0; });
  await start('Tidy the folder', [del(2), call('run_command', { command: 'echo tidy', why: 'Say so' }), told(/tidy/)]); await until(asking); await type_('just do it'); ok(await until(async () => /Done/.test(await cap())) && !await asking(), 'on: just do it covers the rest of the request it was said in', await cap());
  await start('Open the editor again', [call('run_command', { command: 'echo editor', why: 'Open' }), told(/editor|said no/)]); ok(await until(asking), 'on: a later, different request asks again', await cap()); await type_('yes'); await idle();
  await start('From now on work on your own', [say('Fine.')]); await idle(); const w = await until(() => run(() => { const s = global.companion.windows().settings; return !!s && s.isVisible(); }));
  ok((await d()).ask === 'risky' && w && /Abilities/.test(await cap()), 'on: for good is not taken from words; the settings open for the user', [await d(), await cap()]);

  // by itself, a command is held by the system, and work in a project leaves a point to come back to
  await set('ask', 'own'); const proj = fs.mkdtempSync(require('node:os').homedir() + '/.krys-sf-'), sh_ = c => require('node:child_process').execSync(c, { cwd: proj, stdio: 'pipe' }).toString(); sh_('git init -q && git config user.email t@example.com && git config user.name T && echo one > a.txt && git add . && git commit -qm first');
  await start('Look around', [call('run_command', { command: 'echo held && ls', folder: proj, why: 'Look' }), told(/held[^]*a\.txt/)]); ok(await until(async () => /Done/.test(await cap())) && !await asking(), 'on: an everyday command still runs by itself, now held by the system', await cap());
  await start('Change the file', [call('run_command', { command: 'cp a.txt b.txt && echo two > a.txt', folder: proj, why: 'Change it' }), told(/finished/)]); await until(async () => await asking() || /Done/.test(await cap())); if (await asking()) await type_('yes'); await idle();
  const rc = (await run(() => global.companion.view().receipts)).find(r => /^Ran cp a\.txt/.test(r.what)); ok(rc && rc.can && fs.readFileSync(proj + '/a.txt', 'utf8') === 'two\n', 'work in a project leaves a point to come back to', rc);
  if (rc) { await run((e, id) => global.companion.receipts().undo(id), rc.id); ok(fs.readFileSync(proj + '/a.txt', 'utf8') === 'one\n' && fs.existsSync(proj + '/b.txt'), 'going back gives the kept files as they were, and keeps what is new'); } fs.rmSync(proj, { recursive: true, force: true }); await set('ask', 'risky');
  // Krys' own settings and windows
  await start('Read your settings in your folder', [call('run_command', { command: 'cat settings.json', folder: data, why: 'Look' }), told(/NOT run: that is Krys/)]); ok(await until(async () => /Done/.test(await cap())) && !await asking(), 'nor when only the folder names them', await cap());
  await start('Read your settings', [call('run_command', { command: `cat ${data}/settings.json`, why: 'Look' }), told(/NOT run: that is Krys/)]); ok(await until(async () => /Done/.test(await cap())) && !await asking(), 'its own settings are not for its commands', await cap());
  const b = await run(({ screen }) => { const s = global.companion.windows().settings.getBounds(), d = screen.getPrimaryDisplay().bounds; return { s, d }; }), mid = { x: b.s.x + b.s.width / 2, y: b.s.y + b.s.height / 2 };
  await start('Press the switch', [call('see_screen', {}), r => { const m = /(\d+) x (\d+) pixels/.exec(last(r)) || [0, b.d.width, b.d.height]; return call('click', { x: Math.round(mid.x / b.d.width * m[1]), y: Math.round(mid.y / b.d.height * m[2]), what: 'Only what matters' }); }, told(/own window/)]);
  ok(await until(async () => /Done/.test(await cap()), 20000) && !await asking(), 'a click on its own settings window is refused', await cap());
  await run(() => global.companion.openSettings()); await sleep(900); const focused = await run(() => global.companion.windows().settings.isFocused());
  await start('Press it somewhere else', [call('see_screen', {}), call('click', { x: 4, y: 4, what: 'the corner' }), told(/Screenshot|changed/)]); ok(await until(async () => /Done/.test(await cap()), 20000), `a click anywhere else still goes through, also while the settings are open${focused ? ' and have the keyboard' : ''}`, await cap());
  await start('Type into it', [call('see_screen', {}), call('type_text', { text: 'own', field: 'the box' }), told(focused ? /own window/ : /./)]); ok(await until(async () => /Done/.test(await cap()), 20000), 'typing while its settings have the keyboard is refused', await cap());
  await run(() => global.companion.windows().settings.close()); await sleep(400);
  // every action passed the broker and left a line in the record
  const rec = await run(() => global.companion.broker().list(200)), cmd = rec.find(r => r.tool === 'run_command' && r.end === 'done'), no = rec.find(r => r.tool === 'run_command' && r.end === 'stopped'), hands = rec.find(r => r.tool === 'click' && r.end === 'stopped');
  ok(cmd && cmd.kind === 'command' && cmd.origin === 'user' && /^t\d+$/.test(cmd.task) && no && hands && hands.kind === 'hands' && hands.seen === true && new Set(rec.map(r => r.task)).size > 5, 'each action is in the record: its kind, on whose word, in which request, and how it ended', [rec.length, cmd, hands]);
  console.log(bad ? bad + ' FAILED' : 'ALL PASS'); await app.close(); ai.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack.slice(0, 1500)); process.exit(1); });

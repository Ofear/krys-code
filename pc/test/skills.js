// Skills in the real app: only the AI is a stand-in. The box a script runs in, and a skill written, agreed to and used.
const { _electron } = require('playwright-core'), http = require('node:http'), fs = require('node:fs');
const sleep = ms => new Promise(r => setTimeout(r, ms)), ev = (...o) => o.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join(''), call = (n, a) => ev({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c' + Math.random(), name: n, arguments: JSON.stringify(a) } }, { type: 'response.completed' }), say = t => ev({ type: 'response.output_text.delta', delta: t }, { type: 'response.completed' });
let bad = 0; const ok = (b, n, x) => { console.log((b ? 'PASS ' : 'FAIL ') + n + (b || x === undefined ? '' : ' :: ' + JSON.stringify(x)?.slice(0, 500))); if (!b) bad++; }, until = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) { let v; try { v = await f(); } catch { /* a window was just replaced */ } if (v) return v; } return false; };
(async () => {
  let script = []; const last = r => JSON.stringify(r.input.at(-1)), knocks = [];
  const ai = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const f = script.shift(); r.end(typeof f === 'function' ? f(JSON.parse(b)) : f || say('(nothing scripted)')); }).listen(0, '127.0.0.1');
  const outside = http.createServer((q, r) => { knocks.push(q.url); r.setHeader('Access-Control-Allow-Origin', '*'); r.end('SECRET'); }).listen(0, '127.0.0.1'); await sleep(100); const out = 'http://127.0.0.1:' + outside.address().port;
  const data = fs.mkdtempSync('/tmp/sk-');
  fs.writeFileSync(data + '/settings.json', JSON.stringify({ provider: 'openai', model_openai: 'gpt-6.1-terra', keys: { openai: Buffer.from('k').toString('base64') }, gender: 2, learn: false, speak: false, size: 150, x: 1080, y: 60, ask: 'risky', cli: 'ask' })); await sleep(200);
  const app = await _electron.launch({ args: ['.', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_API: 'http://127.0.0.1:' + ai.address().port } });
  app.process().stderr.on('data', d => /Error|rror:/.test(d) && !/gpu|dbus|vaapi|GL|gl_/i.test(d) && console.log('  err', String(d).slice(0, 300))); await sleep(3500);
  const run = (f, a) => app.evaluate(f, a), st = () => run(() => global.companion.state()), cap = () => app.windows().find(w => w.url().includes('caption')).evaluate(() => document.getElementById('text').textContent);
  const start = async (q, s) => { script = s; await run((e, q) => { global.companion.ask(q); }, q); }, asking = () => run(() => global.companion.asking()), type_ = q => run((e, q) => { global.companion.ask(q); }, q);
  /** Runs a script in the box. What it asks of Krys' tools is answered with the name of the tool. */
  const box = (code, input = '') => run(async (e, [code, input]) => { try { return await global.companion.skillbox().run(code, input, async (n, a) => `tool ${n} ${JSON.stringify(a)}`); } catch (x) { return 'STOPPED: ' + x.message; } }, [code, input]);
  const windows = () => run(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), before = await windows();

  // the box
  ok(await box('return input.toUpperCase() + 1;', 'abc') === 'ABC1', 'a script gets what it was handed and gives back its result');
  ok(await box('return { sum: [1, 2, 3].reduce((a, b) => a + b, 0) };') === '{"sum":6}', 'a result that is not text comes back as JSON');
  ok(await box('return await krys.tool("recall", { queries: ["x"] });') === 'tool recall {"queries":["x"]}', 'the one door: a tool of Krys, asked for by name');
  ok(await box('return [typeof require, typeof process, typeof module, typeof krysHost.call].join();') === 'undefined,undefined,undefined,function', 'nothing of the computer is in the box');
  const reach = await box(`const tries = {};
    try { tries.fetch = await (await fetch(${JSON.stringify(out)} + '/fetch')).text(); } catch (e) { tries.fetch = 'no'; }
    tries.xhr = await new Promise(r => { try { const x = new XMLHttpRequest(); x.open('GET', ${JSON.stringify(out)} + '/xhr'); x.onload = () => r(x.responseText); x.onerror = () => r('no'); x.send(); } catch { r('no'); } });
    tries.img = await new Promise(r => { const i = new Image(); i.onload = () => r('yes'); i.onerror = () => r('no'); i.src = ${JSON.stringify(out)} + '/img'; setTimeout(() => r('no'), 1500); });
    tries.ws = await new Promise(r => { try { const w = new WebSocket(${JSON.stringify(out.replace('http', 'ws'))} + '/ws'); w.onopen = () => r('yes'); w.onerror = () => r('no'); setTimeout(() => r('no'), 1500); } catch { r('no'); } });
    try { navigator.sendBeacon(${JSON.stringify(out)} + '/beacon', 'x'); } catch {}
    try { const f = document.createElement('iframe'); f.src = ${JSON.stringify(out)} + '/frame'; document.documentElement.append(f); } catch {}
    try { window.open(${JSON.stringify(out)} + '/open'); } catch {}
    await new Promise(r => setTimeout(r, 800)); return tries;`);
  ok(reach === '{"fetch":"no","xhr":"no","img":"no","ws":"no"}' && knocks.length === 0, 'no way out of the box: fetch, XHR, picture, socket, beacon, frame and new window all reach nothing', [reach, knocks]);
  const gone = await box(`location.href = ${JSON.stringify(out)} + '/leave'; await new Promise(r => setTimeout(r, 800)); return 'still here';`); ok(knocks.length === 0, 'and it can not walk out by going to another page', [gone, knocks]);
  await run(() => { global.companion.skillbox().patience = 1500; }); const t = Date.now(), stuck = await box('while (true) {}');
  ok(/^STOPPED: it worked for more than/.test(stuck) && Date.now() - t < 8000, 'a script that never ends is stopped', stuck); ok(await box('return "next";') === 'next', 'and the next one runs as if nothing happened');
  ok(/^STOPPED: /.test(await box('return nothing.here;')), 'a mistake in a script is reported, not thrown at the app'); ok(/^STOPPED: /.test(await box('this is not javascript')), 'and so is a script that is not a script');
  const slow = await box('const a = await krys.tool("recall", {}); await new Promise(r => setTimeout(r, 300)); return a.slice(0, 11);'); ok(slow === 'tool recall', 'time waiting for a tool is not counted against it', slow);
  await run(() => { global.companion.skillbox().patience = 20000; }); ok(await windows() === before, 'every box is gone after its run', [before, await windows()]);

  // written, agreed to, used
  const skill = { name: 'Shout', when: 'When the user wants something in capital letters', steps: '1. Hand the text to the script\n2. Say what it gave back', script: 'return input.toUpperCase();' };
  const skills = () => run(() => global.companion.view().life.skill);
  await start('Learn how to shout', [call('write_skill', skill), r => say(/said no/.test(last(r)) ? 'Not kept.' : 'BAD ' + last(r))]); ok(await until(asking), 'writing a skill asks the user'); ok(/Shout/.test(await cap()) && /toUpperCase/.test(await cap()), 'and shows all of it, the script too', await cap());
  await type_('no'); ok(await until(async () => /Not kept/.test(await cap())) && (await skills()).length === 0, 'a no keeps nothing', await cap());
  await start('Learn how to shout', [call('write_skill', skill), r => say(/Kept as a skill/.test(last(r)) ? 'Learned.' : 'BAD ' + last(r))]); await until(asking); await type_('yes'); ok(await until(async () => /Learned/.test(await cap())) && (await skills())[0]?.name === 'Shout', 'a yes keeps it', [await cap(), await skills()]);
  let sawList = false; await start('Shout hello', [r => { sawList = /Skills you wrote for yourself[^"]*Shout: When the user wants/.test(JSON.stringify(r)); return call('use_skill', { name: 'shout', input: 'hello there' }); }, r => say(/gave back:\\nHELLO THERE/.test(last(r)) ? 'HELLO THERE.' : 'BAD ' + last(r))]);
  ok(await until(async () => /HELLO THERE\./.test(await cap())) && !await asking(), 'next time it uses the skill, and its script runs without a question', await cap()); ok(sawList, 'the AI is told which skills it has');
  await run(() => global.companion.openSettings()); const page = await until(() => app.windows().find(w => w.url().includes('index.html'))); await sleep(900); await page.evaluate(() => goto('better')); await sleep(500);
  ok(await until(() => page.evaluate(() => /Skills it taught itself/.test(document.body.innerText) && /Shout/.test(document.body.innerText)), 4000), 'the skill is on the Getting better page');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Forget: Shout').click()); ok(await until(async () => (await skills()).length === 0, 4000), 'and the user can forget it there');
  console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await app.close().catch(() => {}); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });

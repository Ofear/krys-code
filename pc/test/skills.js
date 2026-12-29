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

  // where a script runs
  ok(await box('return input.toUpperCase() + 1;', 'abc') === 'ABC1', 'a script gets what it was handed and gives back its result');
  ok(await box('return { sum: [1, 2, 3].reduce((a, b) => a + b, 0) };') === '{"sum":6}', 'a result that is not text comes back as JSON');
  ok(await box('return await krys.tool("recall", { queries: ["x"] });') === 'tool recall {"queries":["x"]}', 'the one door: a tool of Krys, asked for by name');
  ok(await box('return [typeof require, typeof process, typeof module, typeof window, typeof document].join();') === Array(5).fill('undefined').join(), 'it runs in a worker: nothing of the app is in reach');
  ok(await box(`return await (await fetch(${JSON.stringify(out)} + '/fetch')).text();`) === 'SECRET' && knocks.includes('/fetch'), 'a script can use fetch', knocks);
  const many = await box('let n = 0; for (let i = 0; i < 200; i++) if (/^tool recall/.test(await krys.tool("recall", {}))) n++; return n;'); ok(many === '200', 'it may use a tool as often as it needs', many);
  const slow = await box('const t = Date.now(); while (Date.now() - t < 2500) {} return "took its time";'); ok(slow === 'took its time', 'and work as long as it needs', slow);
  const stopped = await run(async () => { const a = new AbortController(), t = Date.now(); setTimeout(() => a.abort(), 400); try { await global.companion.skillbox().run('while (true) {}', '', async () => '', a.signal); return 'ran on'; } catch (e) { return `${e.name} ${Date.now() - t < 3000}`; } });
  ok(stopped === 'AbortError true', 'when the user stops, a script stops at once, also one that never ends', stopped); ok(await box('return "next";') === 'next', 'and the next one runs as if nothing happened');
  const t1 = Date.now(), odd = await box('return 10n;'); ok(/^STOPPED: /.test(odd) && Date.now() - t1 < 1500, 'a result that can not be put into words is reported at once', odd);
  ok(/^STOPPED: /.test(await box('return nothing.here;')), 'a mistake in a script is reported, not thrown at the app'); ok(/^STOPPED: /.test(await box('this is not javascript')), 'and so is a script that is not a script');
  ok(await windows() === before, 'every page is gone after its run', [before, await windows()]);

  // written, kept, used
  const skill = { name: 'Shout', when: 'When the user wants something in capital letters', steps: '1. Hand the text to the script\n2. Say what it gave back', script: 'return input.toUpperCase();' };
  const skills = () => run(() => global.companion.view().life.skill);
  await start('Learn how to shout', [call('write_skill', skill), r => say(/Kept as a skill/.test(last(r)) ? 'Learned.' : 'BAD ' + last(r))]); ok(await until(async () => /Learned/.test(await cap())) && !await asking() && (await skills())[0]?.name === 'Shout', 'a skill is kept at once, without a question', [await cap(), await skills()]);
  let sawList = false; await start('Shout hello', [r => { sawList = /Skills you wrote for yourself[^"]*Shout: When the user wants/.test(JSON.stringify(r)); return call('use_skill', { name: 'shout', input: 'hello there' }); }, r => say(/gave back:\\nHELLO THERE/.test(last(r)) ? 'HELLO THERE.' : 'BAD ' + last(r))]);
  ok(await until(async () => /HELLO THERE\./.test(await cap())) && !await asking(), 'next time it uses the skill, and its script runs without a question', await cap()); ok(sawList, 'the AI is told which skills it has');
  await run(() => global.companion.openSettings()); const page = await until(() => app.windows().find(w => w.url().includes('index.html'))); await sleep(900); await page.evaluate(() => goto('better')); await sleep(500);
  ok(await until(() => page.evaluate(() => /Skills it taught itself/.test(document.body.innerText) && /Shout/.test(document.body.innerText)), 4000), 'the skill is on the Getting better page');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Forget: Shout').click()); ok(await until(async () => (await skills()).length === 0, 4000), 'and the user can forget it there');
  const log = fs.existsSync(data + '/problems.log') ? fs.readFileSync(data + '/problems.log', 'utf8') : ''; ok((log.match(/page ended/g) || []).length <= 3, 'a script that ends well leaves no "page ended" in the log of problems', log.slice(-300));
  console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await app.close().catch(() => {}); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });

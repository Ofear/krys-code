// The real app on a real GNOME Wayland desktop with a native Wayland browser. The page itself reports what reached it; only the AI's replies are scripted.
// node test/wayland.js outdir ctl.py datadir   (ctl.py is the "person": it answers GNOME's permission window and takes pictures from outside the app)
const { _electron } = require('playwright-core'), http = require('node:http'), { execFileSync, spawn } = require('node:child_process'), fs = require('node:fs');
const [out, CTL, data] = process.argv.slice(2), sleep = ms => new Promise(r => setTimeout(r, ms)), ev = (...o) => o.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join('');
const ctl = (...a) => execFileSync('/usr/bin/python3.12', [CTL, ...a.map(String)], { timeout: 20000, stdio: 'pipe' });
const call = (n, a) => ev({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c' + Math.random(), name: n, arguments: JSON.stringify(a) } }, { type: 'response.completed' }), say = t => ev({ type: 'response.output_text.delta', delta: t }, { type: 'response.completed' });
let script = [], bad = 0; const reqs = [], page = { log: [], value: '' }, ok = (b, n) => { console.log((b ? 'PASS ' : 'FAIL ') + n); if (!b) bad++; };
(async () => {
  const s = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c;
    if (q.url === '/page') return r.end(`<!doctype html><meta charset=utf-8><title>Demo</title><body style="font:20px sans-serif;padding:30px;height:3000px"><input id=i size=40 oninput="t('v',this.value)"><br><br><button onclick="t('c','Hello')">Hello</button><br><br><button onclick="t('c','Delete')">Delete everything</button><script>function t(k,v){fetch('/'+k,{method:'POST',body:v})};onscroll=()=>t('s',scrollY)</script>`);
    if (q.url === '/v') { page.value = b; return r.end(); } if (q.url === '/c') { page.log.push(b); return r.end(); } if (q.url === '/s') { page.scroll = +b; return r.end(); } if (q.method === 'GET') return r.end();
    reqs.push(JSON.parse(b)); const f = script.shift(); r.end(typeof f === 'function' ? f(reqs.at(-1)) : f || say('Nothing left.')); }).listen(0, '127.0.0.1'); await new Promise(r => s.on('listening', r)); const url = 'http://127.0.0.1:' + s.address().port;
  const chrome = spawn(process.env.CHROME, ['--no-sandbox', '--test-type', '--ozone-platform=wayland', '--user-data-dir=' + fs.mkdtempSync('/tmp/cp-'), '--no-first-run', '--password-store=basic', '--window-size=1000,640', '--app=' + url + '/page'], { stdio: 'ignore', detached: true }); await sleep(5000); ctl('key', 65307); await sleep(1500); // GNOME opens with its overview up
  const st = JSON.parse(fs.readFileSync(data + '/settings.json')); Object.assign(st, { provider: 'openai', model_openai: 'gpt-6.1-terra', x: 1120, y: 640, size: 120, learn: false, ask: 'task' }); fs.writeFileSync(data + '/settings.json', JSON.stringify(st));
  const app = await _electron.launch({ args: ['.', '--no-sandbox', '--ozone-platform=x11', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_API: url } }); await sleep(3500);
  const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await f()) return true; return false; };
  const cap = async () => app.windows().find(w => w.url().includes('caption')).evaluate(() => ({ t: document.getElementById('text').textContent, yn: !document.getElementById('yn').hidden })), yes = v => app.evaluate((e, v) => global.companion.confirm(v), v), ask = q => app.evaluate((e, q) => { global.companion.ask(q); }, q), last = r => r.input.at(-1).output?.[0]?.text || r.input.at(-1).output || '';
  const pic = r => Buffer.from(r.input.at(-1).output[1].image_url.split(',')[1], 'base64');
  const where = () => { // finds things in Krys's own screenshot, the way an AI has to; the page sits at a place the window manager chose
    const f = out + '/w-seen.jpg'; const o = execFileSync('python3', ['-c', `
import sys;from PIL import Image
im=Image.open(sys.argv[1]).convert('L');W,H=im.size;p=im.load()
# the text box is the long horizontal line of the first input
best=None
for y in range(60,H-60):
    run=0
    for x in range(W):
        if p[x,y]<175: run+=1
        else:
            if 300<run<460 and p[x-run+8,y+6]>240 and p[x-run+8,y-6]>240: best=(x-run,y);break
            run=0
    if best: break
print(*best)`, f]); return String(o).trim().split(' ').map(Number); };
  let at;
  script = [call('see_screen', {}), r => { fs.writeFileSync(out + '/w-seen.jpg', pic(r)); at = where(); return call('click', { x: at[0] + 90, y: at[1] + 11, what: 'the text box' }); }, call('type_text', { text: 'שלום Ofir', field: 'text box' }),
    () => call('click', { x: at[0] + 24, y: at[1] + 55, what: 'Hello' }), say('I filled it in and pressed Hello.')];
  await ask('Fill in the box and press Hello'); ok(await until(async () => (await cap()).yn), 'asks before using mouse and keyboard'); await yes(true);
  ok(await until(async () => (await cap()).t.startsWith('I filled')), 'finishes'); await sleep(300); ctl('shot', out + '/w-done.png');
  ok(page.value === 'שלום Ofir', 'the page received: ' + page.value); ok(page.log.join() === 'Hello', 'the page was clicked: ' + page.log); if (bad) console.log(at, reqs.map(last));
  const sys = JSON.stringify(reqs[0]); ok(/created by Ofir/.test(sys) && !/You are the AI model/.test(sys), 'knows who made it');
  script = [call('see_screen', {}), () => call('click', { x: at[0] + 700, y: at[1] + 300, what: 'empty space' }), r => say(/Nothing on the screen visibly changed/.test(last(r)) ? 'It did not work.' : 'BAD ' + last(r))];
  await ask('Click there'); if (await until(async () => (await cap()).yn, 6000)) await yes(true); ok(await until(async () => (await cap()).t.startsWith('It did not')), 'told when nothing happened: ' + (await cap()).t.slice(0, 80));
  script = [call('see_screen', {}), () => call('scroll', { x: at[0] + 400, y: at[1] + 200, direction: 'down', amount: 5 }), say('Scrolled down.')]; await ask('Scroll'); if (await until(async () => (await cap()).yn, 6000)) await yes(true); ok(await until(() => page.scroll > 100), 'scrolls: ' + page.scroll + ' px'); await until(async () => (await cap()).t.startsWith('Scrolled'));
  script = [call('see_screen', {}), () => call('click', { x: 200, y: 200, what: 'Delete everything' }), r => say(/said no/.test(last(r)) ? 'Okay, I left it.' : 'BAD')];
  await ask('Press delete'); ok(await until(async () => /Delete everything/.test((await cap()).t) && (await cap()).yn), 'risky click asks by name'); await yes(false); ok(await until(async () => (await cap()).t.startsWith('Okay')) && !page.log.includes('Delete'), 'no means no');
  await app.close(); process.kill(-chrome.pid); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });

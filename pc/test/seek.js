// Finding what is out of view, in a real browser with a real wheel. The page tells this test where it really is.
//   on its own (X11):  node test/seek.js outdir      from the installed-app check:  require('.../seek').check({ use, ok, open })
const http = require('node:http'), fs = require('node:fs'), { spawn } = require('node:child_process'), sleep = ms => new Promise(r => setTimeout(r, ms));
const HTML = `<!doctype html><meta charset=utf8><title>Shop</title><body style="margin:0;font:24px sans-serif;background:#fff"><div id=r style="height:40vh;overflow-x:auto;overflow-y:hidden;white-space:nowrap;background:#def">${Array.from({ length: 40 }, (_, i) => `<div style="display:inline-block;width:260px;height:70%;margin:10px;background:hsl(${i * 37} 70% 80%)">Card ${i + 1}</div>`).join('')}</div>${Array.from({ length: 120 }, (_, i) => `<p style="background:hsl(${i * 23} 60% 90%)">Line ${i + 1}</p>`).join('')}<h1>Blue lamp</h1>
<script>const t=()=>fetch('/at',{method:'POST',body:JSON.stringify({y:scrollY,x:r.scrollLeft,end:scrollY+innerHeight>=document.body.scrollHeight-3,far:r.scrollLeft+r.clientWidth>=r.scrollWidth-3})});onscroll=t;r.onscroll=t;t()</script>`;
function browser() {
  if (process.env.CHROME) return process.env.CHROME; const w = p => fs.existsSync(p) && p;
  if (process.platform === 'win32') return w('C:/Program Files/Google/Chrome/Application/chrome.exe') || w('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe');
  return process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome';
}
/** use(tool, args) runs one tool in Krys and returns what the AI is told. */
async function check({ use, ok, say = console.log, flags = [] }) {
  let at = {}; const s = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; if (q.url === '/at') { at = JSON.parse(b); return r.end(); } r.setHeader('content-type', 'text/html'); r.end(HTML); }).listen(0, '127.0.0.1'); await new Promise(r => s.on('listening', r));
  const b = spawn(browser(), ['--no-sandbox', '--test-type', '--password-store=basic', '--use-mock-keychain', '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + fs.mkdtempSync(require('node:os').tmpdir() + '/seek-'), '--start-fullscreen', ...flags, `--app=http://127.0.0.1:${s.address().port}/`], { stdio: 'ignore', detached: process.platform !== 'win32' });
  try {
    for (let i = 0; i < 40 && at.y === undefined; i++) await sleep(500); await sleep(4000); if (process.env.CTL) { require('node:child_process').execFileSync('/usr/bin/python3.12', [process.env.CTL, 'key', '65307']); await sleep(1500); }
    const seen = await use('see_screen', {}); say('  ' + seen.slice(0, 160)) ; const [, w, h] = seen.match(/(\d+) x (\d+)/)?.map(Number) || [0, 0, 0]; if (!w) { say('  ' + seen.slice(0, 300)); return ok(false, 'looking further: the screen could not be seen'); }
    const row = { x: Math.round(w * .3), y: Math.round(h * .22) }, page = { x: Math.round(w * .4), y: Math.round(h * .75) }, go = async (p, direction, amount) => { const t = await use('scroll', { ...p, direction, amount }); await sleep(500); return t; };
    let t = await go(row, 'right', 5); ok(at.x > 100, `looks to the right in a row: ${Math.round(at.x)} px ${at.x > 100 ? '' : t.slice(0, 300)}`); const x = at.x;
    let n = 0; for (; n < 20 && !/did not move/.test(t); n++) t = await go(row, 'right', 30); ok(/did not move/.test(t) && at.far, 'is told when the row ends'); await go(row, 'left', 5); ok(!at.far, 'and looks back to the left');
    t = await go(page, 'down', 5); ok(at.y > 100 && !/did not move/.test(t), `looks further down: ${Math.round(at.y)} px`); for (n = 0; n < 20 && !/did not move/.test(t); n++) t = await go(page, 'down', 30); ok(/did not move/.test(t) && at.end, 'reaches the bottom, and is told that it is the end' + (at.end && /did not move/.test(t) ? '' : `: ${n} times, ${JSON.stringify(at)}, ${t.slice(0, 200)}`)); await go(page, 'up', 5); ok(!at.end, 'and looks back up'); void x;
  } finally { try { if (process.platform === 'win32') require('node:child_process').execFileSync('powershell.exe', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*seek-*' -and $_.Name -match 'chrome|msedge' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { timeout: 60000 }); else process.kill(-b.pid); } catch { /* gone */ } s.close(); }
}
module.exports = { check };

if (require.main === module) (async () => {
  const { _electron } = require('playwright-core'), ev = (...o) => o.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join(''), call = (n, a) => ev({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c' + Math.random(), name: n, arguments: JSON.stringify(a) } }, { type: 'response.completed' }), talk = t => ev({ type: 'response.output_text.delta', delta: t }, { type: 'response.completed' });
  let script = [], first; const ai = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; b = JSON.parse(b); first ||= b; const f = script.shift(); r.end(typeof f === 'function' ? f(b) : f || talk('Done.')); }).listen(0, '127.0.0.1'); await new Promise(r => ai.on('listening', r));
  const data = process.env.DATA || fs.mkdtempSync('/tmp/cs-'); fs.writeFileSync(data + '/settings.json', JSON.stringify({ ...(process.env.DATA ? JSON.parse(fs.readFileSync(data + '/settings.json')) : {}), provider: 'openai', model_openai: 'x', keys: { openai: Buffer.from('k').toString('base64') }, talk: 'turns', learn: false, guess: false, speak: false, x: 1060, y: 40, size: 100 }));
  const app = await _electron.launch({ args: ['.', '--no-sandbox', ...(process.env.CTL ? ['--ozone-platform=x11'] : []), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_API: 'http://127.0.0.1:' + ai.address().port } }); await sleep(4000); if (process.env.CTL) { require('node:child_process').execFileSync('/usr/bin/python3.12', [process.env.CTL, 'key', '65307']); await sleep(1500); }
  let bad = 0; const ok = (b, n) => { console.log((b ? 'PASS ' : 'FAIL ') + n); if (!b) bad++; };
  const use = async (n, a) => { let out; script = [...(n === 'see_screen' ? [] : [call('see_screen', {})]), call(n, a), b => { const o = b.input.at(-1).output; out = typeof o === 'string' ? o : o?.map(x => x.text || '').join(' ') || ''; return talk('Done.'); }]; await app.evaluate((e, q) => { global.companion.ask(q); }, 'Find the blue lamp'); for (let i = 0; i < 200 && out === undefined; i++) await sleep(100); await sleep(400); return out || ''; };
  await check({ use, ok, flags: process.env.CTL ? ['--ozone-platform=wayland'] : [] });
  ok(/never conclude that it does not exist/.test(JSON.stringify(first)), 'and it is told to look before it says that something is not there');
  await app.close(); ai.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });

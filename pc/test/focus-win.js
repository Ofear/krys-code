// Typing to Krys on a real Windows desktop with real key presses, while another app has the keyboard.
// node test/focus-win.js outdir
const { _electron } = require('playwright-core'), { execFileSync, spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const out = process.argv[2] || os.tmpdir(), sleep = ms => new Promise(r => setTimeout(r, ms));
const ctl = (...a) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'win-ctl.ps1'), ...a.map(String)], { timeout: 40000, encoding: 'utf8' });
const front = () => (ctl('front').match(/FRONT (.*)/) || [])[1]?.trim() || '';
let bad = 0; const lines = [], ok = (b, n, x) => { const l = (b ? 'PASS ' : 'FAIL ') + n + (x === undefined ? '' : ' :: ' + JSON.stringify(x)); console.log(l); lines.push(l); fs.writeFileSync(path.join(out, 'focus-win.txt'), lines.join('\n')); if (!b) bad++; };
(async () => {
  const typed = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'co-')), 'typed.txt'); fs.writeFileSync(typed, '');
  const page = () => fs.readFileSync(typed, 'utf8'), otherApp = spawn(require('electron'), [path.join(__dirname, 'other-app.js'), typed], { stdio: 'ignore' }); await sleep(6000);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-')); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ provider: 'openai', model_openai: 'x', keys: { openai: Buffer.from('k').toString('base64') }, talk: 'turns', learn: false, speak: false, x: 760, y: 40, size: 120 }));
  const app = await _electron.launch({ args: ['.', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_API: 'http://127.0.0.1:9' } }); await sleep(6000);
  const cap = () => app.windows().find(w => w.url().includes('caption')), val = () => cap().evaluate(() => document.getElementById('in').value);
  const box = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('caption')).getBounds()), close = async () => { await app.evaluate(() => global.companion.hide()); await sleep(700); };
  const other = async () => { ctl('click', 300, 250, 'keys', 'o'); await sleep(400); }, spot = async pick => { const p = await cap().evaluate(pick), b = await box(); return [b.x + p[0], b.y + p[1]]; };
  await other(); ok(page() === 'o', 'the other app has the keyboard', [page(), front()]);
  await app.evaluate(() => global.companion.type()); await sleep(1500); ctl('keys', 'one'); await sleep(500); ok(await val() === 'one', 'the box takes the keyboard when it opens', [await val(), page(), front()]);
  await other(); const b = await box(); ctl('click', b.x + 120, b.y + 35, 'keys', 'two'); await sleep(500); ok(/two$/.test(await val()), 'a click in the box brings the keyboard back', [await val(), page(), front()]);
  await other(); await close(); await app.evaluate(() => { global.companion.show('Hello there.', { force: true }); }); await sleep(900); ctl('keys', 'x'); await sleep(400); ok(page().endsWith('x'), 'an answer appearing never takes the keyboard', [page(), front()]);
  const k = await spot(() => { const r = [...document.querySelectorAll('button')].find(e => /type|keyboard/i.test(e.title + e.id + (e.ariaLabel || ''))).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  ctl('click', ...k); await sleep(1000); ctl('keys', 'three'); await sleep(500); ok(await val() === 'three', 'the keyboard button works', [await val(), page(), front()]);
  await close(); ctl('keys', 'back'); await sleep(500); ok(page().endsWith('back'), 'closing gives the keyboard back', [page(), front()]);
  await app.evaluate(() => { global.asked = global.companion.ask_('May I click Save?').then(v => { global.said = v; }); }); await sleep(1000);
  const y = await spot(() => { const r = document.getElementById('yes').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  ctl('click', ...y, 'sleep', .5, 'keys', 'after'); await sleep(500); ok(await app.evaluate(() => global.said) === true && page().endsWith('after'), 'after pressing Yes, what is typed goes to the app in front, not to Krys', [page(), front()]); await close();
  await other(); await app.evaluate(() => global.companion.type()); await sleep(1500); ctl('keys', 'hey{ENTER}', 'sleep', 1.5, 'keys', 'sent'); await sleep(600); ok(page().endsWith('sent'), 'after a question is sent, what is typed goes to the app in front, not to Krys', [page(), front(), await val()]);
  await app.close(); otherApp.kill(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });

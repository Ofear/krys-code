// Typing to Krys on a real Windows or Mac desktop with real key presses, while another app has the keyboard.
// node test/focus-desk.js outdir
const { _electron } = require('playwright-core'), { execFileSync, spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const out = process.argv[2] || os.tmpdir(), sleep = ms => new Promise(r => setTimeout(r, ms)), win = process.platform === 'win32';
let bad = 0; const lines = [], note = l => { console.log(l); lines.push(l); fs.writeFileSync(path.join(out, 'focus-desk.txt'), lines.join('\n')); }, ok = (b, n, x) => { note((b ? 'PASS ' : 'FAIL ') + n + (x === undefined ? '' : ' :: ' + JSON.stringify(x))); if (!b) bad++; };

/** The person at the mouse and keyboard: click(x, y), rightClick(x, y), keys(text), press(key), front(). Points are screen points. */
function windowsPerson() {
  const ctl = (...a) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'win-ctl.ps1'), ...a.map(String)], { timeout: 40000, encoding: 'utf8' });
  return { click: async (x, y) => { ctl('click', x, y); }, rightClick: async (x, y) => { ctl('rclick', x, y); }, keys: async t => { ctl('keys', t); }, press: async k => { ctl('keys', `{${k.toUpperCase()}}`); },
    front: async () => (ctl('front').match(/FRONT (.*)/) || [])[1]?.trim() || '', stop() {} };
}
function macPerson(screen) {
  const { DeskDive } = require('../src/deskdive'), d = new DeskDive(path.join(__dirname, `../bin/mac-${process.arch}/deskdive`));
  const act = async a => { await d.see(); const no = await d.act(a); if (no) note('  the helper said: ' + no); await sleep(700); }, at = (x, y) => d.point(x * d.view.width / screen.width, y * d.view.height / screen.height);
  const click = async (x, y, button) => { await d.see(); await act({ click: { target: at(x, y), button, count: 1 } }); };
  return { click: (x, y) => click(x, y, 'left'), rightClick: (x, y) => click(x, y, 'right'), keys: t => act({ text: t }), press: k => act({ key: { chord: [k] } }),
    front: async () => { const w = (await d.see()).active_window || {}; return [w.app, w.title].filter(Boolean).join(' | '); }, stop: () => d.stop() };
}

(async () => {
  const typed = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'co-')), 'typed.txt'); fs.writeFileSync(typed, '');
  const page = () => fs.readFileSync(typed, 'utf8'), otherApp = spawn(require('electron'), [path.join(__dirname, 'other-app.js'), typed], { stdio: 'ignore' }); await sleep(6000);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-')); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ provider: 'openai', model_openai: 'x', keys: { openai: Buffer.from('k').toString('base64') }, talk: 'turns', learn: false, speak: false, x: 760, y: 60, size: 120 }));
  const app = await _electron.launch({ args: ['.', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_API: 'http://127.0.0.1:9' } }); await sleep(6000);
  const me = win ? windowsPerson() : macPerson(await app.evaluate(({ screen }) => screen.getPrimaryDisplay().size));
  const cap = () => app.windows().find(w => w.url().includes('caption')), val = () => cap().evaluate(() => document.getElementById('in').value);
  const bounds = name => app.evaluate(({ BrowserWindow }, name) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes(name)).getBounds(), name), box = () => bounds('caption');
  const close = async () => { await app.evaluate(() => global.companion.hide()); await sleep(700); }, other = async () => { await me.click(300, 250); await me.keys('o'); await sleep(400); };
  const spot = async pick => { const p = await cap().evaluate(pick), b = await box(); return [b.x + p[0], b.y + p[1]]; };
  await other(); ok(page() === 'o', 'the other app has the keyboard', [page(), await me.front()]);
  const c = await bounds('crystal'); await me.rightClick(c.x + c.width / 2, c.y + c.height / 2); await sleep(600); await me.press('down'); await me.press('down'); await me.press('enter'); await sleep(1500); await me.keys('one'); await sleep(500);
  ok(await val() === 'one', '“Type a question” in the crystal’s menu gives the box the keyboard', [await val(), page(), await me.front()]); await close();
  await other(); await app.evaluate(() => global.companion.type()); await sleep(1500); const b = await box(); await me.click(b.x + 120, b.y + 35); await me.keys('two'); await sleep(500); ok(/two$/.test(await val()), 'a click in the box brings the keyboard to it', [await val(), page(), await me.front()]);
  await other(); await close(); await app.evaluate(() => { global.companion.show('Hello there.', { force: true }); }); await sleep(900); await me.keys('x'); await sleep(400); ok(page().endsWith('x'), 'an answer appearing never takes the keyboard', [page(), await me.front()]);
  const keyboard = () => spot(() => { const r = [...document.querySelectorAll('button')].find(e => /type|keyboard/i.test(e.title + e.id + (e.ariaLabel || ''))).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await me.click(...await keyboard()); await sleep(1000); await me.keys('three'); await sleep(500); ok(await val() === 'three', 'the keyboard button works', [await val(), page(), await me.front()]);
  await close(); await me.keys('back'); await sleep(500); ok(page().endsWith('back'), 'closing gives the keyboard back', [page(), await me.front()]);
  await app.evaluate(() => { global.asked = global.companion.ask_('May I click Save?').then(v => { global.said = v; }); }); await sleep(1000);
  const y = await spot(() => { const r = document.getElementById('yes').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await me.click(...y); await sleep(500); await me.keys('after'); await sleep(500); ok(await app.evaluate(() => global.said) === true && page().endsWith('after'), 'after pressing Yes, what is typed goes to the app in front, not to Krys', [page(), await me.front()]); await close();
  await other(); await app.evaluate(() => { global.companion.show('Hello again.', { force: true }); }); await sleep(900); await me.click(...await keyboard()); await sleep(1200); await me.keys('hey'); await me.press('enter'); await sleep(1500); await me.keys('sent'); await sleep(600); ok(page().endsWith('sent'), 'after a question is sent, what is typed goes to the app in front, not to Krys', [page(), await me.front(), await val()]);
  me.stop(); await app.close(); otherApp.kill(); note(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { note('CRASH ' + e.stack); process.exit(1); });

// Typing to Krys on a real Windows or Mac desktop with real key presses, while another app has the keyboard.
// node test/focus-desk.js outdir
const { _electron } = require('playwright-core'), { execFileSync, spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const out = process.argv[2] || os.tmpdir(), sleep = ms => new Promise(r => setTimeout(r, ms)), win = process.platform === 'win32';
let bad = 0; const lines = [], note = l => { console.log(l); lines.push(l); fs.writeFileSync(path.join(out, 'focus-desk.txt'), lines.join('\n')); }, ok = (b, n, x) => { note((b ? 'PASS ' : 'FAIL ') + n + (x === undefined ? '' : ' :: ' + JSON.stringify(x))); if (!b) bad++; };

/** The person at the mouse and keyboard: click(x, y), rightClick(x, y), keys(text), press(key), front(). Points are screen points. */
function windowsPerson() {
  const ctl = (...a) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'win-ctl.ps1'), ...a.map(String)], { timeout: 40000, encoding: 'utf8' });
  return { click: async (x, y) => { ctl('click', x, y); }, rightClick: async (x, y) => { ctl('rclick', x, y); }, keys: async t => { ctl('keys', t); }, press: async k => { ctl('keys', `{${k.toUpperCase()}}`); },
    front: async () => (ctl('front').match(/FRONT (.*)/) || [])[1]?.trim() || '', shot: async f => { ctl('shot', f); }, stop() { ctl('tidy'); } }; // the tests after this one open their own windows, which must not end up behind what was clicked here
}
function macPerson() {
  const osa = (...l) => execFileSync('osascript', l.flatMap(x => ['-e', x]), { timeout: 30000, encoding: 'utf8' }).trim(), CODE = { enter: 36, down: 125 };
  const tool = path.join(os.tmpdir(), 'mac-click'); execFileSync('swiftc', ['-O', path.join(__dirname, 'mac-click.swift'), '-o', tool], { timeout: 180000 }); // System Events can't click inside a web page
  const click = async (x, y) => { execFileSync(tool, [String(Math.round(x)), String(Math.round(y))], { timeout: 20000 }); await sleep(500); };
  return { click, rightClick: click, keys: async t => { osa(`tell application "System Events" to keystroke ${JSON.stringify(t)}`); await sleep(400); }, press: async k => { osa(`tell application "System Events" to key code ${CODE[k]}`); await sleep(400); },
    front: async () => osa('tell application "System Events" to get unix id of first process whose frontmost is true'), shot: async f => { execFileSync('screencapture', ['-x', f], { timeout: 20000 }); }, stop() {} };
}

(async () => {
  const typed = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'co-')), 'typed.txt'); fs.writeFileSync(typed, '');
  const page = () => fs.readFileSync(typed, 'utf8'), otherApp = spawn(require('electron'), [path.join(__dirname, 'other-app.js'), typed], { stdio: 'ignore' }); await sleep(6000);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-')); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ provider: 'openai', model_openai: 'x', keys: { openai: Buffer.from('k').toString('base64') }, talk: 'turns', learn: false, speak: false, x: 760, y: 60, size: 120 }));
  const app = await _electron.launch({ args: ['.', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data, COMPANION_TEST_API: 'http://127.0.0.1:9' } }); await sleep(6000);
  const me = win ? windowsPerson() : macPerson();
  const pids = { [app.process().pid]: 'Krys', [otherApp.pid]: 'Other app' }, inFront = me.front; me.front = async () => { const f = await inFront(), k = await app.evaluate(({ BrowserWindow }) => { const c = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('caption')); const y = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('crystal.html')); return `crystal ${y.isVisible() ? 'shown' : 'HIDDEN'}, box ${c.isVisible() ? 'shown' : 'hidden'}${c.isFocused() ? ', has the keyboard' : ''}${c.isFocusable() ? ', can take it' : ''}`; }); return `${pids[f] || f}; ${k}`; };
  const cap = () => app.windows().find(w => w.url().includes('caption')), val = () => cap().evaluate(() => document.getElementById('in').value);
  const bounds = name => app.evaluate(({ BrowserWindow }, name) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes(name)).getBounds(), name), box = () => bounds('caption');
  const close = async () => { await app.evaluate(() => global.companion.hide()); await sleep(700); }, other = async () => { await me.click(300, 250); await me.keys('o'); await sleep(400); };
  const spot = async pick => { const p = await cap().evaluate(pick), b = await box(); return [b.x + p[0], b.y + p[1]]; };
  await other(); ok(page() === 'o', 'the other app has the keyboard', [page(), await me.front()]);
  if (win) { const c = await bounds('crystal'), x = c.x + c.width / 2, y = c.y + c.height / 2; await me.rightClick(x, y); await sleep(700); await me.shot(path.join(out, 'focus-menu.png')); await me.click(x + 60, y + 55); await sleep(1500); await me.shot(path.join(out, 'focus-menu-after.png')); await me.keys('one'); await sleep(500);
    ok(await val() === 'one', '“Type a question” in the crystal’s menu gives the box the keyboard', [await val(), page(), await me.front(), await app.evaluate(() => global.companion.windows().caption.isVisible())]); await close(); }
  await other(); await app.evaluate(() => global.companion.type()); await sleep(1500); const b = await box(); await me.click(b.x + 120, b.y + 35); await me.keys('two'); await sleep(500); ok(/two$/.test(await val()), 'a click in the box brings the keyboard to it', [await val(), page(), await me.front()]);
  await other(); await close(); await app.evaluate(() => { global.companion.show('Hello there.', { force: true }); }); await sleep(900); await me.keys('x'); await sleep(400); ok(page().endsWith('x'), 'an answer appearing never takes the keyboard', [page(), await me.front()]);
  const keyboard = () => spot(() => { const r = [...document.querySelectorAll('button')].find(e => /type|keyboard/i.test(e.title + e.id + (e.ariaLabel || ''))).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await me.click(...await keyboard()); await sleep(1000); await me.keys('three'); await sleep(500); ok(await val() === 'three', 'the keyboard button works', [await val(), page(), await me.front()]);
  await close(); await me.keys('back'); await sleep(500); if (!win) await me.shot(path.join(out, 'focus-after-close.png')); ok(page().endsWith('back'), 'closing gives the keyboard back', [page(), await me.front()]);
  await app.evaluate(() => { global.asked = global.companion.ask_('May I click Save?').then(v => { global.said = v; }); }); await sleep(1000);
  const y = await spot(() => { const r = document.getElementById('yes').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await me.click(...y); await sleep(500); await me.keys('after'); await sleep(500); ok(await app.evaluate(() => global.said) === true && page().endsWith('after'), 'after pressing Yes, what is typed goes to the app in front, not to Krys', [page(), await me.front(), await app.evaluate(() => String(global.said))]); await close();
  await other(); await app.evaluate(() => { global.companion.show('Hello again.', { force: true }); }); await sleep(900); await me.click(...await keyboard()); await sleep(1200); await me.keys('hey'); await me.press('enter'); await sleep(1500); await me.keys('sent'); await sleep(600); ok(page().endsWith('sent'), 'after a question is sent, what is typed goes to the app in front, not to Krys', [page(), await me.front(), await val()]);
  if (!win) { // which way out of the front works on a Mac: facts for the fix, not checks
    const stuck = async () => { await other(); await app.evaluate(() => global.companion.type()); await sleep(1200); const b = await box(); await me.click(b.x + 120, b.y + 35); await sleep(600); await app.evaluate(() => { const { BrowserWindow } = process.mainModule.require('electron'); BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('caption')).hide(); }); await sleep(600); };
    const tryIt = async (name, f) => { try { await stuck(); const before = await me.front(), act = await app.evaluate(({ app }) => app.isActive()); await app.evaluate(f); await sleep(900); await me.keys('z'); await sleep(400); note(`  way out “${name}”: active ${act}; before: ${before}; after: ${await me.front()}; keys reach the other app: ${page().endsWith('z')}`); } catch (e) { note(`  way out “${name}” broke: ${String(e.message).slice(0, 200)}`); } };
    await tryIt('nothing', () => {});
    await tryIt('hide the app', ({ app }) => { app.hide(); });
    await tryIt('hide the app, show the crystal at once', ({ app, BrowserWindow }) => { app.hide(); BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('crystal.html')).showInactive(); });
    await tryIt('hide the app, show the crystal after a moment', ({ app, BrowserWindow }) => { app.hide(); setTimeout(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('crystal.html')).showInactive(), 400); });
    await tryIt('may not be in front, then may again', ({ app }) => { app.setActivationPolicy('prohibited'); setTimeout(() => app.setActivationPolicy('accessory'), 300); });
    await tryIt('blur the crystal', ({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('crystal.html')).blur(); });
    await me.shot(path.join(out, 'focus-ways-out.png'));
  }
  await app.close(); otherApp.kill(); await sleep(800); me.stop(); note(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { note('CRASH ' + e.stack); process.exit(1); });

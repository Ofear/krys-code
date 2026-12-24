// Which condition makes DeskDive stop answering when an Electron app starts it?
const { app, BrowserWindow } = require('electron'), { DeskDive } = require('../../pc/src/deskdive.js'), fs = require('node:fs'), path = require('node:path'), out = process.env.OUT, lines = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const say = s => { console.log(s); lines.push(s); fs.writeFileSync(out + '/winprobe.txt', lines.join('\n')); };
let last = Date.now(), worst = 0; setInterval(() => { const n = Date.now(); worst = Math.max(worst, n - last); last = n; }, 50);
const timed = async (n, f) => { const s = Date.now(); worst = 0; let r; try { r = await Promise.race([f(), sleep(12000).then(() => 'NO ANSWER')]); } catch (e) { r = 'ERR ' + e.message; } say(`  ${n}: ${typeof r === 'string' ? r : r === null ? 'ok' : 'ok'} ${Date.now() - s} ms, own stall ${worst} ms${r?.active_window ? ' active=' + r.active_window.title : ''}`); return r; };
const win = async (o = {}) => { const w = new BrowserWindow({ width: 460, height: 300, center: true, ...o }); await w.loadFile(path.join(__dirname, '../../pc/ui/practice.html')); w.show(); w.focus(); await sleep(900); return w; };
const run = async (name, make, protect) => { say('== ' + name); const ws = await make(); const d = new DeskDive(path.join(__dirname, '../../pc/bin/win/deskdive.exe')); await timed('start', () => d.start()); if (protect) { ws.forEach(w => w.setContentProtection(true)); await sleep(60); } const o = await timed('see', () => d.see()); if (o?.envelope) { await timed('click', () => d.act({ click: { target: d.point(o.width / 2, o.height / 2), button: 'left', count: 1 } })); await timed('see again', () => d.see()); } d.stop(); ws.forEach(w => w.destroy()); await sleep(500); };
app.on('window-all-closed', () => {});
app.whenReady().then(async () => { setTimeout(() => app.exit(1), 280000);
  await run('no window', async () => []); await run('a focused window', async () => [await win()]); await run('a focused topmost window', async () => [await win({ alwaysOnTop: true })]);
  await run('a focused window hidden from capture', async () => [await win()], true);
  await run('a see-through window beside it', async () => [await win({ transparent: true, frame: false, alwaysOnTop: true, focusable: false }), await win()]);
  await run('see-through, hidden from capture', async () => [await win({ transparent: true, frame: false, alwaysOnTop: true, focusable: false })], true);
  say('done'); app.exit(0); });

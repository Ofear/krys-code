// The crystal must come back when the graphics chip drops it. Looks at the window's real pixels.  node test/crystal.js   (run under a display)
const { _electron } = require('playwright-core'), fs = require('node:fs'), sleep = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const ok = (b, n) => { console.log((b ? 'PASS ' : 'FAIL ') + n); if (!b) bad++; };
(async () => {
  const data = fs.mkdtempSync('/tmp/cs-'), app = await _electron.launch({ args: ['.', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data } }); await sleep(4500);
  const seen = () => app.evaluate(async ({ BrowserWindow }) => { const i = await BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('crystal.html')).webContents.capturePage(), b = i.toBitmap(); let n = 0; for (let k = 3; k < b.length; k += 4) if (b[k] > 40) n++; return Math.round(400 * n / b.length); });
  const win = () => app.windows().find(w => w.url().includes('crystal.html')), lose = () => win().evaluate(() => { window.x_ = document.getElementById('c').getContext('webgl2').getExtension('WEBGL_lose_context'); window.x_.loseContext(); });
  const first = await seen(); ok(first > 8, `it is there: ${first}% of its window`); await lose(); await sleep(1200); const lost = await seen(); console.log(`  just after the chip dropped it: ${lost}%`);
  await win().evaluate(() => window.x_.restoreContext()); await sleep(1500); let v = await seen(); ok(v > 8, `back when the chip is: ${v}%`); await lose(); await sleep(7500); v = await seen(); ok(v > 8, `back by itself when the chip gives no sign: ${v}%`);
  await win().evaluate(() => { document.getElementById('c').dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 60 })); }); ok(await app.evaluate(() => !!global.companion.state()), 'and the app goes on');
  await app.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(1); });

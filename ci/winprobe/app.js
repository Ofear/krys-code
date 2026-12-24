// The real app from source on Windows: which part of it keeps DeskDive from answering?
const { _electron } = require('../../pc/node_modules/playwright-core'), fs = require('node:fs'), path = require('node:path'), out = process.argv[2], lines = [], sleep = ms => new Promise(r => setTimeout(r, ms)), say = s => { console.log(s); lines.push(s); fs.writeFileSync(out + '/winprobe.txt', lines.join('\n')); };
(async () => {
  const data = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'cd-')); fs.writeFileSync(data + '/settings.json', JSON.stringify({ provider: 'openai', keys: { openai: Buffer.from('k').toString('base64') }, speak: false }));
  const app = await _electron.launch({ args: ['.'], env: { ...process.env, COMPANION_TEST: '1', COMPANION_DATA: data } }); app.process().stderr.on('data', d => { const t = String(d); if (!/GPU|gpu|gl_/.test(t)) lines.push('   err ' + t.slice(0, 200)); }); await sleep(5000);
  const steps = (name, prep, opt = {}) => app.evaluate(async ({ BrowserWindow }, { prep, opt, dir }) => {
    const req = process.getBuiltinModule('node:module').createRequire(dir + '/src/main.js'), { DeskDive } = req('./deskdive'), wait = ms => new Promise(r => setTimeout(r, ms)), log = []; const W = global.companion.windows();
    await (0, eval)('(' + prep + ')')(W, wait); const d = new DeskDive(dir + '\\bin\\win\\deskdive.exe'); let last = Date.now(), stall = 0; const h = setInterval(() => { const n = Date.now(); stall = Math.max(stall, n - last); last = n; }, 50);
    const t = async (n, f) => { const s = Date.now(); stall = 0; let r; try { r = await Promise.race([f(), wait(9000).then(() => 'NO ANSWER')]); } catch (e) { r = 'ERR ' + e.message; } log.push(`${n} ${typeof r === 'string' ? r : 'ok'} ${Date.now() - s}ms stall ${stall}`); return r; };
    await t('start', () => d.start()); await t('see', () => d.see()); if (opt.click) await t('click', () => d.act({ click: { target: d.point(512, 384), button: 'left', count: 1 } })); d.stop(); clearInterval(h); await wait(400); return log.join(' | ');
  }, { prep: String(prep), opt, dir: path.resolve('.') }).then(r => say(`${name}: ${r}`), e => say(`${name}: EVAL ${e.message.slice(0, 200)}`));
  const check = async n => { const s = Date.now(), r = await app.evaluate(() => Promise.race([global.companion.check(), new Promise(r => setTimeout(() => r({ problem: 'check hung' }), 45000))])); say(`${n}: check ${Date.now() - s}ms ${JSON.stringify({ ...r, jpeg: (r.jpeg || '').length })}`); };
  await steps('as it starts', () => {}, { click: true });
  await steps('settings hidden', W => W.settings?.hide()); await steps('crystal hidden', W => W.crystal.hide()); await steps('crystal back', W => W.crystal.showInactive());
  await steps('crystal hidden from capture', async (W, w) => { W.crystal.setContentProtection(true); W.caption.setContentProtection(true); await w(60); }); await steps('and shown again', W => { W.crystal.setContentProtection(false); W.caption.setContentProtection(false); });
  await check('self-check, settings closed'); await steps('settings back', async (W, w) => { global.companion.openSettings(); await w(1500); }); await check('self-check, settings open'); await check('again');
  await app.close(); say('done');
})().catch(e => { say('CRASH ' + e.stack.slice(0, 900)); process.exit(1); });

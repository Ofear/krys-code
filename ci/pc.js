// Installs the real installer, runs the installed app, lets it prove it can see, click and type, then updates it from a local feed.
const { _electron } = require('../pc/node_modules/playwright-core'), fs = require('node:fs'), path = require('node:path'), http = require('node:http'), { execFileSync, execSync } = require('node:child_process');
const out = process.argv[2], win = process.platform === 'win32', sleep = ms => new Promise(r => setTimeout(r, ms)), lines = []; let bad = 0;
const say = s => { console.log(s); lines.push(s); fs.writeFileSync(out + '/log.txt', lines.join('\n')); }, ok = (b, n) => { say((b ? 'PASS ' : 'FAIL ') + n); if (!b) bad++; };
const until = async (f, ms = 60000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(500)) { let v; try { v = await f(); } catch { /* not yet */ } if (v) return v; } return null; };
const shot = n => { try { win ? execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.X,$b.Y,0,0,$i.Size); $i.Save('${out}\\${n}.png')`]) : execSync(`import -window root "${out}/${n}.png"`); } catch (e) { say('  no picture: ' + e.message.slice(0, 200)); } };
const kill = () => { try { win ? execSync('taskkill /F /T /IM Krys.exe', { stdio: 'ignore' }) : execSync('pkill -f "krys --type|/tmp/.mount_" || true', { stdio: 'ignore' }); } catch { /* none */ } };
let exe; const args = win ? [] : ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const open = async env => { const app = await _electron.launch({ executablePath: exe, args, env: { ...process.env, ...env }, timeout: 90000 }); const page = await until(() => app.windows().find(w => /ui\/index\.html/.test(w.url())), 40000); return { app, page }; };
(async () => {
  if (win) { execFileSync('dist\\Krys-Setup.exe', ['/S'], { timeout: 300000 }); exe = await until(() => ['Krys', 'krys'].map(d => path.join(process.env.LOCALAPPDATA, 'Programs', d, 'Krys.exe')).find(fs.existsSync)); await sleep(3000); kill(); }
  else { exe = '/tmp/Krys.AppImage'; fs.copyFileSync(fs.readdirSync('dist').filter(f => /AppImage$/.test(f)).map(f => 'dist/' + f)[0], exe); fs.chmodSync(exe, 0o755); }
  ok(!!exe, 'the installer installs: ' + exe);
  if (win) { const lnk = execSync('dir /s /b "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Krys*"', { shell: 'cmd.exe' }).toString().trim(); ok(/Krys\.lnk/.test(lnk), 'it is in the Start menu'); }
  let { app, page } = await open(); const first = await app.evaluate(({ app }) => app.getVersion()); ok(!!page, `Krys ${first} opens its window`); await sleep(2500); shot('1-open');
  await page.evaluate(() => goto('reach')); await page.evaluate(() => { [...document.querySelectorAll('button')].find(b => b.textContent === 'Check').click(); }); await until(() => page.evaluate(() => !!proof && !checking), 60000); await sleep(500); shot('2-check');
  const p = await page.evaluate(() => proof && ({ see: proof.see, click: proof.click, type: proof.type, problem: proof.problem, jpeg: proof.jpeg })); if (p?.jpeg) fs.writeFileSync(out + '/3-what-krys-saw.jpg', Buffer.from(p.jpeg, 'base64'));
  say('  ' + JSON.stringify({ ...p, jpeg: p?.jpeg?.length })); ok(p?.see, 'Krys sees the screen'); ok(p?.click, 'Krys clicks'); ok(p?.type, 'Krys types English and Hebrew'); await app.close(); await sleep(2000);
  const got = [], srv = http.createServer((q, r) => { const f = path.join('next', path.basename(q.url.split('?')[0])); got.push(q.url); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } const size = fs.statSync(f).size; r.writeHead(200, { 'content-length': size }); fs.createReadStream(f).pipe(r); }).listen(8123, '127.0.0.1');
  ({ app, page } = await open({ KRYS_UPDATE_FEED: 'http://127.0.0.1:8123/' })); const v = await until(() => page.evaluate(async () => (await call('state')).update), 150000); ok(v === '99.0.0', 'it finds and downloads the new version by itself: ' + v + ' ' + got.join(' '));
  await page.evaluate(() => goto('home')).catch(() => {}); await page.reload(); await sleep(2500); shot('4-update-offered'); ok(await page.getByText('Update to 99.0.0').count() > 0, 'the update is offered on the home page');
  page.evaluate(() => call('update')).catch(() => {}); await sleep(win ? 45000 : 20000); shot('5-after-update'); kill(); await sleep(2000); srv.close();
  ({ app, page } = await open()); const second = await app.evaluate(({ app }) => app.getVersion()); ok(second === '99.0.0', `one press updated it: ${first} to ${second}`); await sleep(1500); shot('6-updated'); await app.close();
  say(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { say('CRASH ' + e.stack.slice(0, 1500)); shot('crash'); process.exit(1); });

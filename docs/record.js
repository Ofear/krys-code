// Makes the moving pictures of the README from docs/scenes.html. Needs Chrome, and img2webp from libwebp.   node docs/record.js [message|away]
const { chromium } = require('../pc/node_modules/playwright-core'), http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => { const f = path.join(root, path.normalize(q.url.split('?')[0])); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });

async function record(browser, story) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 560 } }), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'krys-')), frames = [], to = path.join(__dirname, story + '.webp');
  await page.goto(`http://127.0.0.1:${server.address().port}/docs/scenes.html`); await page.evaluate(s => start(s), story);
  const { fps, length } = await page.evaluate(s => ({ fps: FPS, length: LENGTH[s] }), story);
  for (let i = 0; i < fps * length; i++) { const f = path.join(dir, String(i).padStart(4, '0') + '.png'); await page.evaluate(t => moment(t), i / fps); await page.screenshot({ path: f }); frames.push(f); }
  execFileSync('img2webp', ['-loop', '0', '-lossy', '-q', '94', '-m', '4', '-kmin', '9', '-kmax', '17', '-d', String(1000 / fps), ...frames, '-o', to], { stdio: 'ignore' });
  console.log(`${story}: ${frames.length} frames, ${Math.round(fs.statSync(to).size / 1024)} KB, in ${dir}`);
}
(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await Promise.all((process.argv[2] ? [process.argv[2]] : ['message', 'away']).map(s => record(browser, s)));
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });

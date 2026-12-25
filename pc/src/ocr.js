'use strict';
/** Reads the words in a picture on this computer, English and Hebrew. Nothing is sent anywhere. */
const fs = require('node:fs'), path = require('node:path');
const real = p => p.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked'); // a worker needs real files
let home = '', worker = null, timer = null;
/** The reader wants its languages side by side in one real folder. */
function langs() {
  const dir = path.join(home, 'reader'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const c of ['eng', 'heb']) { const b = fs.readFileSync(real(require.resolve(`@tesseract.js-data/${c}/4.0.0_best_int/${c}.traineddata.gz`))), to = path.join(dir, c + '.traineddata.gz'); let had = null; try { had = fs.readFileSync(to); } catch { /* first time */ } if (!had?.equals(b)) fs.writeFileSync(to, b, { mode: 0o600 }); }
  return dir;
}
function start() {
  const T = require('tesseract.js'), workerPath = real(path.join(path.dirname(require.resolve('tesseract.js/package.json')), 'src', 'worker-script', 'node', 'index.js'));
  return T.createWorker(['eng', 'heb'], 1, { langPath: langs(), workerPath, cacheMethod: 'none', errorHandler() {} });
}
/** The text, without the lines it is unsure of. */
async function read(jpeg) {
  clearTimeout(timer); worker ||= start();
  try {
    const w = await worker, { data: d } = await w.recognize(Buffer.from(jpeg, 'base64'), {}, { blocks: true, text: false }), out = [];
    for (const b of d.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) { const t = l.text.replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim(); if (l.confidence >= 55 && /[\p{L}\p{N}]{2}/u.test(t)) out.push(t); }
    return out.join('\n');
  } catch (e) { stop(); throw e; }
  finally { timer = setTimeout(stop, 300000); timer.unref?.(); }
}
function stop() { clearTimeout(timer); const w = worker; worker = null; w?.then(w => w.terminate()).catch(() => {}); }
module.exports = { home: d => { home = d; }, read, stop };

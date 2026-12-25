'use strict';
/** The screen before the first thing Krys did for a request, and after the last. Encrypted, only on this device, the last 60. */
const fs = require('node:fs'), path = require('node:path'), KEEP = 60;
class Proofs {
  constructor({ dir, safe }) { this.dir = dir; this.safe = safe; }
  file(id) { return /^[a-f0-9]{6,16}$/.test(String(id)) ? path.join(this.dir, String(id)) : ''; }
  save(id, o) {
    const f = this.file(id); if (!f || !o.before || !o.after) return false;
    try { fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(f, this.safe.encryptString(JSON.stringify({ t: Date.now(), q: String(o.q || '').slice(0, 160), before: o.before, after: o.after })), { mode: 0o600 }); } catch { return false; }
    const all = fs.readdirSync(this.dir).map(n => [n, fs.statSync(path.join(this.dir, n)).mtimeMs]).sort((a, b) => b[1] - a[1]); for (const [n] of all.slice(KEEP)) fs.rmSync(path.join(this.dir, n), { force: true }); return true;
  }
  get(id) { const f = this.file(id); try { return JSON.parse(this.safe.decryptString(fs.readFileSync(f))); } catch { return null; } }
  has(id) { const f = this.file(id); return !!f && fs.existsSync(f); }
  wipe() { fs.rmSync(this.dir, { recursive: true, force: true }); }
}
module.exports = { Proofs };

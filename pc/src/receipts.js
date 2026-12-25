'use strict';
/** What Krys did on this computer, newest last, with a way back where one exists. Encrypted, and only here. */
const fs = require('node:fs'), { randomBytes } = require('node:crypto');
class Receipts {
  /** ways: name -> async (saved value) => sentence. Only these can be undone. */
  constructor({ file, safe, ways = {} }) { this.file = file; this.safe = safe; this.ways = ways; try { this.l = JSON.parse(safe.decryptString(Buffer.from(fs.readFileSync(file, 'utf8'), 'base64'))); } catch { this.l = []; } }
  save() { try { fs.writeFileSync(this.file, this.safe.encryptString(JSON.stringify(this.l)).toString('base64'), { mode: 0o600 }); } catch { /* memory only */ } }
  /** what: one plain sentence. back: { way, value } when it can be undone. asked: how it was allowed. */
  add(what, { back, asked = '', q = '', run = '' } = {}) { const r = { id: randomBytes(3).toString('hex'), t: Date.now(), what: String(what).slice(0, 300), asked, q: String(q).slice(0, 160), ...(run ? { run } : {}), ...(back && this.ways[back.way] ? { back } : {}) }; this.l.push(r); this.l = this.l.slice(-500); this.save(); return r; }
  list(n = 60) { return this.l.slice(-n).reverse(); }
  view() { return this.list(80).map(({ back, ...r }) => ({ ...r, can: !!back && !r.undone })); }
  /** Without an id, the last thing that can be undone. */
  async undo(id) {
    const r = id ? this.l.find(r => r.id === id) : [...this.l].reverse().find(r => r.back && !r.undone); if (!r) return id ? 'There is no such entry.' : 'Nothing I did lately can be undone.';
    if (r.undone) return 'That was already undone.'; if (!r.back) return `That can't be undone: ${r.what}`;
    const s = await this.ways[r.back.way](r.back.value); r.undone = Date.now(); this.save(); return `Undone: ${r.what} ${s || ''}`.trim();
  }
  wipe() { this.l = []; this.save(); }
}
module.exports = { Receipts };

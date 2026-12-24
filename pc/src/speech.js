'use strict';
const clean = s => s.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1').replace(/[*`#]+/g, '').trim();
/** Cuts a stream of text into speakable sentences. */
class Sentences {
  constructor() { this.p = ''; }
  push(d) {
    this.p += d; let cut = -1;
    for (let i = 12; i < this.p.length - 1; i++) if (this.p[i] === '\n' || (/[.!?:]/.test(this.p[i]) && /\s/.test(this.p[i + 1]))) cut = i + 1;
    if (cut < 0) return '';
    const s = this.p.slice(0, cut); this.p = this.p.slice(cut); return clean(s);
  }
  rest() { const s = clean(this.p); this.p = ''; return s; }
}
const isHebrew = s => (s.match(/[א-ת]/g) || []).length > (s.match(/[a-z]/gi) || []).length;
module.exports = { clean, Sentences, isHebrew };

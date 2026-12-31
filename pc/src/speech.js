'use strict';
const clean = s => s.replace(/[\ue200-\ue206]?cite(?:[\ue200-\ue206]?turn\d+[a-z]+\d+)+[\ue200-\ue206]?/g, '').replace(/\[([^[\]]+)\]\(https?:\/\/[^)]+\)/g, '$1').replace(/[*`#]+/g, '').trim();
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
/** Its name sounds like Chris, and that is how it gets written when the user says hello to it. */
const hello = s => s.replace(/^(\W*(?:hi|hey|hello|ok|okay|good (?:morning|evening|afternoon))\W+)(?:Chris|Kris|Cris)(?=[\s,.!?])/i, '$1Krys');
module.exports = { hello, clean, Sentences, isHebrew };

'use strict';
const WebSocket = require('ws');
const URL_ = 'wss://api.openai.com/v1/live/sessions', QUIET = 60000;
/** A live conversation: GPT-Live hears and speaks at the same time, and hands every task to Krys' own mind through onTask. Audio both ways is 24 kHz 16-bit mono. */
class LiveTalk {
  constructor(o) { Object.assign(this, { url: URL_, quiet: QUIET, waiting: [], n: 0, started: false, ended: false }, Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))); this.connect(this.voice); }
  connect(voice) {
    const ws = this.ws = new WebSocket(this.url, { headers: { authorization: 'Bearer ' + this.key }, handshakeTimeout: 12000 });
    ws.on('open', () => this.send({ type: 'session.start', event_id: 'start', session: { model: 'gpt-live-1.1', instructions: this.instructions, audio: { format: { type: 'audio/pcm', rate: 24000 }, output: { voice } }, delegation: { type: 'client', acknowledgement_delay_ms: 600 } } }));
    ws.on('message', d => { if (ws === this.ws && !this.ended) this.message(JSON.parse(d), voice); });
    ws.on('unexpected-response', (q, r) => this.end(r.statusCode === 401 ? 'OpenAI refused the key.' : r.statusCode === 403 || r.statusCode === 404 ? "This OpenAI account can't use live conversations yet." : r.statusCode === 429 ? 'OpenAI says the limit was reached. Check the credit on your account.' : 'OpenAI answered with error ' + r.statusCode + '.'));
    ws.on('error', e => { this.problem = e.message; });
    ws.on('close', () => { if (ws === this.ws) this.end('The line dropped' + (this.problem ? ': ' + this.problem : '') + '.'); });
  }
  send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  message(e, voice) {
    if (e.type === 'session.started') { this.started = true; for (const a of this.waiting.splice(0)) this.hear(a); this.stir(); this.onReady?.(); }
    else if (e.type === 'session.output_audio.delta') this.onAudio(Buffer.from(e.delta, 'base64'));
    else if (e.type === 'session.input_transcript.delta') { this.stir(); this.onHeard(e.delta); }
    else if (e.type === 'session.output_transcript.delta') { this.stir(); this.onSaid(e.delta); }
    else if (e.type === 'session.delegation.created') { this.stir(); this.onTask(e.delegation.id); }
    else if (e.type === 'session.closed') this.end(e.reason === 'expired' ? 'The conversation reached its time limit.' : e.reason === 'content' ? 'OpenAI ended the conversation.' : '');
    else if (e.type === 'error') {
      if (!this.started && voice !== 'marin' && /voice/i.test(e.error?.message + e.error?.param)) { const old = this.ws; this.connect('marin'); old.terminate(); } // a voice that was withdrawn must not end the conversation
      else if (!this.started) this.end(e.error?.message || 'OpenAI refused to start.');
      else this.onProblem?.(e.error?.message || '');
    }
  }
  /** Microphone sound. What is said before the line is open is kept, not lost. */
  hear(pcm) { if (this.ended) return; if (!this.started) { this.waiting.push(pcm); if (this.waiting.length > 400) this.waiting.shift(); return; } this.send({ type: 'session.input_audio.append', audio: Buffer.from(pcm).toString('base64') }); }
  /** kind: commentary is spoken, thinking is only known, instructions steer. One message holds 500 tokens, so long ones are cut between sentences. */
  tell(kind, text, id = null) {
    this.stir(); const parts = []; let p = '';
    for (const s of String(text).split(/(?<=[.!?\n])\s+/).flatMap(s => s.match(/[\s\S]{1,900}/g) || [])) { if (p && p.length + s.length > 900) { parts.push(p); p = ''; } p += (p ? ' ' : '') + s; }
    for (const content of p || !parts.length ? [...parts, p] : parts) this.send({ type: `session.${kind}.append`, event_id: 'k' + ++this.n, delegation_id: id, content });
  }
  /** Every minute costs money, so a silent line closes itself. busy() keeps it open while a task runs. */
  stir() { clearTimeout(this.timer); this.timer = setTimeout(() => { if (this.busy?.()) this.stir(); else this.close(); }, this.quiet); }
  close() { if (this.ended) return; this.send({ type: 'session.close', event_id: 'close' }); const ws = this.ws; this.end(''); setTimeout(() => ws.terminate(), 3000).unref?.(); }
  end(why) { if (this.ended) return; this.ended = true; clearTimeout(this.timer); if (why) try { this.ws.terminate(); } catch { /* gone */ } this.onEnd(why); }
}
/** Only a short, plain yes or no counts as an answer to "shall I do it?". Anything longer is conversation. */
function yesNo(t) {
  const w = t.toLowerCase().replace(/[^\p{L}\s']/gu, ' ').trim().replace(/\s+/g, ' ');
  if (/^(always|always allow|always allow it|always allow this|always allow that|yes always|yes always allow|yes always allow it|תמיד|כן תמיד|תאשר תמיד|תאשרי תמיד|תמיד תאשר|תמיד תאשרי|מותר תמיד)$/.test(w)) return 'always';
  if (/^(yes|yeah|yep|yes please|yes do it|do it|yes go ahead|yes sure|it's ok|it's okay|its ok|that's ok|that's fine|it's fine|yes it's ok|yes it's okay|approved|i approve|continue|go ahead|sure|okay|ok|כן|כן בבקשה|כן תעשה|כן תעשי|תעשה את זה|תעשי את זה|בטח|אוקיי|אישור|זה בסדר|כן זה בסדר|בסדר|מאשר|מאשרת|אני מאשר|אני מאשרת|תמשיך|תמשיכי|קדימה|סבבה|יאללה)$/.test(w)) return true;
  if (/^(no|nope|no thanks|no don't|don't|don't do it|stop|cancel|wait|לא|לא תודה|אל תעשה|אל תעשי|עצור|עצרי|תעצור|תעצרי|בטל|בטלי|רגע)$/.test(w)) return false;
  return null;
}
module.exports = { LiveTalk, yesNo };

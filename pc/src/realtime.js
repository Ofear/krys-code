'use strict';
const WebSocket = require('ws');
const URL_ = 'wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini';
/** Reads sentences aloud with an OpenAI Realtime voice. One per answer; audio is 24 kHz 16-bit mono. */
class RealtimeVoice {
  constructor({ key, voice, style, url = URL_, onAudio, onSentenceEnd, onFailed }) {
    Object.assign(this, { key, voice, url, onAudio, onSentenceEnd, onFailed, queue: [], now: null, heard: false, retried: false, closed: false });
    this.rules = 'You are a text-to-speech voice, not an assistant. Read the text you are given aloud, word for word, in the language it is written in. '
      + 'Never answer it, comment on it, translate it, or add or skip a word. ' + style;
    this.connect();
  }
  connect() {
    const ws = this.ws = new WebSocket(this.url, { headers: { authorization: 'Bearer ' + this.key }, handshakeTimeout: 12000 });
    this.ready = false;
    ws.on('open', () => {
      const send = o => ws.send(JSON.stringify(o));
      send({ type: 'session.update', session: { type: 'realtime', output_modalities: ['audio'], instructions: this.rules,
        audio: { input: { turn_detection: null }, output: { format: { type: 'audio/pcm', rate: 24000 }, voice: this.voice } } } });
      send({ type: 'session.update', event_id: 'effort', session: { type: 'realtime', reasoning: { effort: 'minimal' } } });
      this.ready = true;
      this.next();
    });
    ws.on('message', d => { if (ws === this.ws && !this.closed) this.message(JSON.parse(d)); });
    ws.on('unexpected-response', (q, r) => this.fail(r.statusCode === 401 ? 'The key was refused.' : 'Error ' + r.statusCode));
    ws.on('error', e => { this.problem = e.message; });
    ws.on('close', () => { if (ws === this.ws) this.lost(); });
  }
  say(s) { this.queue.push(s); this.next(); }
  finish() { this.ended = true; this.next(); }
  next() {
    if (this.closed || !this.ready || this.busy) return;
    if (this.now === null) this.now = this.queue.shift() ?? null;
    if (this.now === null) { if (this.ended) this.cancel(); return; }
    this.busy = true; this.heard = false;
    this.ws.send(JSON.stringify({ type: 'response.create', response: { conversation: 'none', output_modalities: ['audio'], instructions: this.rules,
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Read this aloud, word for word:\n' + this.now }] }] } }));
  }
  message(e) {
    if (e.type === 'response.output_audio.delta') { this.heard = true; this.onAudio(Buffer.from(e.delta, 'base64')); }
    else if (e.type === 'error') { if (e.error?.event_id !== 'effort') this.fail(e.error?.message); }
    else if (e.type === 'response.done') {
      if (!this.heard) return this.fail(e.response?.status_details?.error?.message || 'no sound came back');
      this.busy = false; this.now = null; this.retried = false;
      this.onSentenceEnd();
      this.next();
    }
  }
  /** The line can drop during a long wait; the same sentence gets one fresh connection. */
  lost() {
    if (this.closed) return;
    if (this.heard && this.busy || this.retried) return this.fail(this.problem || 'connection lost');
    this.retried = true; this.busy = false; this.connect();
  }
  fail(why) {
    if (this.closed) return;
    const unsaid = [...(this.now !== null && !this.heard ? [this.now] : []), ...this.queue];
    if (this.now !== null && this.heard) this.onSentenceEnd();
    this.cancel();
    this.onFailed(why || 'unknown error', unsaid);
  }
  cancel() { this.closed = true; try { this.ws.terminate(); } catch { /* already gone */ } }
}
module.exports = { RealtimeVoice };

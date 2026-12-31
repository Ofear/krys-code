'use strict';
const crystal = new Crystal(document.getElementById('c'));
crystal.gone = () => host.send('redraw'); // the chip never came back to this page; a fresh one gets a new start

// ---- click, hold to type, drag, menu ----
let down = null;
addEventListener('pointerdown', e => {
  if (e.button) return;
  document.body.setPointerCapture?.(e.pointerId);
  down = { x: e.screenX, y: e.screenY, moved: false, held: false, timer: setTimeout(() => { if (down && !down.moved) { down.held = true; host.send('type'); } }, 500) };
});
addEventListener('pointermove', e => {
  if (!down) return;
  const dx = e.screenX - down.x, dy = e.screenY - down.y;
  if (!down.moved && Math.hypot(dx, dy) < 5) return;
  down.moved = true; clearTimeout(down.timer); down.x = e.screenX; down.y = e.screenY;
  host.send('move', dx, dy);
});
addEventListener('pointerup', () => { if (!down) return; clearTimeout(down.timer); if (down.moved) host.send('moved'); else if (!down.held) host.send('tapCrystal'); down = null; });
addEventListener('contextmenu', e => { e.preventDefault(); host.send('menu'); });

// ---- listening ----
const WORKLET = `registerProcessor('tap', class extends AudioWorkletProcessor { process(i) { if (i[0][0]) this.port.postMessage(i[0][0].slice()); return true; } })`;
let mic = null;
/** Decides from loudness when a question starts and ends; one call per 20 ms. */
class Endpoint {
  constructor() { this.floor = -1; this.voiced = this.quiet = this.n = 0; this.start = -1; }
  push(r) {
    this.n++;
    if (this.floor < 0) this.floor = Math.min(r, .0045);
    this.floor += (r - this.floor) * (r < this.floor ? .3 : this.start >= 0 ? .004 : .03);
    if (r > Math.max(.004, this.floor * 2.6)) { this.voiced++; this.quiet = 0; } else { this.quiet++; if (this.start < 0 && this.quiet > 10) this.voiced = 0; }
    if (this.start < 0 && this.voiced >= 6) this.start = Math.max(0, this.n - 25);
    return this.start >= 0 ? this.quiet >= 60 || this.n > 2250 : this.n > 400;
  }
}
async function listen(turn) {
  stopMic();
  const me = mic = { turn, pcm: [], end: new Endpoint() };
  try {
    const stream = me.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (mic !== me) return stream.getTracks().forEach(t => t.stop());
    const ctx = me.ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
    if (mic !== me) return ctx.close();
    const node = new AudioWorkletNode(ctx, 'tap'); let buf = [];
    node.port.onmessage = e => {
      if (mic !== me) return;
      buf.push(...e.data);
      while (buf.length >= 320 && mic === me) {
        const f = buf.splice(0, 320), r = Math.sqrt(f.reduce((s, v) => s + v * v, 0) / 320);
        me.pcm.push(f);
        crystal.level = Math.max(0, Math.min(1, (20 * Math.log10(Math.max(r, 1e-5)) + 52) / 36));
        if (me.end.push(r)) finishMic();
      }
    };
    ctx.createMediaStreamSource(stream).connect(node);
  } catch (e) { if (mic === me) { stopMic(); host.send('micFailed', e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for desktop apps in the system settings.' : "I can't use the microphone. Is one connected?"); } }
}
function finishMic() {
  const m = mic; if (!m) return; stopMic();
  host.send('heard', m.end.start < 0 ? null : wav(m.pcm.slice(m.end.start).flat()), m.turn);
}
function stopMic() { const m = mic; mic = null; crystal.level = 0; m?.stream?.getTracks().forEach(t => t.stop()); m?.ctx?.close().catch(() => {}); }
function wav(s) {
  const b = new DataView(new ArrayBuffer(44 + s.length * 2)), w = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + s.length * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, s.length * 2, true);
  s.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Uint8Array(b.buffer);
}

// ---- live: the microphone stays open; the browser takes Krys' own voice out of it ----
async function micOpen() {
  stopMic();
  const me = mic = {};
  try {
    const stream = me.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (mic !== me) return stream.getTracks().forEach(t => t.stop());
    const ctx = me.ctx = new AudioContext({ sampleRate: 24000 });
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
    if (mic !== me) return ctx.close();
    const node = new AudioWorkletNode(ctx, 'tap'); let buf = [];
    node.port.onmessage = e => {
      if (mic !== me) return;
      buf.push(...e.data); if (buf.length < 960) return; // 40 ms
      const f = buf; buf = []; const b = new Int16Array(f.length); let sum = 0;
      for (let i = 0; i < f.length; i++) { sum += f[i] * f[i]; b[i] = Math.max(-1, Math.min(1, f[i])) * 32767; }
      crystal.level = Math.max(0, Math.min(1, (20 * Math.log10(Math.max(Math.sqrt(sum / f.length), 1e-5)) + 52) / 36));
      host.send('mic', new Uint8Array(b.buffer));
    };
    ctx.createMediaStreamSource(stream).connect(node);
  } catch (e) { if (mic === me) { stopMic(); host.send('micFailed', e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for desktop apps in the system settings.' : "I can't use the microphone. Is one connected?"); } }
}
/** The user cut in: sound that is queued but not yet heard is dropped. */
function trim() { const o = out; if (!o || o.at - o.ctx.currentTime < 1) return; for (const [s, at] of o.queue) if (at > o.ctx.currentTime + .2) try { s.stop(); } catch { /* over */ } o.queue = []; o.at = o.ctx.currentTime + .2; }

// ---- speaking ----
let out = null;
function resetVoice(o) {
  stopVoice();
  const ctx = new AudioContext({ sampleRate: 24000 }), bus = ctx.createGain(), meter = ctx.createAnalyser();
  meter.fftSize = 512; bus.connect(meter); meter.connect(ctx.destination);
  if (o?.echo) for (const [t, fb, mix] of [[.019, .42, .24], [.043, .34, .18]]) { // the futuristic voice's light glassy resonance
    const d = ctx.createDelay(1), f = ctx.createGain(), m = ctx.createGain(); d.delayTime.value = t; f.gain.value = fb; m.gain.value = mix;
    bus.connect(d); d.connect(f); f.connect(d); d.connect(m); m.connect(meter);
  }
  const me = out = { ctx, bus, at: 0, started: false, odd: null, queue: [], data: new Float32Array(512) };
  const tick = () => { if (out !== me) return; meter.getFloatTimeDomainData(me.data); const r = Math.sqrt(me.data.reduce((s, v) => s + v * v, 0) / 512);
    if (me.started) crystal.voice = ctx.currentTime < me.at + .1 ? Math.min(1, r * 5.5) : 0; requestAnimationFrame(tick); };
  tick();
}
function pcm(d) {
  if (!out) return;
  if (out.odd) { const j = new Uint8Array(out.odd.length + d.length); j.set(out.odd); j.set(d, out.odd.length); d = j; out.odd = null; }
  if (d.length % 2) { out.odd = d.slice(-1); d = d.slice(0, -1); }
  if (!d.length) return;
  const v = new DataView(d.buffer, d.byteOffset, d.length), b = out.ctx.createBuffer(1, d.length / 2, 24000), c = b.getChannelData(0);
  for (let i = 0; i < c.length; i++) c[i] = v.getInt16(i * 2, true) / 32768;
  const s = out.ctx.createBufferSource(); s.buffer = b; s.connect(out.bus);
  out.at = Math.max(out.at, out.ctx.currentTime + .06); s.start(out.at); out.queue.push([s, out.at]); if (out.queue.length > 400) out.queue.splice(0, 200); out.at += b.duration;
  if (!out.started) { out.started = true; host.send('sound'); }
}
function mark() { const me = out; if (me) setTimeout(() => { if (out === me) host.send('spoken'); }, Math.max(0, (me.at - me.ctx.currentTime) * 1000 + 40)); }
function stopVoice() { gen++; speechSynthesis.cancel(); const o = out; out = null; crystal.voice = -1; o?.ctx.close().catch(() => {}); }
let gen = 0;
async function speak({ text, lang, gender }) {
  const g = gen; let list = speechSynthesis.getVoices();
  for (let i = 0; !list.length && i < 10; i++) { await new Promise(r => setTimeout(r, 100)); list = speechSynthesis.getVoices(); }
  if (g !== gen) return;
  const l = (lang || navigator.language).slice(0, 2).toLowerCase(), own = list.filter(v => v.lang.toLowerCase().replace('iw', 'he').startsWith(l));
  if (!own.length) return host.send('noVoice');
  const want = gender === 2 ? /david|mark|guy|avri|asaf|male(?<!female)|man/i : /zira|aria|jenny|hila|samantha|female|woman/i, u = new SpeechSynthesisUtterance(text);
  u.voice = (gender && own.find(v => want.test(v.name))) || own[0]; u.lang = u.voice.lang;
  u.pitch = gender === 2 && !want.test(u.voice.name) ? .7 : 1;
  u.onstart = () => g === gen && host.send('sound');
  u.onend = u.onerror = () => g === gen && host.send('spoken');
  speechSynthesis.speak(u);
}
host.on((n, ...a) => ({ unread: k => { crystal.note = k > 0; document.getElementById('c').setAttribute('aria-label', k > 0 ? 'Krys. New message. Click to ask.' : 'Krys. Click to ask.'); }, state: s => crystal.set(s), listen, 'listen-finish': finishMic, 'listen-cancel': stopMic, 'mic-open': micOpen, 'mic-close': stopMic, 'pcm-trim': trim, 'voice-reset': resetVoice, 'voice-stop': stopVoice, pcm, mark, speak })[n]?.(...a));
addEventListener('pointerdown', () => host.send('touched'), true);

'use strict';
const $ = id => document.getElementById(id);
const fit = () => host.send('height', $('m').offsetHeight + 12);
new ResizeObserver(fit).observe($('m'));
let draft = '', bottom = true, ticked = 0, note = 0;
/** A short word below the answer, for a few seconds. */
function said(t) { clearTimeout(note); $('next').hidden = false; $('next').textContent = t; fit(); note = setTimeout(() => { note = 0; $('next').hidden = true; fit(); }, 5000); }
$('text').addEventListener('scroll', () => { const t = $('text'); bottom = t.scrollTop + t.clientHeight > t.scrollHeight - 30; });
host.on((n, o) => {
  if (n === 'progress') { P = o; progress(); return; }
  if (n === 'steps') { open(o); return; }
  if (n === 'hidden') { open(false); $('in').hidden = true; $('in').value = ''; return; }
  if (n === 'files') { list(o); return; }
  if (n === 'muted') { muted(o); return; }
  if (n === 'copied') { $('copy').classList.add('ok'); clearTimeout(ticked); ticked = setTimeout(() => $('copy').classList.remove('ok'), 1500); return; }
  if (n === 'said') { said(o); return; }
  if (n === 'answer') { $('text').textContent = o.text; $('text').hidden = !o.text; if (!o.next && !note) $('next').hidden = true; fit(); return; }
  if (n !== 'show') return;
  if (!note) { $('next').hidden = !o.next; $('next').textContent = o.next ? 'Still working. What you write now goes next in the queue. Click the crystal to stop.' : ''; }
  $('copy').hidden = !o.text || o.asking || o.typing || o.plain;
  $('watch').hidden = !o.watch; $('watch').textContent = o.watch ? 'Watch it on ' + o.watch : ''; $('watched').hidden = !o.watched; $('watched').textContent = o.watched ? 'Being watched from your ' + o.watched : '';
  proof = o.proof || ''; $('proof').hidden = !proof;
  $('text').textContent = o.text; $('text').hidden = !o.text;
  if (bottom) $('text').scrollTop = 1e6;
  $('m').classList.toggle('error', o.error);
  $('yn').hidden = !o.asking; $('always').hidden = !o.always; $('always').textContent = o.always ? 'Always allow ' + o.always : '';
  $('who').textContent = o.model ? `${o.who}, ${o.model}` : o.who; $('who').classList.toggle('more', o.more); $('who').title = o.more ? 'Switch to another AI' : '';
  muted(o.muted);
  const was = $('in').hidden; if (!was && !o.typing && o.asking) draft = $('in').value; // a question came in between; what was written comes back with the box
  $('in').hidden = !o.typing;
  fit(); setTimeout(fit, 30);
  if (o.typing && was) { $('in').value = o.asking ? '' : draft; if (!o.asking) draft = ''; setTimeout(() => $('in').focus(), 60); }
});
$('in').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); host.send('ask', $('in').value); } });
addEventListener('pointerdown', () => host.send('touched'), true);
addEventListener('keydown', e => { if (e.key === 'Escape') host.send('stop'); });
for (const [id, n, ...a] of [['yes', 'answer', true], ['no', 'answer', false], ['always', 'answer', 'always'], ['who', 'switchProvider'], ['watch', 'watch'], ['talk', 'tap'], ['mute', 'mute'], ['copy', 'copyAnswer'], ['type', 'type'], ['attach', 'attach'], ['new', 'newChat'], ['close', 'stop']]) $(id).onclick = () => host.send(n, ...a);

function muted(on) { $('mute').title = $('mute').ariaLabel = on ? 'Unmute' : 'Mute'; $('mute').classList.toggle('on', on); }

// files: the names under the box; a press takes one off. They can also be dropped here or pasted.
function list(names) {
  $('files').hidden = !names.length;
  $('files').replaceChildren(...names.map((n, i) => { const b = document.createElement('button'), t = document.createElement('span'); t.textContent = n; t.dir = 'auto'; b.title = b.ariaLabel = 'Remove ' + n; b.append(t, $('close').firstElementChild.cloneNode(true)); b.onclick = () => host.send('dropFile', i); return b; }));
  if (!$('in').hidden) $('in').focus();
}
const hand = async l => { const a = [...l]; if (a.length) host.send('files', await Promise.all(a.slice(0, 9).map(async (f, i) => ({ name: f.name || `picture ${i + 1}.png`, size: f.size, data: f.size > 25 * 2 ** 20 ? new Uint8Array() : new Uint8Array(await f.arrayBuffer()) })))); };
addEventListener('dragover', e => { e.preventDefault(); $('m').classList.add('over'); }); addEventListener('dragleave', () => $('m').classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('m').classList.remove('over'); hand(e.dataTransfer.files); });
addEventListener('paste', e => { if (e.clipboardData.files.length) { e.preventDefault(); hand(e.clipboardData.files); } });
/** Any picture this browser knows, as a JPEG no larger than an AI needs. Called by the app. */
window.toJpeg = async b64 => {
  const p = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))])), k = Math.min(1, 1600 / Math.max(p.width, p.height)), c = new OffscreenCanvas(Math.max(1, Math.round(p.width * k)), Math.max(1, Math.round(p.height * k))), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(p, 0, 0, c.width, c.height); const a = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .85 })).arrayBuffer());
  let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s);
};
// how far a request is: one line with the step it is at and the time, and all steps when pressed
let P = null, ticking = 0; const MARK = { now: '●', done: '✓', failed: '✕', stopped: '–' }, HOW = { done: 'Done', failed: 'Did not work', stopped: 'Stopped', waiting: 'Needs your yes' };
const long = ms => ms < 60000 ? `${Math.floor(ms / 1000)} s` : `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')} min`;
function open(on) { $('steps').hidden = !on; $('prog').ariaExpanded = String(!!on); if (on) $('steps').scrollTop = 1e6; }
function progress() {
  clearInterval(ticking); const l = P?.steps || [], n = l.length; $('prog').hidden = !P || P.ended && !n; if ($('prog').hidden) { open(false); return; }
  const at = l.findLast(s => s.s === 'now'), item = (kind, mark, text, time) => { const li = document.createElement('li'), i = document.createElement('i'), t = document.createElement('span'), m = document.createElement('small'); li.className = kind; i.textContent = mark; t.textContent = text; t.dir = 'auto'; m.textContent = time; li.append(i, t, m); return li; };
  const bad = P.how === 'done' ? l.filter(s => s.s === 'failed').length : 0;
  $('now').textContent = P.ended && bad ? `${n} step${n === 1 ? '' : 's'}, ${bad} did not work` : P.ended ? `${HOW[P.how] || 'Done'}, ${n} step${n === 1 ? '' : 's'}` : at ? `Step ${l.indexOf(at) + 1}: ${at.x}` : n ? `${n} step${n === 1 ? '' : 's'} done, thinking` : 'Thinking';
  const down = $('steps').scrollTop + $('steps').clientHeight > $('steps').scrollHeight - 20;
  $('steps').replaceChildren(...l.map(s => item(s.s, MARK[s.s], s.x, s.s === 'now' ? '' : long(s.ms))), ...(!P.ended && !at ? [item('think', '●', 'Thinking', '')] : []), ...(P.next ? [item('next', '→', 'Next in the queue: ' + P.next, '')] : []));
  if (down) $('steps').scrollTop = 1e6;
  const tick = () => { $('clock').textContent = long((P.ended || Date.now()) - P.started); const m = [...$('steps').querySelectorAll('.now small')].at(-1); if (m && at) m.textContent = long(Date.now() - at.t); }; tick(); if (!P.ended) ticking = setInterval(tick, 1000);
}
$('prog').onclick = () => { const on = $('steps').hidden; open(on); host.send('steps', on); };
let proof = ''; $('proof').onclick = () => host.send('proof', proof);

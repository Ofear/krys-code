'use strict';
const $ = id => document.getElementById(id);
const fit = () => host.send('height', $('m').offsetHeight + 12);
new ResizeObserver(fit).observe($('m'));
let bottom = true;
$('text').addEventListener('scroll', () => { const t = $('text'); bottom = t.scrollTop + t.clientHeight > t.scrollHeight - 30; });
host.on((n, o) => {
  if (n === 'hidden') { $('in').hidden = true; $('in').value = ''; return; }
  if (n !== 'show') return;
  $('text').textContent = o.text; $('text').hidden = !o.text;
  if (bottom) $('text').scrollTop = 1e6;
  $('m').classList.toggle('error', o.error);
  $('yn').hidden = !o.asking; $('always').hidden = !o.always; $('always').textContent = o.always ? 'Always allow ' + o.always : '';
  $('who').textContent = o.model ? `${o.who}, ${o.model}` : o.who; $('who').classList.toggle('more', o.more); $('who').title = o.more ? 'Switch to another AI' : '';
  const was = $('in').hidden; $('in').hidden = !o.typing;
  fit(); setTimeout(fit, 30);
  if (o.typing && was) { $('in').value = ''; setTimeout(() => $('in').focus(), 60); }
});
$('in').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); host.send('ask', $('in').value); } });
addEventListener('keydown', e => { if (e.key === 'Escape') host.send('stop'); });
for (const [id, n, ...a] of [['yes', 'answer', true], ['no', 'answer', false], ['always', 'answer', 'always'], ['who', 'switchProvider'], ['talk', 'tap'], ['type', 'type'], ['new', 'newChat'], ['close', 'stop']]) $(id).onclick = () => host.send(n, ...a);

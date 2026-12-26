'use strict';
const m = document.getElementById('m'), close = () => host.send('viewClose'), wait = t => { const p = document.createElement('p'); p.textContent = t; m.replaceChildren(p); }; let name = '';
document.getElementById('x').onclick = close; addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
host.on((n, o) => {
  if (n === 'frame') { // the other device's screen, a new picture every couple of seconds
    if (o.src) { let i = m.querySelector('img'); if (!i) { i = new Image(); i.alt = 'The screen of ' + name; m.replaceChildren(i); } i.src = o.src; } else if (o.over) wait('It finished before the first picture came.');
    document.getElementById('s').textContent = o.over ? 'Finished' : 'Live'; document.getElementById('s').className = o.over ? '' : 'live'; return; }
  if (n !== 'media') return; name = o.title; document.getElementById('t').textContent = document.title = o.title || 'Krys'; let e;
  if (o.kind === 'live') { document.getElementById('s').hidden = false; document.getElementById('s').textContent = 'Connecting'; wait('Waiting for its first picture…'); return; }
  if (o.kind === 'proof') { m.className = 'pair'; m.replaceChildren(...[['Before', o.src], ['After', o.after]].map(([t, src]) => { const f = document.createElement('figure'), i = new Image(), c = document.createElement('figcaption'); i.src = src; i.alt = t; c.textContent = t; f.append(c, i); return f; })); return; }
  if (o.kind === 'image') { e = new Image(); e.alt = o.title; } else if (o.kind === 'video') { e = document.createElement('video'); e.controls = e.autoplay = true; e.onerror = () => { const p = document.createElement('p'); p.textContent = "This video can't be played here."; m.replaceChildren(p); }; } else { e = document.createElement('iframe'); e.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture'; e.referrerPolicy = 'origin'; }
  e.src = o.src; m.replaceChildren(e);
});

'use strict';
const m = document.getElementById('m'), close = () => host.send('viewClose');
document.getElementById('x').onclick = close; addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
host.on((n, o) => {
  if (n !== 'media') return; document.getElementById('t').textContent = document.title = o.title || 'Krys'; let e;
  if (o.kind === 'proof') { m.className = 'pair'; m.replaceChildren(...[['Before', o.src], ['After', o.after]].map(([t, src]) => { const f = document.createElement('figure'), i = new Image(), c = document.createElement('figcaption'); i.src = src; i.alt = t; c.textContent = t; f.append(c, i); return f; })); return; }
  if (o.kind === 'image') { e = new Image(); e.alt = o.title; } else if (o.kind === 'video') { e = document.createElement('video'); e.controls = e.autoplay = true; e.onerror = () => { const p = document.createElement('p'); p.textContent = "This video can't be played here."; m.replaceChildren(p); }; } else { e = document.createElement('iframe'); e.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture'; e.referrerPolicy = 'origin'; }
  e.src = o.src; m.replaceChildren(e);
});

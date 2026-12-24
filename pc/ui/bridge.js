'use strict';
// On the phone the page talks to Java; on the PC, preload.js has already set up the same `host`.
if (window.AndroidHost && !window.host) {
  const waiting = new Map(), hear = []; let n = 0;
  window.host = { platform: 'android',
    call: (name, ...a) => new Promise(r => { waiting.set(++n, r); AndroidHost.call(n, name, JSON.stringify(a)); }), on: f => hear.push(f) };
  window.__reply = (id, v) => { waiting.get(id)?.(v); waiting.delete(id); };
  window.__event = (...a) => hear.forEach(f => f(...a));
}

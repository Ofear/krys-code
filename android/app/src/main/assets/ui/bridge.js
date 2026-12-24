'use strict';
// Android 10 and 11 can still have a 2020 web component. These fill in the few things it lacks.
if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function (...c) { while (this.lastChild) this.removeChild(this.lastChild); this.append(...c); };
if (!String.prototype.replaceAll) String.prototype.replaceAll = function (a, b) { return a instanceof RegExp ? this.replace(a, b) : this.split(a).join(typeof b === 'function' ? b(a) : b); };
(() => { const d = document.createElement('div'); d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute'; d.append(document.createElement('i'), document.createElement('i')); document.documentElement.append(d); if (d.scrollHeight !== 1) document.documentElement.classList.add('nogap'); d.remove(); })();
// On the phone the page talks to Java; on the PC, preload.js has already set up the same `host`.
if (window.AndroidHost && !window.host) {
  const waiting = new Map(), hear = []; let n = 0;
  window.host = { platform: 'android',
    call: (name, ...a) => new Promise(r => { waiting.set(++n, r); AndroidHost.call(n, name, JSON.stringify(a)); }), on: f => hear.push(f) };
  window.__reply = (id, v) => { waiting.get(id)?.(v); waiting.delete(id); };
  window.__event = (...a) => hear.forEach(f => f(...a));
}

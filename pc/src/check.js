'use strict';
/** Proves on this very computer that Krys can see, click and type. It opens a practice window, finds it in its own screenshot by colour,
 *  clicks it and types into it, and only believes what the window itself reports. No AI is involved. */
const { sleep } = require('./deskdive');
const TEXT = 'Krys שלום 42';

/** Middle of the area with a colour, in screenshot pixels. px is BGRA. */
function find(px, w, h, [r, g, b]) {
  let n = 0, x = 0, y = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 4; if (Math.abs(px[k] - b) < 40 && Math.abs(px[k + 1] - g) < 40 && Math.abs(px[k + 2] - r) < 40) { n++; x += i; y += j; } }
  return n > 300 ? { x: Math.round(x / n), y: Math.round(y / n) } : null;
}

/** tools: eyes and hands. win: { open, report, close }. pixels(jpeg) gives { data, w, h }. type(text) types the way a real request would. */
async function check({ ready, hands, win, look, act, pixels, type }) {
  const r = { see: false, click: false, type: false, jpeg: '', problem: '' };
  try {
    await ready(); await sleep(400); // the permission window comes first, so nothing covers it
    await win.open(); await sleep(900);
    let o = await look(); r.jpeg = o.jpeg;
    const spot = c => { const p = pixels(o.jpeg); return find(p.data, p.w, p.h, c); };
    const button = spot([255, 0, 200]);
    if (!button) { r.problem = 'A picture came back, but the practice window is not in it. The screen shared may be a different one.'; return r; }
    r.see = true;
    if (!hands()) { r.problem = 'It can look, but it was not allowed to use the mouse and keyboard.'; return r; }
    let no = await act({ click: { target: button, button: 'left', count: 1 } }); await sleep(500);
    r.click = (await win.report()).clicked;
    if (!r.click) { r.problem = no || 'The click never reached the practice window.'; return r; }
    o = await look(); const field = spot([0, 230, 90]);
    if (!field) { r.problem = 'The practice window went missing.'; return r; }
    no = await act({ click: { target: field, button: 'left', count: 1 } }); await sleep(400);
    await look(); no = await type(TEXT) || no; await sleep(700);
    const got = (await win.report()).text; r.type = got === TEXT;
    if (!r.type) r.problem = got ? `It typed "${got}" instead of "${TEXT}".` : no || 'The typing never reached the practice window.';
    o = await look(); r.jpeg = o.jpeg;
  } catch (e) { r.problem = e.message; } finally { win.close(); }
  return r;
}
module.exports = { check, find, TEXT };

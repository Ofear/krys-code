'use strict';
/** Finds the picture or video behind an address or a file. Pictures are fetched here, so no web page gets to run anything. */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { pathToFileURL } = require('node:url');
const PIC = /\.(?:png|jpe?g|webp|gif|bmp|avif)$/i, VID = /\.(?:mp4|webm|mov|m4v|ogv)$/i, MAX = 20 << 20, UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150 Safari/537.36' };
const youtube = u => /^https:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i.exec(u)?.[1] || '';
const home = h => /^(?:localhost|.*\.local|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[|\d+$)/i.test(h);
async function get(u, n = 0) {
  if (home(new URL(u).hostname) || new URL(u).protocol !== 'https:') throw new Error('that address is not on the public web.');
  let r; try { r = await fetch(u, { redirect: 'manual', headers: UA, signal: AbortSignal.timeout(20000) }); } catch { throw new Error('the address did not answer.'); }
  if (r.status > 299 && r.status < 400 && n < 5) return get(new URL(r.headers.get('location'), u).href, n + 1); if (!r.ok) throw new Error(`the site answered with error ${r.status}. Find another address.`); return { r, u };
}
async function body(r) { const l = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > MAX) throw new Error('it is too large to show.'); l.push(c); } return Buffer.concat(l); }
const tag = (h, k) => { const m = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*>`, 'i').exec(h), c = m && /content=["']([^"']+)["']/i.exec(m[0]); return c ? c[1].replace(/&amp;/g, '&') : ''; };

/** Resolves to { kind: image, data, type } or { kind: video, url } or { kind: youtube, id }, with a title. */
async function find(u, deep = 0) {
  if (!/^https:/i.test(u)) {
    const f = u.replace(/^~(?=$|[\\/])/, os.homedir()); let st; try { st = fs.statSync(f); } catch { throw new Error('there is no such file.'); } if (!st.isFile()) throw new Error('that is not a file.');
    if (VID.test(f)) return { kind: 'video', url: pathToFileURL(f).href, title: path.basename(f) }; if (!PIC.test(f)) throw new Error('that is not a picture or a video.'); if (st.size > MAX) throw new Error('it is too large to show.');
    return { kind: 'image', data: fs.readFileSync(f), type: 'image/' + path.extname(f).slice(1).toLowerCase().replace('jpg', 'jpeg'), title: path.basename(f) };
  }
  const id = youtube(u); if (id) { let r; try { r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(15000) }); } catch { throw new Error('YouTube did not answer.'); } if (!r.ok) throw new Error('there is no such video on YouTube, or it may not be shown outside YouTube. Search for another.'); const j = await r.json(); return { kind: 'youtube', id, title: j.title }; }
  const { r, u: at } = await get(u), type = (r.headers.get('content-type') || '').split(';')[0].toLowerCase();
  if (/^image\/(?!svg)/.test(type)) return { kind: 'image', data: await body(r), type, title: '' };
  if (/^video\//.test(type)) { r.body.cancel().catch(() => {}); return { kind: 'video', url: at, title: '' }; }
  if (type === 'text/html' && !deep) { const h = (await body(r)).toString('utf8'), v = tag(h, 'og:video:secure_url') || tag(h, 'og:video:url') || tag(h, 'og:video'), p = tag(h, 'og:image:secure_url') || tag(h, 'og:image') || tag(h, 'twitter:image'), t = tag(h, 'og:title').slice(0, 80); for (const x of [youtube(v) || VID.test(v.split('?')[0]) ? v : '', p].filter(Boolean)) try { const m = await find(new URL(x, at).href, 1); return { ...m, title: m.title || t }; } catch { /* the next one */ } throw new Error('that page has no main picture or video. Give the address of the picture itself.'); }
  throw new Error('that is not a picture or a video.');
}
module.exports = { find, youtube, home };

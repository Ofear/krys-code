'use strict';
/** Finds the picture or video behind an address or a file. Pictures are fetched here, so no web page gets to run anything. */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { pathToFileURL } = require('node:url');
const PIC = /\.(?:png|jpe?g|webp|gif|bmp|avif)$/i, VID = /\.(?:mp4|webm|mov|m4v|ogv)$/i, MAX = 20 << 20, UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150 Safari/537.36' }, ME = { 'user-agent': 'Krys (https://github.com/Ofear/krys)' }, asks = u => /\.wiki[pm]edia\.org$/i.test(new URL(u).hostname) ? ME : UA; // Wikipedia refuses programs that pretend to be a browser
const youtube = u => /^https:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i.exec(u)?.[1] || '';
const home = h => /^(?:localhost|.*\.local|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[|\d+$)/i.test(h);
async function get(u, n = 0) {
  if (home(new URL(u).hostname) || new URL(u).protocol !== 'https:') throw new Error('that address is not on the public web.');
  let r; try { r = await fetch(u, { redirect: 'manual', headers: asks(u), signal: AbortSignal.timeout(20000) }); } catch { throw new Error('the address did not answer.'); }
  if (r.status > 299 && r.status < 400 && n < 5) return get(new URL(r.headers.get('location'), u).href, n + 1); if (!r.ok) throw new Error(`the site answered with error ${r.status}. Find another address.`); return { r, u };
}
async function body(r) { const l = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > MAX) throw new Error('it is too large to show.'); l.push(c); } return Buffer.concat(l); }
const tag = (h, k) => { const m = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*>`, 'i').exec(h), c = m && /content=["']([^"']+)["']/i.exec(m[0]); return c ? c[1].replace(/&amp;/g, '&') : ''; };

/** The main picture of the Wikipedia article that fits these words best, or of the article at this address. */
async function wiki(words, lang = /[\u0590-\u05ff]/.test(words) ? 'he' : 'en', title = false) {
  const q = new URLSearchParams({ action: 'query', format: 'json', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: 1280, redirects: 1, ...(title ? { titles: words } : { generator: 'search', gsrsearch: words, gsrlimit: 5 }) });
  const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?${q}`, { headers: ME, signal: AbortSignal.timeout(20000) }).catch(e => ({ status: e.cause?.code || e.message })); if (!r.ok) { if (title) return null; throw new Error(`the picture search did not answer (${r.status}). Give an address instead.`); } const j = await r.json();
  const p = Object.values(j.query?.pages || {}).filter(p => p.thumbnail).sort((a, b) => a.index - b.index)[0]; return p ? { u: p.thumbnail.source, title: p.title } : null;
}
/** Resolves to { kind: image, data, type } or { kind: video, url } or { kind: youtube, id }, with a title. */
async function find(u, deep = 0) {
  if (!/^https:/i.test(u)) {
    const f = u.replace(/^~(?=$|[\\/])/, os.homedir()); let st; try { st = fs.statSync(f); } catch { if (/^(?:[~\\/]|[a-z]:)/i.test(u) || PIC.test(u) || VID.test(u)) throw new Error('there is no such file.'); const w = await wiki(u); if (!w) throw new Error('no picture was found for these words.'); return { ...await find(w.u, 1), title: w.title }; } if (!st.isFile()) throw new Error('that is not a file.');
    if (VID.test(f)) return { kind: 'video', url: pathToFileURL(f).href, title: path.basename(f) }; if (!PIC.test(f)) throw new Error('that is not a picture or a video.'); if (st.size > MAX) throw new Error('it is too large to show.');
    return { kind: 'image', data: fs.readFileSync(f), type: 'image/' + path.extname(f).slice(1).toLowerCase().replace('jpg', 'jpeg'), title: path.basename(f) };
  }
  const id = youtube(u); if (id) { let r; try { r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(15000) }); } catch { throw new Error('YouTube did not answer.'); } if (!r.ok) throw new Error('there is no such video on YouTube, or it may not be shown outside YouTube. Search for another.'); const j = await r.json(); return { kind: 'youtube', id, title: j.title }; }
  const page = /^https:\/\/(\w+)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/i.exec(u), w = page && !PIC.test(page[2]) && await wiki(decodeURIComponent(page[2]).replace(/_/g, ' '), page[1], true); if (w) return { ...await find(w.u, 1), title: w.title };
  const small = /^(https:\/\/\w+\.wikimedia\.org\/wikipedia\/\w+)\/thumb\/(.+)\/[^/]+$/i.exec(u.split('?')[0]); // Wikimedia hands out only some sizes of a picture; the picture itself is always there
  let got; try { got = await get(u); } catch (e) { if (!small) throw e; got = await get(`${small[1].replace('//thumb.', '//upload.')}/${small[2]}`); }
  const { r, u: at } = got, type = (r.headers.get('content-type') || '').split(';')[0].toLowerCase();
  if (/^image\/(?!svg)/.test(type)) return { kind: 'image', data: await body(r), type, title: '' };
  if (/^video\//.test(type)) { r.body.cancel().catch(() => {}); return { kind: 'video', url: at, title: '' }; }
  if (type === 'text/html' && !deep) { const h = (await body(r)).toString('utf8'), v = tag(h, 'og:video:secure_url') || tag(h, 'og:video:url') || tag(h, 'og:video'), p = tag(h, 'og:image:secure_url') || tag(h, 'og:image') || tag(h, 'twitter:image'), t = tag(h, 'og:title').slice(0, 80); for (const x of [youtube(v) || VID.test(v.split('?')[0]) ? v : '', p].filter(Boolean)) try { const m = await find(new URL(x, at).href, 1); return { ...m, title: m.title || t }; } catch { /* the next one */ } throw new Error('that page has no main picture or video. Give the address of the picture itself.'); }
  throw new Error('that is not a picture or a video.');
}
module.exports = { find, youtube, home };

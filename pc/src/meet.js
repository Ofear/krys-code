'use strict';
/** Two people find a time without showing each other their calendars. Each side's free times are turned into points only it can make; after both have added their secret, equal times look equal and nothing else can be read.
 *  It travels as text, so any messenger will do. Private set intersection on P-256. The same format as Meet.java. */
const { createHash, randomBytes } = require('node:crypto'), { p256 } = require('@noble/curves/nist.js'); const P = p256.Point, N = P.Fn.ORDER, SIZE = 33, MAX = 48;
const scalar = () => { let k; do k = BigInt('0x' + randomBytes(32).toString('hex')); while (!k || k >= N); return k; }, un = s => BigInt('0x' + s);
/** A slot as a point nobody knows the logarithm of: the first hash that is a valid x coordinate. */
function point(slot, salt) { for (let i = 0; i < 256; i++) { const h = createHash('sha256').update(`krys-meet-v1|${salt}|${slot}|${i}`).digest('hex'); try { return P.fromHex('02' + h); } catch { /* not on the curve */ } } throw new Error('no point'); }
const pack = l => Buffer.concat(l.map(p => Buffer.from(p.toHex(true), 'hex'))).toString('base64url'), unpack = s => { const b = Buffer.from(s, 'base64url'); if (!b.length || b.length % SIZE || b.length > SIZE * MAX) throw new Error("That code isn't complete. Copy all of it."); return Array.from({ length: b.length / SIZE }, (_, i) => P.fromHex(b.subarray(i * SIZE, i * SIZE + SIZE).toString('hex'))); };
const shuffle = l => { for (let i = l.length - 1; i > 0; i--) { const j = randomBytes(4).readUInt32BE() % (i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };
/** Half-hour starts, as UTC minutes, so time zones can't cause a mix-up. */
const slots = list => [...new Set([].concat(list).map(x => new Date(x).getTime()).filter(Number.isFinite).map(t => Math.round(t / 18e5) * 30))].sort((a, b) => a - b).slice(0, MAX);
const read = code => { const m = /krys-meet:([a-z0-9]{6,12}):([123]):([\w-]+)(?::([\w-]+))?~/i.exec(String(code).replace(/\s+/g, '')); if (!m) throw new Error("There is no Krys code in that text."); return { id: m[1], step: +m[2], a: m[3], b: m[4] }; };

/** 1. The first person: resolves to { code, keep }. keep stays on this device. */
function start(list) { const s = slots(list); if (!s.length) throw new Error('No free times were given.'); const id = randomBytes(5).toString('hex'), k = scalar(); return { code: `krys-meet:${id}:1:${pack(s.map(x => point(x, id).multiply(k)))}~`, keep: { id, k: k.toString(16), s } }; }
/** 2. The other person adds theirs. */
function answer(code, list) { const c = read(code), s = slots(list); if (c.step !== 1) throw new Error('That is not an opening code.'); if (!s.length) throw new Error('No free times were given.'); const k = scalar(); return { code: `krys-meet:${c.id}:2:${pack(unpack(c.a).map(p => p.multiply(k)))}:${pack(shuffle(s.map(x => point(x, c.id).multiply(k))))}~`, keep: { id: c.id, k: k.toString(16), s } }; }
/** 3. The first person sees which of their own times fit both. */
function finish(code, keep) { const c = read(code); if (c.step !== 2 || c.id !== keep.id) throw new Error('That code answers a different question.'); const mine = unpack(c.a).map(p => p.toHex(true)), k = un(keep.k), theirs = new Set(unpack(c.b).map(p => p.multiply(k).toHex(true))); if (mine.length !== keep.s.length) throw new Error("That code isn't complete. Copy all of it."); return keep.s.filter((_, i) => theirs.has(mine[i])).map(m => new Date(m * 60000).toISOString()); }
module.exports = { start, answer, finish, read, slots };

'use strict';
/** A key of its own for each device, so that a request says which of the user's devices it really came from. The shared key keeps things private; this one says who. The same as Ident.java. */
const crypto = require('node:crypto');
/** A new pair: { pub, key }, both as base64. */
function make() { const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1', publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'der' } }); return { pub: publicKey.toString('base64'), key: privateKey.toString('base64') }; }
const sign = (key, text) => crypto.sign('sha256', Buffer.from(String(text)), { key: Buffer.from(key, 'base64'), format: 'der', type: 'pkcs8' }).toString('base64');
function verify(pub, text, sig) { try { return crypto.verify('sha256', Buffer.from(String(text)), { key: Buffer.from(String(pub), 'base64'), format: 'der', type: 'spki' }, Buffer.from(String(sig), 'base64')); } catch { return false; } }
/** What a request, and its answer, are signed over. */
const asked = j => ['ask', j.id, j.to, j.from, j.t, j.q, j.said || ''].join('\n'), answered = (id, state, text) => ['answer', id, state, text || ''].join('\n');
module.exports = { make, sign, verify, asked, answered };

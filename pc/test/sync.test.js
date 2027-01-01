'use strict';
// The PC's code and the phone's real Java code, sharing one encrypted copy.
const test = require('node:test'), assert = require('node:assert'), path = require('node:path'), { spawn, execSync } = require('node:child_process'), readline = require('node:readline');
const { Mind } = require('../src/mind'), { Sync, Google } = require('../src/sync'), mock = require('./gist-mock');
const J = ['../../android', '../../krys-code/android'].map(d => path.join(__dirname, d)).find(d => require('node:fs').existsSync(d)), CP = '/usr/share/java/com.android.json.jar', PASS = 'correct horse battery staple';
if (!require('node:fs').existsSync(CP)) { console.log('# skipped: no JSON library for the phone code on this machine'); process.exit(0); }
execSync(`mkdir -p /tmp/ksync && javac -nowarn -cp ${CP} -d /tmp/ksync ${['Mind', 'Sync', 'History', 'Links', 'SignIn', 'Guard', 'Permits', 'Reach', 'Seen', 'ScreenNote'].map(c => `${J}/app/src/main/java/dev/ofir/companion/${c}.java`).join(' ')} ${__dirname}/stub/WebSocket.java ${J}/test/SyncCli.java`, { stdio: ['ignore', 'ignore', 'inherit'] });
const phone = url => { const p = spawn('java', ['-cp', `/tmp/ksync:${CP}`, 'dev.ofir.companion.SyncCli', url], { stdio: ['pipe', 'pipe', 'pipe'] }), q = [], codes = []; p.stderr.on('data', d => { const m = /CODE (.+)/.exec(d); if (m) codes.shift()?.(m[1].trim()); }); readline.createInterface({ input: p.stdout }).on('line', l => q.shift()(JSON.parse(l)));
  const f = (...a) => new Promise((ok, no) => { q.push(x => x.e !== undefined ? no(new Error(x.e)) : ok(x.r)); p.stdin.write(JSON.stringify(a) + '\n'); }); f.stop = () => p.kill(); f.code = () => new Promise(r => codes.push(r)); return f; };
const texts = d => [d.turns.map(t => t.q), d.mem.filter(m => !m.gone).map(m => m.x).sort(), Object.fromEntries(Object.entries(d.set).map(([k, v]) => [k, v.v]))];

test('phone and PC become one', async () => {
  const g = await mock(), P = phone(g.url), pc = new Mind();
  try {
    await P('add', 'שאלה מהטלפון', 'תשובה'); await P('remember', 'אוהב קפה'); await P('set', 'gender', 1); await P('connect', 'ghp_test', PASS); await P('run');
    pc.add('from the PC', 'ok', 'Windows PC'); pc.set('about', 'Ofir'); const s = new Sync(await Sync.connect('ghp_test', PASS, pc, g.url), g.url);
    assert.equal(g.dump().length, 1, 'joins instead of making a second copy'); assert.equal(g.dump()[0].public, false);
    assert.equal(await s.run(pc), true); await P('run');
    assert.deepEqual(texts(await P('doc')), texts(pc.d)); assert.deepEqual(texts(pc.d), [['שאלה מהטלפון', 'from the PC'], ['אוהב קפה'], { gender: 1, about: 'Ofir' }]);
    // both speak before either syncs
    pc.add('pc 2', 'a', 'Windows PC'); await P('add', 'phone 2', 'b'); pc.remember('Has a red bicycle'); await s.run(pc); await P('run'); await s.run(pc); assert.deepEqual(texts(await P('doc')), texts(pc.d)); assert.equal(pc.d.turns.length, 4);
    // forgetting and starting over reach the other side
    pc.forget(pc.memories().find(m => m.x === 'אוהב קפה').id); await P('new'); await s.run(pc); await P('run'); await s.run(pc); assert.deepEqual(texts(await P('doc')), texts(pc.d)); assert.deepEqual(texts(pc.d).slice(0, 2), [[], ['Has a red bicycle']]); assert.match(await P('prompt'), /red bicycle/);
    // the encrypted copy says nothing, and a quiet pair makes no writes
    assert.ok(!/bicycle|Ofir|phone|קפה/.test(JSON.stringify(g.dump()))); const w = g.counts().writes; for (let i = 0; i < 3; i++) { await s.run(pc); await P('run'); } assert.equal(g.counts().writes, w);
    await assert.rejects(Sync.connect('ghp_test', 'a wrong passphrase', new Mind(), g.url), /doesn't match/); await assert.rejects(P('connect', 'ghp_test', 'a wrong passphrase'), /doesn't match/);
    await assert.rejects(Sync.connect('nope', PASS, new Mind(), g.url), /didn't accept/); await assert.rejects(P('connect', 'nope', PASS), /didn't accept/); await assert.rejects(Sync.connect('ghp_test', 'short', new Mind(), g.url), /12 characters/);
    await s.erase(); await assert.rejects(P('run'), /gone/); assert.equal(g.dump().length, 0);
  } finally { P.stop(); g.close(); }
});

test('any order of merging gives the same mind, in both languages', async () => {
  const P = phone('http://127.0.0.1:9'); let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  try {
    for (let round = 0; round < 60; round++) {
      const docs = [0, 1, 2].map(d => { const m = new Mind(), T = 1.75e12; m.d.cleared = rnd(4) ? 0 : T + rnd(50);
        for (let i = rnd(30); i-- > 0;) m.d.turns.push({ id: 'x' + rnd(60), t: 0, d: 'd' + d, q: 'q', a: 'a' }); for (const t of m.d.turns) t.t = T + Number(t.id.slice(1)) * 2; // one id always means one exchange
        for (let i = rnd(8); i-- > 0;) { const id = 'm' + rnd(9); if (!m.d.mem.some(x => x.id === id)) m.d.mem.push(rnd(3) ? { id, t: Date.now() - 1000, x: id } : { id, t: Date.now() - rnd(2) * 1000, x: '', gone: 1 }); }
        if (rnd(2)) m.set('gender', rnd(3), 5 + rnd(3)); if (rnd(2)) m.set('voice', ['own', 'marin'][rnd(2)], 5 + rnd(3)); return JSON.parse(JSON.stringify(m.d)); });
      const go = o => { const m = new Mind(); for (const i of o) m.merge(JSON.parse(JSON.stringify(docs[i]))); m.merge(JSON.parse(JSON.stringify(docs[o[0]]))); return m; }, a = go([0, 1, 2]), norm = d => JSON.stringify([d.cleared, d.turns.map(t => t.id), d.mem.map(m => [m.id, m.gone || 0]), Object.keys(d.set).sort().map(k => [k, d.set[k].v])]);
      for (const o of [[1, 0, 2], [2, 1, 0]]) assert.equal(go(o).mark(), a.mark());
      await P('reset'); for (const i of [2, 0, 1]) await P('merge', docs[i]); assert.equal(norm(await P('doc')), norm(a.d));
    }
  } finally { P.stop(); }
});

test('memory keeps secrets out, and a slow clock still counts', () => {
  const m = new Mind(); assert.match(m.remember('My password is hunter2'), /aren't kept/); assert.match(m.remember('card 4111 1111 1111 1111'), /aren't kept/); assert.match(m.remember('הסיסמה שלי'), /aren't kept/); assert.equal(m.memories().length, 0);
  m.d.cleared = Date.now() + 5e6; m.add('later', 'yes', 'phone'); m.tidy(); assert.equal(m.d.turns.length, 1);
});

test('one button: sign in with the browser, let the phone in, share everything', async () => {
  const g = await mock.google(), P = phone(g.url), pc = new Mind(), APP = { client: 'cid', secret: 'sec' }, browse = u => fetch(u).then(r => r.text()), O = { base: g.url };
  try {
    g.set({ deny: true }); await assert.rejects(Google.signIn(APP, browse, O), /chose not to allow/); g.set({ deny: false, forge: true }); await assert.rejects(Google.signIn(APP, browse, O), /didn't come from this sign-in/); g.set({ forge: false });
    let quit = false; setTimeout(() => quit = true, 300); await assert.rejects(Google.signIn(APP, () => {}, { ...O, stopped: () => quit }), /cancelled/);
    const token = await Google.signIn(APP, browse, O); pc.add('from the PC', 'ok', 'Linux PC'); const link = await Sync.join(token, pc, { base: g.url, name: 'PC' }); assert.ok(link.first); const y = new Sync(link, g.url); assert.deepEqual(await y.joins(), []);
    assert.deepEqual(await y.secrets({ key_openai: { t: 5, v: 'sk-very-secret' } }), {});
    // the phone asks; the PC sees who, with the number the phone shows
    await P('add', 'מהטלפון', 'כן'); const shown = P.code(), going = P('join', false); const ask = async () => { for (let i = 0; i < 60; i++) { const l = await y.joins(); if (l.length) return l; await new Promise(r => setTimeout(r, 50)); } }; let l = await ask(); assert.equal(l[0].name, 'phone'); assert.match(l[0].code, /^\d{3} \d{3}$/); assert.equal(await shown, l[0].code, 'both show the same number');
    await y.answer(l[0], true); await going; await P('run'); await y.run(pc); assert.deepEqual(texts(await P('doc')), texts(pc.d)); assert.deepEqual(texts(pc.d)[0].sort(), ['from the PC', 'מהטלפון'].sort());
    assert.deepEqual(await P('secrets', { key_gemini: { t: 3, v: 'AIza-phone' } }), { key_openai: { t: 5, v: 'sk-very-secret' } }); assert.deepEqual(await y.secrets({ key_openai: { t: 5, v: 'sk-very-secret' } }), { key_gemini: { t: 3, v: 'AIza-phone' } });
    const w = g.counts().writes; await y.run(pc); await P('run'); await P('secrets', { key_gemini: { t: 3, v: 'AIza-phone' }, key_openai: { t: 5, v: 'sk-very-secret' } }); assert.equal(g.counts().writes, w, 'quiet when nothing is new'); const G = g.dump().join(); assert.ok(!/very-secret|AIza|from the PC|מהטלפון/.test(G) && !G.includes(link.key.toString('base64')), 'Google sees neither words nor keys'); assert.ok(!g.names().some(n => n.startsWith('krys-join')), 'the request is cleaned up');
    // the other way round, a refusal, and a request that was tampered with
    const other = new Mind(), wait = (o = {}) => { let c, s = new Promise(r => c = r); return [s, Sync.join(token, other, { base: g.url, name: 'Windows PC', every: 60, waiting: c, ...o })]; }; const phoneAsks = async () => { for (let i = 0; i < 60; i++) { const l = await P('joins'); if (l.length) return l[0]; await new Promise(r => setTimeout(r, 50)); } };
    let [c, j] = wait(); assert.equal(await phoneAsks(), 'Windows PC ' + await c); await P('answer', true); const k = await j; assert.ok(k.key.equals(link.key), 'the phone can let a PC in'); [c, j] = wait(); j.catch(() => {}); await phoneAsks(); await P('answer', false); await assert.rejects(j, /said no/);
    [c, j] = wait(); j.catch(() => {}); l = await ask(); const evil = require('node:crypto').generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64'); await y.at.write(l[0].id, JSON.stringify({ ...l[0].j, pub: evil })); assert.notEqual((await y.joins())[0].code, await c, 'a swapped request shows another number'); await y.answer(l[0], false); await assert.rejects(j);
    g.expire(); pc.remember('Has a red bicycle'); await y.run(pc); // an hour later
    const f = await Sync.join(token, new Mind(), { base: g.url, name: 'new', fresh: true }); assert.ok(f.first && !f.key.equals(link.key)); assert.equal(g.names().length, 1, 'starting fresh erases the old copy'); await assert.rejects(y.run(pc), /gone/); g.revoke(); await assert.rejects(new Sync(f, g.url).run(pc), /signed Krys out/);
  } finally { P.stop(); g.close(); }
});
module.exports = { phone };
test('the phone keeps, finds and shares the same full history', async () => {
  const { History } = require('../src/history'), g = await mock.google(), P = phone(g.url), pc = new Mind(), h = new History(), seen = {}, T = Date.parse('2026-10-05T10:00Z'); 
  try {
    const W = ['restaurant', 'מסעדה', 'המסעדה', 'Haifa', 'חיפה', 'booking', 'booked', 'doctor', 'רופא', 'ולרופא', 'music', 'birthday', 'sister', 'אחותי', 'red', 'bicycle']; let k = 5; const rnd = n => (k = (k * 1103515245 + 12345) % 2147483648) % n, pick = n => Array.from({ length: n }, () => W[rnd(W.length)]).join(' ');
    for (let i = 0; i < 120; i++) { const x = { id: 'h' + i, t: T + i * 36e5 * 12, d: 'phone', q: pick(3 + rnd(5)), a: pick(4 + rnd(20)) }; h.add([x]); await P('hadd', x.id, x.t, x.q, x.a); }
    for (const q of [['restaurant'], ['מסעדה'], ['לרופא'], ['booking in Haifa', 'חיפה'], ['my sister', 'אחות'], ['birthday music'], []]) assert.deepEqual(await P('hsearch', q), h.search(q).map(x => x.id), 'same answer for ' + q);
    await P('connectGoogle', PASS); await P('hsync', 0); const names = g.names().length; assert.ok(names >= 3);
    const o = new History(), y = new Sync(await Sync.connect(JSON.stringify({ client: 'cid', secret: 'sec', refresh: 'rt' }), PASS, pc, g.url), g.url); await y.history(o, seen); assert.equal(o.size, 120); o.add([{ id: 'pc', t: T, d: 'PC', q: 'from the PC', a: 'yes' }]); await y.history(o, seen); await P('hsync', 0); assert.equal(await P('hsize'), 121);
    const w = g.counts().writes; await P('hsync', 0); await y.history(o, seen); assert.equal(g.counts().writes, w); await P('hwipe', T + 1e12); await P('hsync', T + 1e12); o.wipe(T + 1e12); await y.history(o, seen, T + 1e12); assert.equal(o.size, 0); assert.ok(g.dump().every(d => d.length < 1200), 'erased everywhere');
    await P('remember', 'Lives in Haifa'); const id = (await P('doc')).mem[0].id; await P('revise', 'Lives in Eilat', id); assert.match(await P('prompt'), /Lives in Eilat \(.*before that: Lives in Haifa/);
  } finally { P.stop(); g.close(); }
});

test('the phone and the PC work for each other', async () => {
  const g = await mock.google(), key = require('node:crypto').randomBytes(32), { Reach } = require('../src/reach'); void key; const TOKEN = JSON.stringify({ client: 'c', secret: 's', refresh: 'rt' }), P = phone(g.url), m = new Mind();
  const link = await Sync.connect(TOKEN, PASS, m, g.url), s = new Sync(link, g.url), seen = [], did = []; await P('connectGoogle', PASS);
  const pc = new Reach({ sync: () => s, me: { id: 'pc', name: 'Linux PC' }, allowed: () => true, seen: { get: () => seen, set: v => { seen.length = 0; seen.push(...v); } }, beat: 60, wait: 3000, work: async j => { did.push([j.q, j.said, j.from]); j.say('Opening Chrome'); const v = await j.ask('Click Save?', 'saving in Docs'); return v ? { text: 'Saved' + (v === 'always' ? ' for good' : '') } : { failed: 'the user said no.' }; } });
  let run = true; const loop = (async () => { while (run) { await pc.look().catch(() => {}); await new Promise(r => setTimeout(r, 60)); } })();
  await P('reach', false); assert.match(await pc.send('phone', 'x', '', { status() {}, confirm: async () => true }), /isn't there/, 'the phone is off limits until its switch is on');
  // the phone asks the PC
  let r = await P('send', 'Linux PC', 'Save the file', 2); assert.match(r, /^On Linux PC: Saved for good </); assert.match(r, /On your Linux PC: Click Save\?\[saving in Docs\]/); assert.match(await P('send', 'Linux PC', 'Save it', 0), /NOT done\. Linux PC says: the user said no/); assert.deepEqual(did[0], ['Save the file', 'said it', 'phone']);
  // the PC asks the phone
  await P('reach', true); const st = [], ask = v => pc.send('phone', 'Send Dana hi', 'on my phone, send Dana hi', { status: x => st.push(x), confirm: async (t, a) => { st.push(t + '|' + a); return v; } }); await new Promise(r => setTimeout(r, 400));
  const shot = await pc.send('phone', 'Show your screen', 'x', { status() {}, confirm: async () => true }); assert.equal(shot.pic, 'cGhvbmU=', "the phone's picture reaches the computer"); assert.match(shot.text, /^On phone: /);
  assert.equal(await ask(true), 'On phone: Sent'); assert.ok(st.includes('On your phone: Tap Send?|sending in WhatsApp'), st.join()); assert.equal(await ask('always'), 'On phone: Sent for good'); assert.match(await ask(false), /said no/); assert.ok(!g.dump().some(t => /Dana|WhatsApp/.test(t)));
  // watching each other work, only while someone looks
  let n = 0, by = []; Object.assign(pc, { pace: 60, frame: async () => 'pcshot' + ++n, watched: x => by.push(x) }); pc.work = async j => { await new Promise(r => setTimeout(r, 1500)); await j.ask('Click Save?', ''); return { text: 'Saved' }; };
  r = await P('send', 'Linux PC', 'Slowly', 1); assert.match(r, /FRAME pcshot\d+;.*FRAME pcshot\d+;/s, 'the phone sees the computer work: ' + r); assert.match(r, /OVER;>$/); await new Promise(x => setTimeout(x, 300)); assert.deepEqual(by, ['phone', '']);
  const got = []; let eye; const w = pc.send('phone', 'slow job', 'x', { status() {}, confirm: async () => { await new Promise(x => setTimeout(x, 1200)); return true; }, viewable: e => { if (e) { eye = e; assert.equal(got.length, 0); e.start(f => got.push(f && f.jpeg)); } } }); assert.equal(await w, 'On phone: Sent'); assert.ok(got.filter(Boolean).length > 3 && got.at(-1) === null && /^shot\d/.test(got[0]), 'the computer sees the phone work, also while a question waits: ' + got.join()); assert.ok(eye);
  n = 0; await P('sendquiet', 'Linux PC', 'Slowly', 1); assert.equal(n, 0, 'nobody looks, nothing is pictured'); assert.ok(!g.dump().some(t => /shot/.test(t)));
  run = false; await loop; P.stop();
});
test('the phone knows names and permissions by the same rules', async () => {
  const P = phone('http://127.0.0.1:9'), { nameIn } = require('../src/mind'), { step, asked } = require('../src/permit');
  for (const t of ['My name is Ofir', 'hi, my name is Ofir Hadad.', 'קוראים לי אופיר', 'Call me Ofir please', 'call me later', 'what is my name', 'her name is Dana']) assert.equal(await P('name', t), nameIn(t), t);
  await P('remember', "The user's name is Ofir."); assert.equal(await P('about', 'user name'), 1); assert.match(await P('prompt'), /WHAT YOU KNOW[^]*Ofir/);
  for (const what of ['Send', 'שלח', 'Send payment', 'Delete', 'Save', 'Post', 'מחק', 'Reply']) for (const w of ['Send Dana a whatsapp', 'what is on this page', 'תשלח לדנה הודעה']) { const s = step({ what, app: 'WhatsApp', title: 'WhatsApp' }); assert.equal(await P('permit', what, 'WhatsApp', 'com.whatsapp', w), s ? `${s.kind}@com.whatsapp|${s.label}|${asked(s, w)}` : '', what + ' / ' + w); }
  assert.equal(await P('permit', 'Send', 'Bank', 'com.leumi.app', 'send'), ''); P.stop();
});

test('what was on the screens is found on every device, and erased on every device', async () => {
  const { Seen } = require('../src/seen'), fs = require('node:fs'), g = await mock.google(), P = phone(g.url), m = new Mind(), box = { encryptString: s => Buffer.from(s), decryptString: b => b.toString() };
  try {
    const a = new Seen({ dir: fs.mkdtempSync(require('node:os').tmpdir() + '/sn-'), safe: box, me: 'pc1', name: 'PC', cuts: () => m.items('cut') }), TOKEN = JSON.stringify({ client: 'cid', secret: 'sec', refresh: 'refresh-1' });
    let s; try { s = new Sync(await Sync.connect(TOKEN, PASS, m, g.url), g.url); } catch (e) { const t = await Google.signIn({ client: 'cid', secret: 'sec' }, u => fetch(u).then(r => r.text()), { base: g.url }); s = new Sync(await Sync.connect(t, PASS, m, g.url), g.url); }
    await P('connectGoogle', PASS); await P('seen'); a.add({ app: 'Chrome', title: 'Mail', text: 'Invoice from Galil Water\nThe invoice number is 20417' }); await P('sadd', 'Notes', '', 'הפגישה עם דנה נקבעה ליום שלישי בשעה עשר');
    await s.screens(a, true); await P('ssync', true); await s.screens(a, true);
    assert.match((await P('sfind', 'invoice'))[0], /^PC: .*20417/s); assert.match(a.search(['פגישה'])[0].s, /דנה/); assert.equal(a.search(['פגישה'])[0].d, 'phone'); assert.ok(!/20417|Galil|דנה/.test(JSON.stringify(g.dump?.() || [])), 'the shared copy says nothing');
    const w = g.counts?.().writes; await s.screens(a, true); await P('ssync', true); if (w !== undefined) assert.equal(g.counts().writes, w, 'nothing new, nothing sent');
    m.keep('cut', { from: 0, to: Date.now() }); a.tidy(); await s.run(m); await P('run'); await s.screens(a, true); await P('ssync', true); await s.screens(a, true);
    assert.equal(a.search(['invoice']).length + a.search(['פגישה']).length, 0); assert.equal((await P('sfind', 'invoice')).length + (await P('sfind', 'פגישה')).length, 0); assert.equal((await s.at.files('krys-seen-')).length, 0, 'and nothing is left in the Drive');
    // a device with it off shares nothing of its own
    const b = new Seen({ dir: fs.mkdtempSync(require('node:os').tmpdir() + '/sn-'), safe: box, me: 'pc2', name: 'Laptop', cuts: () => [] }); b.add({ app: 'A', title: 'x', text: 'something that was on the laptop screen' }); await s.screens(b, false); assert.equal((await s.at.files('krys-seen-')).length, 0);
  } finally { P.stop(); g.close(); }
});

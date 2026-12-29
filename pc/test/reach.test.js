'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Permits, step, service, command, CONTROL } = require('../src/permit'), { Tools } = require('../src/tools'), { Reach } = require('../src/reach'), { Sync } = require('../src/sync'), { Mind, nameIn } = require('../src/mind'), { Brain } = require('../src/brain'), { Store } = require('../src/store'), { words } = require('../src/history');
const TOKEN = JSON.stringify({ client: 'c', secret: 's', refresh: 'rt' }), sleep = ms => new Promise(r => setTimeout(r, ms));
const box = () => { let l = []; return new Permits({ get: () => l, set: v => { l = v; } }); };
const tools = (o, asked) => { const dive = { view: { jpeg: '' }, title: () => o.title || '', point: (x, y) => ({ x, y }), act: async () => { asked.push('DID'); return null; }, see: async () => ({ width: 9, height: 9, jpeg: '' }) }; const t = new Tools({ dive, ask: 'risky', question: o.q, permits: o.permits, words: o.q, host: { status() {}, hideForLook: async () => {}, letThrough: async () => {}, confirm: async (s, always) => { asked.push([s, always]); return o.say; } } }); t.write = async () => { asked.push('DID'); return null; }; return t; };

test('always allow: asks once, then only when the user asks for it', async () => {
  const permits = box(); let a = []; const send = { x: 1, y: 1, what: 'Send', app: 'WhatsApp' };
  await tools({ q: 'Send Dana a whatsapp', permits, say: 'always' }, a).run('click', send); assert.equal(a[0][1], 'sending in WhatsApp'); assert.equal(a[1], 'DID');
  a = []; await tools({ q: 'Tell Dana on WhatsApp I am late', permits, say: false }, a).run('click', send); assert.deepEqual(a, ['DID'], 'no question the second time');
  a = []; await tools({ q: 'Summarise this page', permits, say: false }, a).run('click', send); assert.equal(a.length, 1); assert.match(a[0][0], /Send/, 'something on a page can not spend it');
  a = []; await tools({ q: 'Send it on Telegram', permits, say: false }, a).run('click', { ...send, app: 'Telegram' }); assert.notEqual(a[0], 'DID', 'another app asks');
  a = []; await tools({ q: 'Send Dana a whatsapp', permits, say: false, title: 'Bank Leumi' }, a).run('click', send); assert.notEqual(a[0], 'DID', 'the system says another app is in front');
  permits.drop('send@whatsapp'); a = []; await tools({ q: 'Send Dana a whatsapp', permits, say: false }, a).run('click', send); assert.notEqual(a[0], 'DID', 'taken back');
});
test('some things can never be allowed for good', async () => {
  for (const what of ['Pay now', 'Delete chat', 'Install', 'Transfer money', 'Send payment', 'Post', 'מחק', 'Share']) assert.equal(step({ what, app: 'WhatsApp', title: '' }), null, what);
  assert.equal(step({ what: 'Send', app: 'Bank Hapoalim', title: '' }), null); assert.equal(step({ what: 'Send', app: 'Terminal', title: '' }), null); assert.equal(step({ what: 'Send', app: '', title: '' }), null);
  assert.equal(service({ name: 'x' }, { name: 'delete_file' }), null); assert.equal(service({ name: 'x' }, { name: 'write', annotations: { destructiveHint: true } }), null); assert.ok(service({ name: 'calendar' }, { name: 'create_event' }));
  const a = [], p = box(); await tools({ q: 'Delete it', permits: p, say: 'always' }, a).run('click', { x: 1, y: 1, what: 'Delete', app: 'WhatsApp' }); assert.equal(a[0][1], ''); assert.equal(p.list().length, 0);
});
test('asking for it in words works, but an AI can not do it by itself', async () => {
  const permits = box(); let a = []; assert.match((await tools({ q: 'What is on this page?', permits, say: true }, a).run('always_allow', { action: 'send', app: 'WhatsApp' })).text, /own words/); assert.equal(a.length, 0);
  assert.match((await tools({ q: 'Always allow sending in WhatsApp', permits, say: true }, a).run('always_allow', { action: 'send', app: 'WhatsApp' })).text, /From now on/); assert.equal(a.length, 1); assert.equal(permits.list().length, 1);
});
test('the name is kept at once, and found by a search', () => {
  for (const [t, n] of [['My name is Ofir', 'Ofir'], ['hi, my name is Ofir Hadad.', 'Ofir Hadad'], ['קוראים לי אופיר', 'אופיר'], ['Call me Ofir please', 'Ofir'], ['call me later', ''], ['call me when you finish', ''], ['what is my name', ''], ['her name is Dana', '']]) assert.equal(nameIn(t), n, t);
  const m = new Mind(); m.heardName('My name is Ofir'); m.heardName('My name is Ofir'); assert.equal(m.memories().length, 1); assert.match(m.prompt('PC'), /WHAT YOU KNOW[^]*The user's name is Ofir/); assert.equal(m.about(['user name'], words).length, 1);
  assert.match(m.prompt('PC', false), /not linked/);
});
test('a locked keychain never costs a memory', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-')); let locked = false; const safe = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from((locked ? 'B' : 'A') + s), decryptString: b => { const s = b.toString(); if (s[0] !== (locked ? 'B' : 'A')) throw new Error('locked'); return s.slice(1); } };
  const start = () => { const store = new Store(dir, safe); store.dropUnreadableKeys(); return { store, b: new Brain({ file: path.join(dir, 'mind'), store, device: 'PC' }) }; };
  let { store, b } = start(); store.setKey('openai', 'sk-1'); b.mind.remember('Has two cats'); b.said('My name is Ofir', 'Hi Ofir'); clearTimeout(b.timer);
  locked = true; ({ store, b } = start()); assert.equal(b.mind.memories().length, 0); assert.ok(b.view().locked); b.mind.remember('Said while locked'); b.said('another', 'one'); clearTimeout(b.timer); assert.equal(store.hasKey('openai'), false);
  locked = false; ({ store, b } = start()); assert.deepEqual(b.mind.memories().map(m => m.x).filter(x => /cats|Ofir/.test(x)).length, 2, 'everything from before is back'); assert.equal(store.key('openai'), 'sk-1'); assert.ok(b.old.all().some(t => t.q === 'My name is Ofir')); assert.ok(b.view().locked, 'and what was said while locked still waits, not lost'); assert.ok(fs.readdirSync(dir).some(f => /aside/.test(f)));
});
test('a locked keychain never costs old conversations either', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kr-')); let locked = false; const safe = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from((locked ? 'B' : 'A') + s), decryptString: b => { const s = b.toString(); if (s[0] !== (locked ? 'B' : 'A')) throw new Error('locked'); return s.slice(1); } }, start = () => new Brain({ file: path.join(dir, 'mind'), store: new Store(dir, safe), device: 'PC' });
  let b = start(); for (let i = 0; i < 60; i++) b.said('q' + i, 'a' + i); clearTimeout(b.timer); assert.equal(b.old.size, 60); locked = true; b = start(); b.said('said while locked', 'yes'); clearTimeout(b.timer); locked = false; b = start(); clearTimeout(b.timer); assert.ok(b.old.size >= 60, 'more than what is still in the recent conversation: ' + b.old.size); assert.ok(b.old.all().some(t => t.q === 'q0')); assert.ok(fs.readdirSync(path.join(dir, 'mind-history')).some(f => /aside/.test(f)), 'and what was said while locked waits');
});
test('one device works for another, with questions going back', async () => {
  const g = await require('./gist-mock').google(), key = require('node:crypto').randomBytes(32), m = new Mind(), l = await Sync.join(TOKEN, m, { base: g.url, name: 'PC' }), sync = () => new Sync(l, g.url), sa = sync(), sb = sa; let on = false; const did = [], seen = []; void key;
  const mk = (s, id, name, o) => new Reach({ sync: () => s, me: { id, name }, allowed: () => false, seen: { get: () => seen, set: v => { seen.length = 0; seen.push(...v); } }, beat: 40, wait: 700, ...o });
  const phone = mk(sa, 'p1', 'phone'), pc = mk(sb, 'c1', 'Linux PC', { allowed: () => on, work: async j => { did.push(j.q); j.say('Opening WhatsApp'); const v = await j.ask('Click "Send"?', 'sending in WhatsApp'); return v ? { text: 'Sent it' + (v === 'always' ? ' for good' : '') } : { failed: 'the user said no.' }; } });
  const st = [], go = (v, o = {}) => phone.send('Linux PC', 'Send Dana hi on WhatsApp', 'on my pc send dana hi', { status: s => st.push(s), confirm: async (t, always) => { st.push([t, always]); return v; }, ...o });
  assert.match(await go(true), /isn't there/, 'off until switched on there'); on = true; await pc.look(); let run = true; const loop = (async () => { while (run) { await pc.look(); await sleep(40); } })();
  assert.equal(await go(true), 'On Linux PC: Sent it'); assert.deepEqual(st.find(s => Array.isArray(s)), ['On your Linux PC: Click "Send"?', 'sending in WhatsApp']); assert.ok(st.includes('Linux PC: Opening WhatsApp')); assert.match(await go('always'), /for good/); assert.match(await go(false), /said no/); assert.equal(did.length, 3);
  assert.ok(!g.texts().some(t => /Dana|WhatsApp|Linux/.test(t)), 'Google sees none of it');
  // the same task played again does nothing; a stranger's key does nothing
  const again = await sa.at.create(phone.put({ v: 1, id: seen[0], to: 'c1', t: Date.now(), q: 'again' }), `krys-do-${seen[0]}-a.json`); await sa.at.create(require('../src/sync').seal({ v: 1, id: 'evil', to: 'c1', t: Date.now(), q: 'evil' }, Buffer.alloc(32, 1), Buffer.alloc(16)), 'krys-do-evil-a.json'); await sa.at.create(phone.put({ v: 1, id: 'late', to: 'c1', t: Date.now() - 36e5, q: 'late' }), 'krys-do-late-a.json'); await sleep(400); assert.equal(did.length, 3); void again;
  // stopping here stops it there
  const c = new AbortController(); let stopped = false; pc.work = j => new Promise(r => j.signal.addEventListener('abort', () => { stopped = true; r({ failed: 'stopped' }); })); const p = go(true, { signal: c.signal }).catch(e => e); await sleep(500); c.abort(); await p; await sleep(300); assert.ok(stopped);
  on = false; await sleep(200); await phone.look(); assert.equal(phone.devices.length, 0, 'switching it off takes it away'); run = false; await loop; assert.match(await go(true), /isn't there/);
});

test('each device has a key of its own: a request says which device it really came from', async () => {
  const ident = require('../src/ident'), g = await require('./gist-mock').google(), m = new Mind(), l = await Sync.join(TOKEN, m, { base: g.url, name: 'PC' }), s = new Sync(l, g.url), seen = [], notes = [], did = []; let strict = false;
  const box = () => { let p = {}; return { get: () => p, set: v => { p = v; } }; }, pcPins = box(), phonePins = box();
  const mk = (id, name, keys, pins, o) => new Reach({ sync: () => s, me: { id, name }, keys, pins, allowed: () => false, strict: () => strict, noted: (r, w) => notes.push(r + ': ' + w), seen: { get: () => seen, set: v => { seen.length = 0; seen.push(...v); } }, beat: 40, wait: 900, ...o });
  const phoneKeys = ident.make(), pc = mk('c1', 'Linux PC', ident.make(), pcPins, { allowed: () => true, work: async j => { did.push(j.q); return { text: 'Did it' }; } }), phone = mk('p1', 'phone', phoneKeys, phonePins);
  const host = { status() {}, confirm: async () => true }, go = (from = phone) => from.send('Linux PC', 'Open the notes', 'open the notes on my pc', host);
  await pc.look(); let run = true; const loop = (async () => { while (run) { await pc.look(); await sleep(40); } })();
  // seen for the first time while the newer rules only note: it works, and both sides remember the other's key
  assert.equal(await go(), 'On Linux PC: Did it'); assert.equal(pcPins.get().p1.pub, phoneKeys.pub); assert.equal(pcPins.get().p1.ok, true); assert.ok(phonePins.get().c1.pub); assert.deepEqual(notes, []);
  // another device that says it is the phone, with another key
  const fake = mk('p1', 'phone', ident.make(), box()); assert.equal(await go(fake), 'On Linux PC: Did it'); assert.match(notes.join(), /phone: its key is not the one known here/, 'noted, while the rules only note');
  // an old version, which signs nothing
  const old = mk('p1', 'phone', null, box()); notes.length = 0; assert.equal(await go(old), 'On Linux PC: Did it'); assert.match(notes.join(), /not signed/);
  // once the rules count: the known phone goes on, the others are told why not
  strict = true; did.length = 0; assert.equal(await go(), 'On Linux PC: Did it'); assert.match(await go(fake), /NOT done.*does not take requests from your phone yet, because its key is not the one known here/); assert.match(await go(old), /because it is not signed\. Krys there needs its newest version/); assert.equal(did.length, 1);
  // a device never seen before waits for the user's yes on the working side
  const tablet = mk('t1', 'tablet', ident.make(), box()); assert.match(await go(tablet), /because it is new here/); assert.equal(pcPins.get().t1.ok, false); pcPins.set({ ...pcPins.get(), t1: { ...pcPins.get().t1, ok: true } }); assert.equal(await go(tablet), 'On Linux PC: Did it');
  // and taking a device away again
  const { p1, ...rest } = pcPins.get(); void p1; pcPins.set(rest); assert.match(await go(), /because it is new here/);
  // an answer that is not from the device that was asked
  strict = false; const lone = mk('p2', 'laptop', ident.make(), box()); lone.pins.set({ c1: { pub: ident.make().pub, name: 'Linux PC', ok: true } }); notes.length = 0; assert.equal(await go(lone), 'On Linux PC: Did it'); assert.match(notes.join(), /its answer is not signed with the key known here/);
  strict = true; pcPins.set({ ...pcPins.get(), p2: { ...pcPins.get().p2, ok: true } }); assert.match(await go(lone), /^UNSURE: an answer came, but it is not signed by the Linux PC known here.*Do not ask for it again/);
  // a device still on the old version does the work and signs nothing: fine while the rules only note, "unsure" once they count, never "not done"
  run = false; await loop; strict = false; notes.length = 0; const oldPc = mk('c1', 'Linux PC', null, box(), { allowed: () => true, work: async () => ({ text: 'Did it the old way' }) }); let run2 = true; const loop2 = (async () => { while (run2) { await oldPc.look(); await sleep(40); } })();
  const fresh = mk('p9', 'new phone', ident.make(), box()); assert.equal(await go(fresh), 'On Linux PC: Did it the old way'); assert.match(notes.join(), /its answer is not signed/);
  strict = true; assert.match(await go(fresh), /^UNSURE/); run2 = false; await loop2;
});

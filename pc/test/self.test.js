const test = require('node:test'), A = require('node:assert/strict'), meet = require('../src/meet'), { Receipts } = require('../src/receipts'), { Keeper, Judge } = require('../src/keeper'), { Tools } = require('../src/tools');
const at = h => new Date(2027, 0, 5, h).toISOString(), safe = { encryptString: s => Buffer.from(s), decryptString: b => b.toString() };
test('two calendars meet without being shown', () => {
  const a = meet.start([at(9), at(10), at(15)]), b = meet.answer('hey! ' + a.code.slice(0, 60) + '\n' + a.code.slice(60) + ' ok?', [at(10), at(12), at(15), at(18)]);
  A.deepEqual(meet.finish(b.code, a.keep), [at(10), at(15)]);
  A.ok(!b.code.includes(String(Date.parse(at(12)) / 60000))); A.throws(() => meet.finish(b.code.replace(a.keep.id, 'abcdef1234'), a.keep), /different question/); A.throws(() => meet.answer(a.code.slice(0, 50) + '~', [at(10)])); A.throws(() => meet.answer('hello', [at(10)]), /no Krys code/);
});
test('the two tools agree on a time, and the other side is asked first', async () => {
  const side = yes => { let m = {}, clip = ''; const t = new Tools({ dive: null, host: { status() {}, confirm: async () => yes, copy: async t => { clip = t; }, clipboard: async () => clip }, self: { mind: { items: () => [], item: () => null }, me: { id: 'a', name: 'PC' }, changed() {}, words: s => s.split(' '), meets: { get: () => m, set: v => { m = v; } } } }); return { run: (a) => t.run('find_time', a), clip: () => clip }; };
  const one = side(true), two = side(true), no = side(false); await one.run({ step: 'open', times: ['2027-01-05T10:00', '2027-01-05T14:30'] }); A.match(one.clip(), /^krys-meet:/); A.match((await no.run({ step: 'answer', code: one.clip(), times: ['2027-01-05T10:00'] })).text, /said no/); A.equal(no.clip(), '');
  await two.run({ step: 'answer', code: one.clip(), times: ['2027-01-05T14:30', '2027-01-05T16:00'] }); const r = await one.run({ step: 'finish', code: two.clip() }); A.match(r.text, /14:30/); A.doesNotMatch(r.text, /10:00|16:00/);
});
test('receipts undo once, and survive a restart', async () => {
  const file = require('node:path').join(require('node:os').tmpdir(), 'rc-' + process.pid); let v = 5; const r = new Receipts({ file, safe, ways: { v: async x => { v = x; } } }); r.add('Set it to 5', { back: { way: 'v', value: 2 } }); r.add('Sent a letter'); const q = new Receipts({ file, safe, ways: { v: async x => { v = x; } } });
  A.match(await q.undo(), /Undone: Set it/); A.equal(v, 2); A.match(await q.undo(), /can be undone/); A.match(await q.undo(q.list()[0].id), /can't be undone/); require('node:fs').rmSync(file);
});
test('trust is offered only after a long good run, and a no is respected', async () => {
  let d = {}, g = true; const j = new Judge({ get: () => d, set: x => { d = x; }, guess: async () => g }), s = { key: 'k', label: 'sending' }; let o = ''; for (let i = 0; i < 11; i++) o ||= await j.end(s, 'q', true, j.start(s, 'q')); A.equal(o, ''); A.match(await j.end(s, 'q', true, j.start(s, 'q')), /stop asking/); j.refused('k'); A.equal(await j.end(s, 'q', true, j.start(s, 'q')), ''); delete d.k.no; g = false; A.equal(await j.end(s, 'q', true, j.start(s, 'q')), '', 'one wrong guess in thirteen is too many');
});
test('one device does the work, another only if that one is gone', async () => {
  let t = Date.now(), told = 0; const items = [{ id: '0a', k: 'promise', what: 'x', due: t + 36e5, at: t - 9e7, dev: 'A' }], mind = { items: k => items.filter(i => i.k === k), item: id => items.find(i => i.id === id), change: (id, o) => Object.assign(items.find(i => i.id === id), o), drop() {}, get: () => '', set() {} };
  const k = new Keeper({ mind: () => mind, me: { id: 'B' }, now: () => t, quiet: async () => 'draft', tell: () => told++, changed() {}, ready: () => true, nightHour: () => -1, away: () => false }); items[0].at = t - 36e5; await k.tick(); A.equal(told, 0); t += 30 * 60000 + 21 * 60000; await k.tick(); A.equal(told, 1); await k.tick(); A.equal(told, 1);
});

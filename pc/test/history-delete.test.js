'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Brain } = require('../src/brain'), { Mind } = require('../src/mind');
const { History } = require('../src/history'), { Sync } = require('../src/sync'), mock = require('./gist-mock');
test('deletion survives restart and stale linked devices', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-delete-'));
  const store = { d: {}, safe: { encryptString: s => Buffer.from(s), decryptString: b => b.toString() }, key: () => '', get: () => undefined };
  const make = () => new Brain({ file: path.join(dir, 'mind'), store, device: 'PC' });
  const g = await mock.google();
  try {
    let a = make(); a.said('remove this', 'answer'); a.said('keep this', 'answer');
    const deleted = a.old.all().find(x => x.q === 'remove this'), stale = JSON.parse(JSON.stringify(a.mind.d));
    a.deleteHistory(deleted.id); clearTimeout(a.timer); a = make();
    assert.deepEqual(a.old.all().map(x => x.q), ['keep this']);
    a.mind.merge(stale); a.gather(); assert.equal(a.mind.d.turns.some(x => x.id === deleted.id), false);
    const token = JSON.stringify({ client: 'cid', secret: 'sec', refresh: 'rt' }), pass = 'correct horse battery staple';
    const b = new Mind(stale), B = new History(), x = new Sync(await Sync.connect(token, pass, a.mind, g.url), g.url), y = new Sync(await Sync.connect(token, pass, b, g.url), g.url);
    B.add(stale.turns); await y.history(B, {}); await x.run(a.mind); await x.history(a.old, a.seen);
    await y.run(b); B.setDeleted(b.deletedHistory()); B.add(b.d.turns); await y.history(B, {});
    assert.equal(B.all().some(t => t.id === deleted.id), false);
    const fresh = new History(); fresh.setDeleted(b.deletedHistory()); await y.history(fresh, {}); assert.equal(fresh.all().some(t => t.id === deleted.id), false);
  } finally { g.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

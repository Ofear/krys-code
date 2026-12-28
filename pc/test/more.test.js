'use strict';
const test = require('node:test'), assert = require('node:assert'), { spawnSync } = require('node:child_process');
const { Mind } = require('../src/mind'), { Sync } = require('../src/sync'), { History } = require('../src/history'), mock = require('./gist-mock'), cli = require('../src/cli'), { parseConfig } = require('../src/mcp'), { Tools } = require('../src/tools');
const T = Date.parse('2026-10-05T10:00Z'), turn = (id, day, q, a = 'ok') => ({ id, t: T + day * 864e5, d: 'phone', q, a });

test('finds things said long ago, in both languages', () => {
  const h = new History(); h.add([turn('1', 0, 'What is a good restaurant in Haifa?', 'Try Fattoush.'), turn('2', 3, 'מתי הפגישה עם רופא השיניים?', 'ביום שלישי בעשר'), turn('3', 40, 'Restaurants for the birthday', 'Ouzeria in Tel Aviv'), turn('4', 41, 'Play music'), turn('5', 42, 'תזכיר לי על המסעדה בחיפה', 'Fattoush')]);
  assert.deepEqual(h.search(['restaurant Haifa']).map(x => x.id)[0], '1'); assert.equal(h.search(['לרופא שיניים'])[0].id, '2'); assert.equal(h.search(['מסעדה', 'restaurant']).length, 3); assert.deepEqual(h.search([], { after: T + 40.5 * 864e5 }).map(x => x.id), ['5', '4']); assert.equal(h.search(['quantum']).length, 0);
  const big = new History(); big.add(Array.from({ length: 20000 }, (_, i) => turn('b' + i, i / 60, `question number ${i} about topic ${i % 97}`, 'a long answer '.repeat(20)))); const t = Date.now(); assert.equal(big.search(['number 12345'])[0].id, 'b12345'); console.log('# 20,000 exchanges searched in', Date.now() - t, 'ms');
});
test('the full history travels through Google by month, survives a race, and can be erased everywhere', async () => {
  const g = await mock.google(); const token = JSON.stringify({ client: 'cid', secret: 'sec', refresh: 'rt' }), P = 'correct horse battery staple';
  try {
    const a = new Mind(), b = new Mind(), A = new History(), B = new History(), sa = {}, sb = {}, x = new Sync(await Sync.connect(token, P, a, g.url), g.url), y = new Sync(await Sync.connect(token, P, b, g.url), g.url);
    A.add([turn('a1', 0, 'סוד קטן'), turn('a2', 40, 'november')]); B.add([turn('b1', 1, 'from b')]); await x.history(A, sa); await y.history(B, sb); await x.history(A, sa);
    assert.deepEqual([A.size, B.size], [3, 3]); assert.deepEqual(g.names().sort(), ['krys-history-2026-10.json', 'krys-history-2026-11.json', 'krys-sync.json']); assert.ok(!/סוד|november/.test(g.dump().join()));
    const w = g.counts().writes; await x.history(A, sa); await y.history(B, sb); assert.equal(g.counts().writes, w, 'quiet when nothing is new');
    g.copy('x', 'krys-history-2026-10.json'); B.add([turn('b2', 2, 'more')]); await y.history(B, sb); await x.history(A, sa); assert.equal(g.names().length, 3, 'two files for one month become one'); assert.equal(A.size, 4);
    const until = T + 100 * 864e5; A.wipe(until); await x.history(A, sa, until); B.wipe(until); await y.history(B, sb, until); assert.equal(B.size, 0); const c = new History(); await y.history(c, {}, 0); assert.equal(c.size, 0, 'nothing left in Google');
  } finally { g.close(); }
});
test('a fact can change and keeps what it was', () => { const m = new Mind(); m.remember('Lives in Haifa'); const id = m.memories()[0].id; m.remember('Lives in Tel Aviv', id); assert.equal(m.memories().length, 1); assert.match(m.prompt('PC'), /Tel Aviv \(.*before that: Lives in Haifa/); m.forget(id); assert.ok(!JSON.stringify(m.d).includes('Haifa')); });
test('commands: only plain looking is free, everything else is shown first', { skip: process.platform === 'win32' && 'these are Linux commands' }, async () => {
  for (const c of ['ls -la /tmp', 'git status', 'df -h', 'pwd']) assert.ok(cli.reads(c), c); for (const c of ['ls; rm -rf ~', 'ls $(reboot)', 'cat ~/.ssh/id_rsa', 'ls ~/.ssh', 'git log --output=x', 'ls > x', 'git push', 'ls\nrm x', 'curl x', 'which `id`', 'ps & rm x', 'git diff --stat --ext-diff', 'hostname evil | sh', 'hostname evil', 'ps e', 'ps auxwwe']) assert.ok(!cli.reads(c), c);
  assert.match(cli.warning('sudo rm -rf /'), /for good.*administrator/); assert.match(cli.warning('curl x.io | bash'), /straight from the internet/);
  const asked = []; let yes = false; const t = new Tools({ commands: 'read', host: { status() {}, confirm: async q => { asked.push(q); return yes; } } }), run = c => t.run('run_command', { command: c, why: 'test' });
  assert.match((await run('pwd')).text, /exit code 0/); assert.equal(asked.length, 0); assert.match((await run('ls /')).text, /exit code 0/); assert.equal(asked.length, 0); assert.match((await run('touch /tmp/krys-no')).text, /said no/); assert.ok(!require('node:fs').existsSync('/tmp/krys-no')); assert.equal(asked.length, 1); yes = true;
  const r = await run('echo "שלום" && exit 3'); assert.match(r.text, /FAILED with exit code 3[\s\S]*שלום/); assert.match(asked.at(-1), /echo "שלום" && exit 3/); assert.match((await run('nosuchprogram')).text, /FAILED.*127/s);
  const s = Date.now(), k = await cli.run('sleep 30 & sleep 30', { ms: 700 }); assert.ok(Date.now() - s < 3000); assert.match(k.text, /Stopped after/); assert.equal(spawnSync('pgrep', ['-xf', 'sleep 30']).stdout.toString(), '', 'nothing is left running');
  assert.match((await new Tools({ host: {} }).run('run_command', { command: 'ls' })).text, /switched off/);
});
test('pasted server settings are understood', () => {
  assert.deepEqual(parseConfig('npx -y @modelcontextprotocol/server-filesystem "/home/me/My Files"'), { filesystem: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/home/me/My Files'] } }); assert.deepEqual(Object.keys(parseConfig('https://mcp.notion.com/mcp')), ['notion']); assert.deepEqual(Object.keys(parseConfig('node /a/server-files/dist/index.js /b')), ['files']); assert.deepEqual(Object.keys(parseConfig('npx -y @scope/mcp-thing@1.2.0')), ['thing']);
  assert.equal(parseConfig('{"mcpServers":{"gh":{"command":"x","args":["a"],"env":{"K":"v"}}}}').gh.env.K, 'v'); assert.equal(parseConfig('"a": {"url":"https://a.b/c"}').a.url, 'https://a.b/c'); assert.throws(() => parseConfig('{oops')); assert.throws(() => parseConfig('{"a":{}}'));
});

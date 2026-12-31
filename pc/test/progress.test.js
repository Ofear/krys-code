'use strict';
const { test } = require('node:test'), A = require('node:assert'), { Progress, label } = require('../src/progress'), { Tools } = require('../src/tools'), { Tasks } = require('../src/tasks');

test('progress: each step has a start, a time and an outcome', () => {
  let t = 1000, seen = 0; const p = new Progress('Tidy up', () => seen++, () => t);
  const a = p.begin('Look'); t += 2000; A.strictEqual(p.view().steps[0].s, 'now'); a('A picture'); const b = p.begin('Click'); t += 500; b("That didn't work: no window"); const c = p.begin('Wait'); t += 300; p.end('stopped'); c('late');
  A.deepStrictEqual(p.log(), [{ x: 'Look', ms: 2000, s: 'done' }, { x: 'Click', ms: 500, s: 'failed' }, { x: 'Wait', ms: 300, s: 'stopped' }]); A.strictEqual(p.view().how, 'stopped'); A.strictEqual(p.view().ended, 3800); p.end('done'); A.strictEqual(p.how, 'stopped', 'the first end counts'); A.strictEqual(seen, 6);
});
test('progress: a step is said in plain words', () => {
  A.strictEqual(label('run_command', { command: 'cat notes.txt', why: 'Read your notes' }), 'Read your notes'); A.strictEqual(label('run_command', { command: 'cat  notes.txt' }), 'Run cat notes.txt'); A.strictEqual(label('click', { what: 'Save', app: 'Gmail' }), 'Click “Save” in Gmail');
  A.strictEqual(label('use_tool', { name: 'list_events' }, 'Calendar'), 'Use Calendar: list events'); A.strictEqual(label('my_usage'), 'My usage'); A.strictEqual(label('press_keys', { keys: ['ctrl', 's'] }), 'Press ctrl+s');
});
test('progress: the tool runner tells of every step, also of one that only looks, fails or is stopped', async () => {
  const l = [], host = { status() {}, clipboard: () => 'x', began: (n, a) => { const s = [n]; l.push(s); return o => s.push(o === undefined ? 'cut' : String(o).slice(0, 19)); } };
  const t = new Tools({ dive: null, host, commands: 'read', ask: 'risky' }); await t.run('run_command', { command: 'echo hello', why: 'w' }); await t.run('no_such_tool', {}); A.strictEqual(l.length, 2); A.strictEqual(l[0][0], 'run_command'); A.ok(l.every(s => s.length === 2 && s[1] !== 'cut'), JSON.stringify(l));
  const stop = new AbortController(), u = new Tools({ dive: null, host, commands: 'read', ask: 'risky', signal: stop.signal }); u.act = async () => { stop.abort(); throw new Error('stopped'); }; await A.rejects(u.run('read_clipboard', {})); A.deepStrictEqual(l[2], ['read_clipboard', 'cut']);
});
test('progress: the steps stay with the task', () => {
  const items = []; let d = {}; const mind = { items: () => items, item: id => items.find(x => x.id === id), keep: (k, o) => { const x = { id: 'n' + items.length, k, at: 1, ...o }; items.push(x); return x; }, change: (id, o) => Object.assign(items.find(x => x.id === id), o), drop() {} };
  const p = new Progress('q'), t = new Tasks({ mind: () => mind, me: () => ({ id: 'me', name: 'PC' }), doing: { get: () => d, set: v => { d = v; } }, changed() {} }), j = t.begin('Tidy up', null, { log: () => p.log() });
  p.begin('Look')('ok'); A.strictEqual(items.length, 0); const s = p.begin('Click “Save”'); j.step('click', 'Clicked'); A.strictEqual(items[0].log.length, 2); s('ok'); p.end('done'); j.end('done'); A.deepStrictEqual(items[0].log.map(x => x.s), ['done', 'done']);
});

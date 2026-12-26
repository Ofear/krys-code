const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), { Seen, safe, barred } = require('../src/seen');
const box = { encryptString: s => Buffer.from(s).map(b => b ^ 90), decryptString: b => Buffer.from(b).map(b => b ^ 90).toString() }, make = o => { const s = new Seen({ dir: fs.mkdtempSync(require('node:os').tmpdir() + '/seen-'), safe: box, me: 'a1', name: 'PC', now: () => s.t, ...o }); s.t = Date.parse('2026-12-20T10:00:00Z'); return s; };
test('secrets are never kept', () => {
  const t = safe('Your order is on its way\nCard 4580 1234 5678 9012\nVerification code\n482913\nPassword: hunter22\nThe meeting is at ten\nkey sk-proj-abcdef1234567890\nסיסמה: 1234\nhttps://example.com/a/very/long/path/that/goes/on/and/on/for/ever');
  assert.match(t, /order is on/); assert.match(t, /meeting is at ten/); assert.match(t, /example\.com/); assert.doesNotMatch(t, /4580|482913|hunter|sk-proj|1234/);
});
test('private windows, banks and the user\'s own list are left alone', () => {
  assert(barred('Chrome', 'New Tab - Google Chrome (Incognito)', '', [])); assert(barred('Bitwarden', '', '', [])); assert(barred('Chrome', 'בנק הפועלים', '', [])); assert(barred('Chrome', 'Salary 2026.xlsx', '', ['salary'])); assert(!barred('Chrome', 'Embankment walks', 'My bank details', [])); assert(barred('', '', 'Leumi Bank\nBalance', []));
  const s = make(); assert.equal(s.add({ app: 'Chrome', title: 'My Bank', text: 'Balance and transfers of the month' }), null); assert.equal(s.all().length, 0);
});
test('scrolling adds only what is new; coming back later is a new moment; it is found by words, prefix and time', () => {
  const s = make(), a = 'Invoice from Galil Water\nThe invoice number is 20417\nThe total of 348.50 is due on January 14'; s.add({ app: 'Chrome', title: 'Mail', text: a }); s.t += 20000; s.add({ app: 'Chrome', title: 'Mail', text: a }); s.t += 20000; s.add({ app: 'Chrome', title: 'Mail', text: a.split('\n').slice(1).join('\n') + '\nMeter reading is 1182 cubic metres this month' });
  assert.equal(s.all().length, 1); assert.equal(s.all()[0].x.match(/20417/g).length, 1); assert.match(s.all()[0].x, /1182/); assert.equal(s.all()[0].e - s.all()[0].t, 40000);
  s.t += 3600000; s.add({ app: 'Notes', title: '', text: 'הפגישה עם דנה נקבעה ליום שלישי בשעה עשר' }); assert.equal(s.search(['water invoice'])[0].a, 'Chrome'); assert.equal(s.search(['פגישה'])[0].a, 'Notes'); assert.equal(s.search([], { after: s.t - 60000 }).length, 1); assert.equal(s.search(['zebra']).length, 0);
  assert.doesNotMatch(fs.readFileSync(s.dir + '/2026-12-20~a1', 'latin1'), /invoice/i);
});
test('erasing works by stretch of time, takes the pictures along, and old days go by themselves', () => {
  const cuts = [], s = make({ cuts: () => cuts, days: () => 30 }); s.add({ app: 'A', title: 'x', text: 'the first thing that was on the screen', pic: 'AAAA' }); const id = s.all()[0].id; assert.equal(s.picture(id), 'AAAA'); s.t += 7200000; s.add({ app: 'B', title: 'y', text: 'the second thing that was on the screen' });
  cuts.push({ from: 0, to: s.t - 3600000 }); s.tidy(); assert.deepEqual(s.all().map(x => x.a), ['B']); assert.equal(s.picture(id), ''); s.t += 31 * 864e5; s.tidy(); assert.equal(s.all().length, 0); assert.equal(s.names().length, 0);
});
test('a day that can not be read is not overwritten', () => { const s = make(); s.add({ app: 'A', title: 'x', text: 'the first thing that was on the screen' }); const f = s.dir + '/2026-12-20~a1', was = fs.readFileSync(f); s.box = { ...box, decryptString() { throw new Error('locked'); } }; s.docs = null; assert.equal(s.add({ app: 'A', title: 'x', text: 'another thing that was on the screen' }), null); assert.deepEqual(fs.readFileSync(f), was); });

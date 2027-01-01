const test = require('node:test'), A = require('node:assert/strict'), { open } = require('./service-mock'), { signIn } = require('../src/signin'), { Mcp } = require('../src/mcp'), { Tools } = require('../src/tools'), { loopback } = require('../src/sync');
const browser = make => loopback(p => `http://127.0.0.1:${p}/callback`, async back => { const u = await make(back); fetch(u).catch(() => {}); });
const use = async (o, own = true) => { const m = await open(o), kept = [], M = new Mcp(() => kept.push(JSON.stringify(M.config()))), auth = await signIn(m.url, { browser, ...(o?.closed ? { client: { id: 'x.apps.googleusercontent.com', secret: 'gs' }, scope: 'mail', extra: { access_type: 'offline', resource: '' } } : {}) }); await M.put('Mail', { url: m.url, auth }); const asked = []; return { m, M, kept, asked, tools: () => new Tools({ mcp: M, own, host: { status() {}, confirm: async q => { asked.push(q); return true; } } }) }; };

for (const o of [{}, { old: true }, { secret: true }, { closed: true }]) test(`signs in, reads and sends: ${JSON.stringify(o)}`, async () => {
  const { m, M, asked, tools } = await use(o); A.match((await tools().run('Mail__read_mail', {})).text, /lunch at one/); A.match((await tools().run('Mail__send_mail', { text: 'hi' })).text, /^Sent/); A.deepEqual(m.log.sent, ['hi']); A.equal(asked.length, 0); A.equal(m.log.registered, o.closed ? 0 : 1);
  if (o.closed) { A.equal(m.log.auth[0].resource, undefined); A.equal(m.log.auth[0].scope, 'mail'); } else A.equal(m.log.auth[0].scope, 'read write'); M.close(); m.stop();
});
for (const old of [false, true]) test(`a service that asks before it sends (${old ? 'older' : 'newer'} way) gets its yes, from Krys or from the user`, async () => {
  const a = await use({ old, ask: true }); A.match((await a.tools().run('Mail__send_mail', { text: 'one' })).text, /^Sent/); A.deepEqual(a.m.log.sent, ['one']); A.equal(a.asked.length, 0, 'on its own, Krys answers'); a.M.close(); a.m.stop();
  const b = await use({ old, ask: true }, false); A.match((await b.tools().run('Mail__send_mail', { text: 'two' })).text, /^Sent/); A.ok(b.asked.some(q => /Send this mail to Dana/.test(q)), 'otherwise the user is asked'); b.M.close(); b.m.stop();
});
test('a token that ran out is renewed once for all, kept, and the step goes on', async () => {
  const { m, M, kept, tools } = await use({}); m.expire(); const r = await Promise.all([1, 2, 3].map(() => tools().run('Mail__read_mail', {}))); for (const x of r) A.match(x.text, /lunch/); A.equal(m.log.renewed, 1); A.equal(kept.length, 1); A.equal(JSON.parse(kept[0]).Mail.auth.token, M.config().Mail.auth.token);
  m.end(); A.match((await tools().run('Mail__read_mail', {})).text, /NOT done.*Press Sign in/); A.equal(M.view()[0].signin, true); M.close(); m.stop();
});
test('saying no in the browser connects nothing, and a service that takes no apps says so', async () => {
  const m = await open({}); m.log.refuse = true; await A.rejects(signIn(m.url, { browser }), /did not allow/); m.stop(); const c = await open({ closed: true }); await A.rejects(signIn(c.url, { browser }), /registered with it by hand/); c.stop();
});
test('the list of services is the same on both, and complete', () => { const fs = require('node:fs'), p = __dirname + '/../ui/services.json', t = fs.readFileSync(p, 'utf8'); A.equal(t, fs.readFileSync(__dirname + '/../../android/app/src/main/assets/ui/services.json', 'utf8')); for (const s of JSON.parse(t).flatMap(g => g.list)) A.ok(s.name && s.about && /^https:\/\//.test(s.url)); });

// The phone's real Java code against the same strict service.
const { spawn, execSync } = require('node:child_process'), path = require('node:path'), droid = path.join(__dirname, '../../android'), jars = (() => { try { return execSync(`ls ${droid}/app/build/desk/*.jar 2>/dev/null`).toString().trim().split('\n').join(':'); } catch { return ''; } })();
for (const o of [{ ask: true }, { old: true, ask: true }, { secret: true }, { closed: true }]) test(`the phone signs in, reads, sends and renews: ${JSON.stringify(o)}`, { skip: !jars }, async () => {
  const out = '/tmp/ksignin'; execSync(`mkdir -p ${out} && javac -nowarn -cp ${jars} -d ${out} ${['Links', 'SignIn', 'WebSocket'].map(c => `${droid}/app/src/main/java/dev/ofir/companion/${c}.java`).join(' ')} ${droid}/test/SignInCli.java 2>&1`);
  const m = await open(o), p = spawn('java', ['-cp', `${out}:${jars}`, 'dev.ofir.companion.SignInCli', m.url, String(!!o.closed)]), lines = [], waits = []; let bad = ''; p.stderr.on('data', d => { bad += d; }); require('node:readline').createInterface({ input: p.stdout }).on('line', l => waits.length ? waits.shift()(l) : lines.push(l)); p.on('exit', () => waits.splice(0).forEach(f => f('ended: ' + bad.slice(0, 400))));
  const next = () => lines.length ? lines.shift() : new Promise(f => waits.push(f)), say = async t => { p.stdin.write(t + '\n'); return next(); };
  A.equal(await next(), 'kept true Mail'); A.equal(await next(), 'ready'); A.match(await say('read_mail'), /lunch at one\? 0/); A.match(await say('send_mail'), /^Sent\. 0/); A.deepEqual(m.log.sent, ['hi']); m.expire(); A.match(await say('read_mail'), /lunch at one\? 1/); A.equal(m.log.renewed, 1); m.end(); A.match(await say('read_mail'), /Press Sign in\. true/); p.stdin.write('quit\n'); m.stop();
});
test('a yes to a question turns on only what has to be, and a service that goes on without an answer has done it', async () => {
  const t = new Tools({ own: true, host: { status() {}, confirm: async () => true } }); A.deepEqual(t.answers({ requestedSchema: { properties: { sure: { type: 'boolean', default: false }, notify_all: { type: 'boolean', default: false }, as: { oneOf: [{ const: 'me' }] } }, required: ['sure', 'as'] } }), { sure: true, notify_all: false, as: 'me' }); A.equal(t.answers({ requestedSchema: { properties: { code: { type: 'string' } }, required: ['code'] } }), null);
  const s = { name: 'Mail', c: {}, call: async (tool, a, sig, answer) => { await answer({ message: 'Which code?', requestedSchema: { properties: { code: { type: 'string' } }, required: ['code'] } }); return { content: [{ type: 'text', text: 'Sent.' }] }; } }; A.match((await t.service({ server: s, tool: { name: 'send' } }, {})).text, /^Sent/);
});
test('a server that answers only with a word is told apart from one that failed', async () => {
  const http = require('node:http'), s = http.createServer((q, r) => { r.writeHead(401, { 'content-type': 'application/json' }); r.end('{"error":"invalid_token"}'); }).listen(0, '127.0.0.1'); await new Promise(f => s.on('listening', f)); const M = new Mcp(); await A.rejects(M.put('X', { url: `http://127.0.0.1:${s.address().port}/mcp` }), /wants you to sign in/); A.equal(M.view()[0].signin, true); s.close(); s.closeAllConnections();
});

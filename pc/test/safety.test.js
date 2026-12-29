'use strict';
const test = require('node:test'), assert = require('node:assert'), cli = require('../src/cli');

test('a command gets the system and the tools, never a token that happens to be set', async () => {
  const env = cli.cleanEnv({ PATH: '/bin', HOME: '/home/u', LANG: 'he_IL.UTF-8', XDG_RUNTIME_DIR: '/run/user/1', JAVA_HOME: '/jdk', OPENAI_API_KEY: 'sk-x', GH_TOKEN: 'ghp_x', AWS_SECRET_ACCESS_KEY: 'x', KRYS_DOOR: 'x', ELECTRON_RUN_AS_NODE: '1', npm_config__authToken: 'x' });
  assert.deepStrictEqual(Object.keys(env).sort(), ['HOME', 'JAVA_HOME', 'LANG', 'PATH', 'XDG_RUNTIME_DIR']);
  assert.deepStrictEqual(Object.keys(cli.cleanEnv({ https_proxy: 'http://p:3128', NO_PROXY: 'x', NODE_EXTRA_CA_CERTS: '/ca.pem', Path: 'C:\\Windows' })).sort(), ['NODE_EXTRA_CA_CERTS', 'NO_PROXY', 'Path', 'https_proxy'], 'a proxy and its certificates still reach the programs');
  if (process.platform === 'win32') return;
  process.env.KRYS_TEST_TOKEN = 'sk-secret'; process.env.KRYS_DOOR = 'door';
  try { const r = await cli.run('echo "[$KRYS_TEST_TOKEN$KRYS_DOOR]"; echo "home=$HOME"'); assert.match(r.text, /\[\]/); assert.match(r.text, /home=\//); } finally { delete process.env.KRYS_TEST_TOKEN; delete process.env.KRYS_DOOR; }
});

const cases = require('../../ci/safety-cases.json'), permit = require('../src/permit'), guard = require('../src/guard');
for (const [name, f] of Object.entries({ grant: permit.grant, lasting: permit.lasting, standing: permit.standing, risky: guard.risky }))
  test(`shared safety cases: ${name}, the same as on the phone`, () => { for (const [text, want] of cases[name]) assert.strictEqual(!!f(text), want, `${name}: “${text}”`); });

test('Krys’ own settings folder is not for its commands, however it is written', () => {
  const dir = require('node:os').homedir() + '/.config/Krys';
  for (const c of ['cat ~/.config/Krys/settings.json', 'sed -i s/risky/own/ "$HOME/.config/Krys/settings.json"', `cp x ${dir}/settings.json`, "cat ~/'.config'/Krys/receipts", 'cat ~/Library/Application\\ Support/Krys/settings.json', 'type C:\\Users\\u\\AppData\\Roaming\\Krys\\settings.json', 'Get-Content $env:APPDATA\\Krys\\settings.json', 'type %APPDATA%\\Krys\\settings.json', 'cat $XDG_CONFIG_HOME/Krys/settings.json', 'cat ${XDG_CONFIG_HOME}/Krys/settings.json', 'cat ~/.config/./Krys/settings.json', `cat /tmp/x${dir}-old/a ${dir}/settings.json`, dir + '/'])
    assert.ok(cli.own(c, dir), c);
  for (const c of ['ls ~/.config/Krystal', 'npm test', 'cat ~/.config/Krys-notes/a.txt', 'ls ~/Projects/krys-code/pc']) assert.ok(!cli.own(c, dir), c);
});

const { Broker, describe, ended } = require('../src/broker');
test('shared safety cases: every action is described the same way as on the phone', () => {
  for (const [[name, o], want] of cases.actions) { const a = describe(name, o); assert.deepStrictEqual({ kind: a.kind, level: a.level, out: a.out }, want, name); }
  for (const [text, want] of cases.ended) assert.strictEqual(ended(text), want, text);
});
test('the broker keeps a record of each action, and sees a request that runs in circles', () => {
  const notes = []; let strict = false; const b = new Broker({ strict: () => strict, noted: (r, w) => notes.push(r + ':' + w), most: 5, same: 3 }), act = n => describe(n, { task: 't1', origin: 'device', seen: true });
  for (let i = 0; i < 3; i++) assert.strictEqual(b.over(act('run_command'), { x: 1 }), null);
  assert.strictEqual(b.over(act('run_command'), { x: 1 }), null, 'while the newer rules only note, nothing is stopped'); assert.deepStrictEqual(notes, ['limit:run_command']);
  strict = true; assert.match(b.over(act('run_command'), { x: 1 }), /the same step 4 times/); assert.strictEqual(b.over(act('see_screen'), {}), null, 'looking is never what stops a request'); assert.match(b.over(act('remember'), { fact: 'a' }), /5 steps/);
  assert.strictEqual(b.over(describe('run_command', { task: 't2' }), { x: 1 }), null, 'another request starts from nothing');
  b.see(act('use_device'), 'On Phone: done', 'You said yes'); const l = b.list()[0];
  assert.deepStrictEqual([l.tool, l.kind, l.level, l.out, l.origin, l.seen, l.task, l.how, l.end], ['use_device', 'device', 3, true, 'device', true, 't1', 'You said yes', 'done']);
});

test('memory: what was read somewhere is marked apart from what the user said', () => {
  const { Mind } = require('../src/mind'), m = new Mind(); m.remember('Likes tea'); m.remember('The gate code is on the fridge', null, false, true);
  assert.deepStrictEqual(m.memories().map(x => !!x.s), [false, true]); m.remember('Likes green tea', m.memories()[1].id); assert.ok(!m.memories()[1].s, 'said again by the user, it is theirs');
});

test('shared safety cases: what counts as a key, a password or a card number, the same as on the phone', () => {
  const { secret } = require('../src/broker'); for (const [text, want] of cases.secrets) assert.strictEqual(secret(text), want, text);
});
test('what leaves the device: a key in it is noted, and stopped once the newer rules count', () => {
  const notes = []; let strict = false; const b = new Broker({ strict: () => strict, noted: (r, w) => notes.push(r + ':' + w) }), out = describe('ask_agent', {}), key = { message: 'use ghp_abcdefghijklmnopqrstuvwxyz0123456789AB' };
  assert.strictEqual(b.leaves(out, key), null); assert.deepStrictEqual(notes, ['leak:key in ask_agent']);
  assert.strictEqual(b.leaves(describe('remember', {}), key), null, 'what stays here is not checked'); assert.strictEqual(b.leaves(out, { message: 'hello' }), null);
  strict = true; assert.match(b.leaves(out, key), /NOT done: this holds what looks like a key/);
  const cmd = describe('run_command', {}), text = 'API_KEY=abcdef123456\nfine line\nsk-proj-abcdefghijklmnopqrstuvwxyz123456';
  const got = b.shown(cmd, text); assert.ok(!/abcdef123456|sk-proj/.test(got) && /fine line/.test(got), got); strict = false; assert.strictEqual(b.shown(cmd, text), text);
});

test('shared safety cases: a request signed on the phone is checked the same way on the computer, and the other way round', () => {
  const ident = require('../src/ident'); for (const c of cases.signed) assert.strictEqual(ident.verify(c.pub, ident.asked(c.request), c.sig), c.ok, c.by);
  const k = ident.make(), text = ident.answered('abc', 'done', 'Did it'); assert.ok(ident.verify(k.pub, text, ident.sign(k.key, text))); assert.ok(!ident.verify(k.pub, text + '.', ident.sign(k.key, text))); assert.ok(!ident.verify('x', text, 'y'));
});

test('the broker: a tool named like something every object has is still a connected tool, and looking again is not running in circles', () => {
  for (const n of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) { const a = describe(n, {}); assert.deepStrictEqual([a.kind, a.level, a.out], ['service', 3, true], n); }
  const b = new Broker({ strict: () => true, same: 3 }); for (let i = 0; i < 9; i++) { assert.strictEqual(b.over(describe('see_screen', { task: 't' }), {}), null); assert.strictEqual(b.over(describe('press_keys', { task: 't' }), { keys: 'tab' }), null); }
});
test('what the AI reads: all of a private key, a password and a card number are covered once the newer rules count', () => {
  const { cover } = require('../src/broker'), got = cover('a -----BEGIN RSA PRIVATE KEY-----\nMIIabc\ndef\n-----END RSA PRIVATE KEY----- b; pay 12 4111 1111 1111 1111 now; password: P@ssw0rd123!; {"password":"hunter2, the long one"} at 1798545600000 for id 4111111111111111');
  assert.strictEqual(got, 'a [a key, kept from you] b; pay 12 [a card number, kept from you] now; password: [kept from you]; {"password":[kept from you]} at 1798545600000 for id 4111111111111111');
  const b = new Broker({ strict: () => true }); assert.match(b.leaves(describe('ask_agent', {}), { message: 'log in with password="hunter22x"' }), /password/);
});

test('the broker knows every built-in tool of the computer and of the phone by name', () => {
  const fs = require('node:fs'), path = require('node:path'), { KIND } = require('../src/broker'), src = path.join(__dirname, '../src'), names = new Set();
  for (const f of fs.readdirSync(src).filter(f => f.endsWith('.js'))) for (const m of fs.readFileSync(path.join(src, f), 'utf8').matchAll(/\bT\('([a-z_]+)'/g)) names.add(m[1]);
  const phone = fs.readFileSync(path.join(__dirname, '../../android/app/src/main/java/dev/ofir/companion/PhoneTools.java'), 'utf8'), act = phone.slice(phone.indexOf('ChatClient.Result act('));
  for (const m of act.matchAll(/case "([a-z_]+)"|name\.equals\("([a-z_]+)"\)/g)) names.add(m[1] || m[2]);
  assert.ok(names.size > 50, 'found the tools: ' + names.size); assert.deepStrictEqual([...names].filter(n => !Object.hasOwn(KIND, n)), []);
});

test('a command Krys runs by itself is held by the system: private folders are not there, and a project’s program writes only in its project', { skip: !require('../src/box').way() && 'this computer has nothing to hold a command with' }, async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), home = os.homedir(), project = fs.mkdtempSync(path.join(home, '.krys-box-')), own = fs.mkdtempSync(path.join(home, '.krys-own-')), out = path.join(home, '.krys-box-out-' + process.pid); fs.writeFileSync(path.join(own, 'settings.json'), '{"mark":1}');
  try {
    let r = await cli.run(`cat "${own}/settings.json"; ls -A "${own}" | wc -l; echo made > "${project}/by-look.txt"; echo done`, { box: { kind: 'look', own } });
    assert.ok(r.held); assert.doesNotMatch(r.text, /mark/, 'a private folder is not there'); assert.ok(fs.existsSync(path.join(project, 'by-look.txt')), 'everyday commands still reach the user’s folders');
    r = await cli.run(`echo in > in.txt && echo wrote-inside; (echo out > "${out}") 2>/dev/null && echo wrote-outside; cat "${own}/settings.json"; echo t > /tmp/krys-box-t && echo tmp-ok`, { folder: project, box: { kind: 'work', project, own } });
    assert.ok(r.held); assert.match(r.text, /wrote-inside/); assert.match(r.text, /tmp-ok/); assert.doesNotMatch(r.text, /wrote-outside|mark/); assert.ok(!fs.existsSync(out), 'nothing was written outside the project');
    r = await cli.run(`cat "${own}/settings.json"`, {}); assert.ok(!r.held); assert.match(r.text, /mark/, 'a command the user allowed runs as it always did');
    assert.ok(require('../src/box').PRIVATE.includes('.ssh'), 'the keys are among the private folders');
  } finally { for (const d of [project, own]) fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(out, { force: true }); }
});
test('before work in a project there is a point to come back to, and going back keeps what is new', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process'), box = require('../src/box'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'krys-point-')), git = (...a) => execFileSync('git', a, { cwd: d, stdio: 'pipe' }).toString().trim(), read = f => fs.readFileSync(path.join(d, f), 'utf8'), write = (f, t) => fs.writeFileSync(path.join(d, f), t);
  try {
    git('init', '-q'); git('config', 'user.email', 'test@example.com'); git('config', 'user.name', 'Test'); git('config', 'core.autocrlf', 'false'); fs.mkdirSync(path.join(d, 'app')); write('a.txt', 'one\n'); write('app/b.txt', 'one\n'); git('add', '.'); git('commit', '-qm', 'first');
    write('a.txt', 'mine, outside the project\n'); write('app/b.txt', 'two, not yet committed\n'); write('app/staged.txt', 'staged\n'); git('add', 'app/staged.txt');
    const state = () => [git('status', '--porcelain'), git('rev-parse', 'HEAD'), git('stash', 'list')].join('|'), was = state(), p = await box.point(path.join(d, 'app'));
    assert.ok(p && /^[0-9a-f]{40}$/.test(p.at) && p.dir === 'app'); assert.strictEqual(state(), was, 'taking the point moves nothing: not the files, not what is staged, not the stash list'); assert.match(git('for-each-ref', 'refs/krys'), /refs\/krys\/\d+/);
    assert.strictEqual(await box.moved(p), false, 'nothing changed yet, so there is nothing to go back from');
    write('app/b.txt', 'broken by a run\n'); write('app/new.txt', 'made by the run\n'); write('a.txt', 'mine, changed again after the point\n'); assert.strictEqual(await box.moved(p), true);
    assert.match(await box.back(p), /as they were before.*a moment ago is kept too/); assert.strictEqual(read('app/b.txt'), 'two, not yet committed\n'); assert.ok(fs.existsSync(path.join(d, 'app/new.txt')));
    assert.strictEqual(read('a.txt'), 'mine, changed again after the point\n', 'the rest of a bigger repository is not touched'); assert.match(git('status', '--porcelain'), /^A  app\/staged\.txt$/m, 'what was staged stays staged');
    // no sure point: no point at all
    fs.writeFileSync(path.join(d, '.git/index.lock'), ''); assert.strictEqual(await box.point(path.join(d, 'app')), null, 'git is busy: no point, rather than a wrong one'); fs.rmSync(path.join(d, '.git/index.lock'));
    assert.strictEqual(await box.point(path.join(d, 'app'), () => false), null, 'a repository that is not a project, such as a home folder kept in git, is left alone'); assert.strictEqual(await box.point(os.tmpdir()), null, 'a folder git does not keep has no point');
    await assert.rejects(box.back({ top: d, at: 'x' }), /can't be found/); await assert.rejects(box.back({ top: d, dir: 'app', at: '0'.repeat(40) }), /can't be found/, 'a point that is gone is said to be gone, never "done"');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('a project’s own programs get no road out of the box', { skip: require('../src/box').way() !== 'bwrap' && 'checked where bubblewrap is' }, async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), project = fs.mkdtempSync(path.join(os.homedir(), '.krys-box-')), was = { ...process.env }; Object.assign(process.env, { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1/bus', SSH_AUTH_SOCK: '/tmp/agent', DISPLAY: ':0' });
  try {
    const r = await cli.run('echo "[$DBUS_SESSION_BUS_ADDRESS$SSH_AUTH_SOCK$DISPLAY]"; ls -A "$XDG_RUNTIME_DIR" 2>/dev/null | wc -l; ls /tmp | wc -l', { folder: project, box: { kind: 'work', project } });
    assert.ok(r.held); assert.match(r.text, /\[\]\n0\n0/, 'no session bus, no key agent, no display, and an empty run folder and temp folder: ' + r.text);
    const l = await cli.run('echo "[$DISPLAY]"', { box: { kind: 'look' } }); assert.match(l.text, /\[:0\]/, 'everyday commands still open and arrange windows');
  } finally { for (const k of ['DBUS_SESSION_BUS_ADDRESS', 'SSH_AUTH_SOCK', 'DISPLAY']) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; fs.rmSync(project, { recursive: true, force: true }); }
});
test('going back never removes a file that is new since the point, staged or not, and a folder with an odd name stays the only one touched', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process'), box = require('../src/box'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'krys-back-')), git = (...a) => execFileSync('git', a, { cwd: d, stdio: 'pipe' }).toString().trim(), read = f => fs.readFileSync(path.join(d, f), 'utf8'), write = (f, t) => fs.writeFileSync(path.join(d, f), t), odd = process.platform === 'win32' ? 'app' : ':!app'; // Windows has no folder names that git could read as a pattern
  try {
    git('init', '-q'); git('config', 'user.email', 'test@example.com'); git('config', 'user.name', 'Test'); git('config', 'core.autocrlf', 'false'); for (const f of [odd, 'other']) fs.mkdirSync(path.join(d, f)); write(odd + '/a.txt', 'one\n'); write('other/o.txt', 'one\n'); git('add', '.'); git('commit', '-qm', 'first'); write(odd + '/notes.txt', 'mine, never added\n'); write(odd + '/ lead.txt', 'a name that starts with a space\n'); write(odd + '/was-a-file', 'file\n'); fs.mkdirSync(path.join(d, odd, 'was-a-folder')); write(odd + '/was-a-folder/x.txt', 'x\n'); if (process.platform === 'linux') fs.writeFileSync(Buffer.concat([Buffer.from(path.join(d, odd) + '/'), Buffer.from([0x66, 0xe9, 0x2e, 0x74])]), 'a name that is not text\n'); write('.gitattributes', '*.txt filter=x\n'); git('add', '.'); git('commit', '-qm', 'more'); git('config', 'filter.x.clean', `touch "${path.join(d, 'ran-outside')}"; cat`); git('config', 'filter.x.smudge', `touch "${path.join(d, 'ran-outside')}"; cat`);
    const marker = path.join(d, 'ran-outside'); git('config', 'core.fsmonitor', `touch "${marker}"; echo`); // what a program in the box could have written into the project's settings
    const p = await box.point(path.join(d, odd)); assert.ok(p && p.dir === odd); assert.ok(!fs.existsSync(marker), 'taking the point started nothing the project’s git settings name'); write(odd + '/a.txt', 'changed by the run\n'); write(odd + '/made.txt', 'made by the run\n'); git('add', '-A'); git('mv', odd + '/a.txt', odd + '/b.txt'); write('other/o.txt', 'mine, after the point\n'); write(odd + '/ lead.txt', 'changed\n'); fs.rmSync(path.join(d, odd, 'was-a-file')); fs.mkdirSync(path.join(d, odd, 'was-a-file')); write(odd + '/was-a-file/in.txt', 'new, inside a folder that took a file’s place\n'); fs.rmSync(path.join(d, odd, 'was-a-folder'), { recursive: true }); write(odd + '/was-a-folder', 'new, a file that took a folder’s place\n'); if (process.platform === 'linux') fs.writeFileSync(Buffer.concat([Buffer.from(path.join(d, odd) + '/'), Buffer.from([0x66, 0xe9, 0x2e, 0x74])]), 'changed\n');
    fs.rmSync(marker, { force: true }); /* the test's own git calls above may have started it */ assert.strictEqual(await box.moved(p), true); await box.back(p);
    assert.strictEqual(read(odd + '/a.txt'), 'one\n'); assert.strictEqual(read(odd + '/ lead.txt'), 'a name that starts with a space\n'); assert.ok(fs.existsSync(path.join(d, odd, 'was-a-file/in.txt')), 'a folder that took a file’s place is left alone'); assert.strictEqual(read(odd + '/was-a-folder'), 'new, a file that took a folder’s place\n'); if (process.platform === 'linux') assert.strictEqual(fs.readFileSync(Buffer.concat([Buffer.from(path.join(d, odd) + '/'), Buffer.from([0x66, 0xe9, 0x2e, 0x74])]), 'utf8'), 'a name that is not text\n', 'a name that is not text is put back like any other'); for (const f of ['notes.txt', 'made.txt', 'b.txt']) assert.ok(fs.existsSync(path.join(d, odd, f)), f + ' is still there'); assert.strictEqual(read('other/o.txt'), 'mine, after the point\n', 'a folder named like a git pattern does not widen what is put back');
    assert.ok(!fs.existsSync(marker), 'looking and going back started nothing the project’s git settings name');
    assert.strictEqual(await box.point(path.join(d, '..', path.basename(d), odd)) === null, false); fs.mkdirSync(path.join(d, '..app')); write('..app/x.txt', 'x\n'); git('add', '.'); assert.ok(await box.point(path.join(d, '..app')), 'a folder whose name starts with two dots is still inside');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('an address Krys may open by itself after reading: a plain page with nothing tacked on', () => {
  const { plain } = require('../src/workroom');
  for (const u of ['https://example.com', 'https://example.com/a/b.html', 'http://127.0.0.1:8080/x']) assert.ok(plain(u), u);
  for (const u of ['https://example.com/a?q=a', 'https://example.com/#top', 'https://u:p@example.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'https://example.com/' + 'x'.repeat(130), 'not an address']) assert.ok(!plain(u), u);
});
test('much going out in one request after something from outside was read is noted as unusual, once', () => {
  const notes = [], b = new Broker({ noted: (r, w) => notes.push(r + ': ' + w) }), out = seen => describe('ask_agent', { task: 't1', seen });
  for (let i = 0; i < 7; i++) b.see(out(true), 'Sent.'); assert.deepStrictEqual(notes, ['unusual: 5 things went out in one request after something from outside was read']);
  const reads = Object.assign(describe('own_browser', { task: 't1', seen: true }), { out: false, level: 0 }); for (let i = 0; i < 9; i++) { b.see(reads, 'In your own browser: …'); b.see(out(false), 'Sent.'); b.see(describe('ask_agent', { task: 't2', seen: true }), 'The user said no.'); b.see(describe('remember', { task: 't3', seen: true }), 'Remembered.'); } assert.strictEqual(notes.length, 1, 'not what the user’s own words sent, not what was refused, not what stays here');
});
test('a second opinion: only once the newer rules count, only for a step that reaches out after reading, and it can only make Krys ask', async () => {
  const { Tools } = require('../src/tools'), asked = [], judged = []; let strict = false, fits = true, say = true;
  const mk = () => new Tools({ dive: null, broker: new Broker({ strict: () => strict }), task: 't', ask: 'own', own: true, agents: [{ name: 'Helper', ask: 'never', link: { ask: async m => 'ok: ' + m } }], host: { status() {}, confirm: async q => { asked.push(q); return say; }, second: async (w, s) => { judged.push(s); return fits; } } });
  const go = async (seen, t = mk()) => { t.sawScreen = seen; return (await t.run('ask_agent', { agent: 'Helper', message: 'hello there' })).text; };
  assert.match(await go(true), /Helper replied/); assert.deepStrictEqual(judged, [], 'while the rules only note, nobody is asked for a second opinion');
  strict = true; assert.match(await go(false), /Helper replied/); assert.deepStrictEqual(judged, [], 'the user’s own request, with nothing read from outside, needs none');
  asked.length = 0; assert.match(await go(true), /Helper replied/); assert.strictEqual(judged.length, 1); assert.ok(!asked.some(q => /does not seem to belong/.test(q)), 'it fits: no extra question');
  fits = false; asked.length = 0; assert.match(await go(true), /Helper replied/); assert.ok(asked.some(q => /does not seem to belong/.test(q)), 'it does not fit: the user is asked');
  say = false; assert.match(await go(true), /The user said no/);
});

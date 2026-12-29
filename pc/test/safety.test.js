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

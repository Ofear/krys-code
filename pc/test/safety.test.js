'use strict';
const test = require('node:test'), assert = require('node:assert'), cli = require('../src/cli');

test('a command gets the system and the tools, never a token that happens to be set', async () => {
  const env = cli.cleanEnv({ PATH: '/bin', HOME: '/home/u', LANG: 'he_IL.UTF-8', XDG_RUNTIME_DIR: '/run/user/1', JAVA_HOME: '/jdk', OPENAI_API_KEY: 'sk-x', GH_TOKEN: 'ghp_x', AWS_SECRET_ACCESS_KEY: 'x', KRYS_DOOR: 'x', ELECTRON_RUN_AS_NODE: '1', npm_config__authToken: 'x' });
  assert.deepStrictEqual(Object.keys(env).sort(), ['HOME', 'JAVA_HOME', 'LANG', 'PATH', 'XDG_RUNTIME_DIR']);
  if (process.platform === 'win32') return;
  process.env.KRYS_TEST_TOKEN = 'sk-secret'; process.env.KRYS_DOOR = 'door';
  try { const r = await cli.run('echo "[$KRYS_TEST_TOKEN$KRYS_DOOR]"; echo "home=$HOME"'); assert.match(r.text, /\[\]/); assert.match(r.text, /home=\//); } finally { delete process.env.KRYS_TEST_TOKEN; delete process.env.KRYS_DOOR; }
});

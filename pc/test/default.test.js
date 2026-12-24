// The address the real app uses when nobody gives one: tests that always bring their own never notice it missing.
const test = require('node:test'), A = require('node:assert/strict'), Module = require('node:module');
test('a live line without an address goes to OpenAI', () => {
  let at = ''; const real = Module._load; class Fake { constructor(u) { at = u; } on() {} send() {} close() {} } Module._load = function (n, ...r) { return n === 'ws' ? Fake : real.call(this, n, ...r); };
  try { delete require.cache[require.resolve('../src/live')]; const { LiveTalk } = require('../src/live'); new LiveTalk({ key: 'k', voice: 'v', url: undefined, quiet: undefined }); } finally { Module._load = real; } A.equal(at, 'wss://api.openai.com/v1/live/sessions');
});

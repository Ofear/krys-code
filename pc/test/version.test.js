'use strict';
const test = require('node:test'), A = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { NEWS, aboutVersion } = require('../src/version');
const root = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), version = require('../package.json').version;
test('version: the newest entry is this version, on every device', () => {
  A.equal(NEWS[0][0], version); A.match(read('android/app/build.gradle'), new RegExp(`versionName '${version.replace(/\./g, '\\.')}'`)); A.match(read('ci/notes.md'), new RegExp(`^Krys ${version.replace(/\./g, '\\.')}\r?\n`));
});
test('version: the phone and the computer show the same settings page and news', () => { for (const f of ['news.json', 'settings.js']) A.equal(read('android/app/src/main/assets/ui/' + f), read('pc/ui/' + f), f); });
test('version: Krys is told its version and what changed, apart from the AI model', () => {
  const t = aboutVersion(version); A.ok(t.includes(`You are the app Krys, version ${version}`)); for (const x of NEWS[0][2]) A.ok(t.includes(x), x); A.match(t, /don't search the web/); A.match(t, /unless they name the model/); A.ok(!t.includes(NEWS[3][1] + '): ' + NEWS[3][2][0]), 'older ones are left out'); A.ok(t.length < 2600, 'and it stays short: ' + t.length);
});

test('version: the phone’s pages use nothing an older built-in browser lacks', () => {
  const dir = path.join(__dirname, '../../android/app/src/main/assets/ui'); for (const f of fs.readdirSync(dir).filter(f => /\.(?:js|html)$/.test(f)))
    A.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^if \(![^\n]*\n/gm, ''), /\.at\(-?\d|\?\?=|\|\|=|&&=|\.findLast\(|\.toSorted\(|structuredClone\(|Object\.hasOwn\(|Object\.groupBy\(/, f + ': Android 8 to 11 can come with a built-in browser from 2020');
});

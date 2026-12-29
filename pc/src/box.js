'use strict';
/** Where a command runs. One the user has just read and allowed runs as it always did. One that Krys runs by itself runs with less in reach: the private folders are not there, and a project's own programs can write only in the project.
 *  The system does the holding back (bubblewrap on Linux, sandbox-exec on a Mac), not a reading of the command. Where neither is there, the command runs as before and that is said. */
const { execFile, execFileSync } = require('node:child_process'), os = require('node:os'), fs = require('node:fs'), path = require('node:path');
/** Keys, logins and saved passwords. */
const PRIVATE = ['.ssh', '.gnupg', '.aws', '.kube', '.azure', '.netrc', '.npmrc', '.pypirc', '.git-credentials', '.password-store', '.docker/config.json', '.config/gh', '.config/gcloud', '.config/google-chrome', '.config/chromium', '.config/BraveSoftware', '.config/microsoft-edge', '.mozilla', '.local/share/keyrings', 'Library/Keychains', 'Library/Application Support/Google/Chrome', 'Library/Application Support/Firefox', 'Library/Cookies'];
/** What builds and tests keep between runs. */
const CACHES = ['.cache', '.npm', '.gradle', '.m2', '.cargo', '.rustup', '.pnpm-store', '.local/share/pnpm', 'go/pkg', 'Library/Caches'];
const real = p => { try { return fs.realpathSync(p); } catch { return ''; } }, here = l => [...new Set(l.map(p => real(path.resolve(os.homedir(), p))).filter(Boolean))];
let can; // null: not looked yet
/** Which way of holding back works on this computer: 'bwrap', 'sandbox-exec' or ''. */
function way() {
  if (can !== undefined) return can; const tryIt = (f, a) => { try { execFileSync(f, a, { stdio: 'ignore', timeout: 5000 }); return true; } catch { return false; } };
  return can = process.platform === 'linux' && tryIt('bwrap', ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '/bin/true']) ? 'bwrap' : process.platform === 'darwin' && tryIt('sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true']) ? 'sandbox-exec' : '';
}
/** kind: 'look' for everyday commands, 'work' for a project's own programs. project: its folder. own: Krys' own folder. Returns { file, args } to start instead of the shell, or null where nothing can hold it. */
function wrap(command, { kind, project = '', own = '', cwd = os.homedir() }) {
  const w = way(); if (!w) return null; const hide = here([...PRIVATE, own].filter(Boolean)).filter(p => p !== real(project) && !real(project).startsWith(p + path.sep)), write = kind === 'work' ? here([project, ...CACHES]) : [];
  if (w === 'bwrap') {
    const base = kind === 'work' ? ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', ...write.flatMap(p => ['--bind', p, p])] : ['--bind', '/', '/', '--dev-bind', '/dev', '/dev', '--proc', '/proc'];
    return { file: 'bwrap', args: ['--die-with-parent', ...base, ...hide.flatMap(p => fs.statSync(p).isDirectory() ? ['--tmpfs', p] : ['--ro-bind', '/dev/null', p]), '--chdir', cwd, '/bin/bash', '-c', command] };
  }
  const q = p => '"' + p.replace(/["\\]/g, '\\$&') + '"', sub = l => l.map(p => `(subpath ${q(p)})`).join(' ');
  const rules = ['(version 1)', '(allow default)', ...(kind === 'work' ? ['(deny file-write* (subpath "/"))', `(allow file-write* ${sub([...write, real('/tmp'), real(os.tmpdir()), '/private/var/folders', '/dev'].filter(Boolean))})`] : []), ...(hide.length ? [`(deny file-read* file-write* ${sub(hide)})`] : [])];
  return { file: 'sandbox-exec', args: ['-p', rules.join('\n'), '/bin/bash', '-c', command] };
}
const git = (cwd, ...a) => new Promise(r => execFile('git', a, { cwd, timeout: 20000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out) => r(e ? '' : String(out).trim())));
/** Before work in a project that git keeps: a point to come back to. It moves nothing; it only remembers how the kept files are now. Returns { top, at } or null. */
async function point(folder) {
  const top = folder && await git(folder, 'rev-parse', '--show-toplevel'); if (!top) return null;
  const at = await git(top, 'stash', 'create') || await git(top, 'rev-parse', 'HEAD'); if (!/^[0-9a-f]{40}$/.test(at)) return null;
  await git(top, 'update-ref', 'refs/krys/' + Date.now(), at); const old = (await git(top, 'for-each-ref', '--sort=-refname', '--format=%(refname)', 'refs/krys')).split('\n').filter(Boolean).slice(20); for (const r of old) await git(top, 'update-ref', '-d', r);
  return { top, at };
}
/** The kept files as they were at that point. What was made since stays, so nothing new is lost. */
async function back({ top, at }) { if (!/^[0-9a-f]{40}$/.test(String(at)) || !real(top)) return "That point can't be found any more."; await git(top, 'checkout', at, '--', '.'); return 'The files git keeps there are as they were before. New files made since are still there.'; }
module.exports = { wrap, way, point, back, PRIVATE };

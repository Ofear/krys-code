'use strict';
/** Where a command runs. One the user has just read and allowed runs as it always did. One that Krys runs by itself runs with less in reach: the private folders are not there, and a project's own programs can write only in the project.
 *  The system does the holding back (bubblewrap on Linux, sandbox-exec on a Mac), not a reading of the command. Where neither is there, the command runs as before and that is said. */
const { execFile, execFileSync } = require('node:child_process'), os = require('node:os'), fs = require('node:fs'), path = require('node:path');
/** Keys, logins and saved passwords. */
const PRIVATE = ['.ssh', '.gnupg', '.aws', '.kube', '.azure', '.netrc', '.npmrc', '.pypirc', '.git-credentials', '.password-store', '.docker/config.json', '.config/gh', '.config/gcloud', '.config/google-chrome', '.config/chromium', '.config/BraveSoftware', '.config/microsoft-edge', '.mozilla', '.local/share/keyrings', 'Library/Keychains', 'Library/Application Support/Google/Chrome', 'Library/Application Support/Firefox', 'Library/Cookies'];
/** What builds and tests keep between runs. */
const CACHES = ['.cache', '.npm/_cacache', '.npm/_logs', '.gradle/caches', '.gradle/daemon', '.gradle/native', '.m2/repository', '.cargo/registry', '.cargo/git', '.pnpm-store', '.local/share/pnpm/store', 'go/pkg', 'Library/Caches'];
/** The system's own name for a place: on Windows a folder has a short and a long name, and git gives the long one. */
const real = p => { try { return fs.realpathSync.native(p); } catch { return ''; } }, here = l => [...new Set(l.map(p => real(path.resolve(os.homedir(), p))).filter(Boolean))];
let can; // null: not looked yet
/** Which way of holding back works on this computer: 'bwrap', 'sandbox-exec' or ''. */
function way() {
  if (can !== undefined) return can; const tryIt = (f, a) => { try { execFileSync(f, a, { stdio: 'ignore', timeout: 5000 }); return true; } catch { return false; } };
  return can = process.platform === 'linux' && tryIt('bwrap', ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '/bin/true']) ? 'bwrap' : process.platform === 'darwin' && tryIt('sandbox-exec', ['-p', '(version 1)(allow default)', '/usr/bin/true']) ? 'sandbox-exec' : '';
}
/** What a project's own programs don't get to know: the roads that lead out of the box. */
const ROADS = ['DBUS_SESSION_BUS_ADDRESS', 'SSH_AUTH_SOCK', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY'];
/** kind: 'look' for everyday commands, 'work' for a project's own programs. project: its folder. own: Krys' own folder. Returns { file, args } to start instead of the shell, or null where nothing can hold it. */
function wrap(command, { kind, project = '', own = '', cwd = os.homedir() }) {
  const w = way(); if (!w) return null; const hide = here([...PRIVATE, own].filter(Boolean)).filter(p => p !== real(project) && !real(project).startsWith(p + path.sep)), write = kind === 'work' ? here([project, ...CACHES]) : [];
  if (w === 'bwrap') {
    const run = real(process.env.XDG_RUNTIME_DIR || ''), base = kind === 'work' ? ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', ...(run ? ['--tmpfs', run] : []), ...write.flatMap(p => ['--bind', p, p])] : ['--bind', '/', '/', '--dev-bind', '/dev', '/dev', '--proc', '/proc'];
    return { file: 'bwrap', args: ['--die-with-parent', ...base, ...hide.flatMap(p => fs.statSync(p).isDirectory() ? ['--tmpfs', p] : ['--ro-bind', '/dev/null', p]), '--chdir', cwd, '/bin/bash', '-c', command] };
  }
  const q = p => '"' + p.replace(/["\\]/g, '\\$&') + '"', sub = l => l.map(p => `(subpath ${q(p)})`).join(' ');
  const rules = ['(version 1)', '(allow default)', ...(kind === 'work' ? ['(deny file-write* (subpath "/"))', `(allow file-write* ${sub([...write, real('/tmp'), real(os.tmpdir()), '/private/var/folders', '/dev'].filter(Boolean))})`] : []), ...(hide.length ? [`(deny file-read* file-write* ${sub(hide)})`] : [])];
  return { file: 'sandbox-exec', args: ['-p', rules.join('\n'), '/bin/bash', '-c', command] };
}
/** What git printed, or null when it failed: "nothing" and "failed" are never taken for each other. */
const SAFE = ['--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.pager=cat'], quiet = () => ({ ...require('./mcp').cleanEnv(), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' });
const ask = (cwd, a, raw) => new Promise(r => execFile('git', a, { cwd, timeout: 20000, maxBuffer: 64 << 20, env: quiet() }, (e, out) => r(e ? null : raw ? String(out) : String(out).trim())));
/** Filters a project sets for itself are programs too. Krys' own calls go without them; the ones the user set for all their work, such as large-file storage, stay. */
async function unfiltered(cwd) { const l = await ask(cwd, [...SAFE, 'config', '--local', '--name-only', '--get-regexp', '^filter\\..*\\.(clean|smudge|process)$']); return (l || '').split('\n').filter(Boolean).flatMap(n => ['-c', n + '=']).concat((l || '').split('\n').filter(Boolean).map(n => n.replace(/\.[a-z]+$/, '.required')).flatMap(n => ['-c', n + '=false'])); }
const git = async (cwd, ...a) => ask(cwd, [...SAFE, ...await unfiltered(cwd), ...a]), names = async (cwd, ...a) => ask(cwd, [...SAFE, ...a], true);
/** Before work in a project that git keeps: a point to come back to. It moves nothing; it only remembers how the kept files of this folder are now.
 *  fits(top): is the whole repository a project, and not a home folder that happens to be kept in git? Returns { top, dir, at } or null when no sure point can be taken. */
async function point(folder, fits = () => true) {
  const top = folder && await git(folder, 'rev-parse', '--show-toplevel'); if (!top || !fits(top)) return null; const dir = path.relative(real(top), real(folder)) || '.'; if (dir === '..' || dir.startsWith('..' + path.sep) || path.isAbsolute(dir)) return null;
  const changed = await git(top, 'status', '--porcelain', '--untracked-files=no'); if (changed === null || /^(?:U.|.U|AA|DD) /m.test(changed)) return null; // unreadable, or in the middle of a merge: no point is better than a wrong one
  const at = changed ? await git(top, 'stash', 'create') : await git(top, 'rev-parse', 'HEAD'); if (!/^[0-9a-f]{40}$/.test(at || '')) return null;
  if (await git(top, 'update-ref', `refs/krys/${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, at) === null) return null; const old = (await git(top, 'for-each-ref', '--sort=-refname', '--format=%(refname)', 'refs/krys') || '').split('\n').filter(Boolean).slice(20); for (const r of old) await git(top, 'update-ref', '-d', r);
  return { top, dir, at };
}
/** Are the kept files of that folder different now from how they were at the point? Unknown counts as yes. */
const moved = async ({ top, dir = '.', at }) => { const off = await unfiltered(top); return new Promise(r => execFile('git', [...SAFE, ...off, 'diff', '--quiet', '--no-ext-diff', at, '--', dir], { cwd: top, timeout: 20000, env: quiet() }, e => r(!!e))); };
/** The kept files of that folder as they were at that point. What was made since stays, the rest of a bigger repository is not touched, and what is staged stays staged.
 *  How things were just before going back is kept as a point of its own, so going back can itself be taken back by hand. It throws when it could not be done. */
async function back({ top, dir = '.', at }) {
  if (!/^[0-9a-f]{40}$/.test(String(at)) || !real(top) || await git(top, 'cat-file', '-e', at + '^{commit}') === null) throw new Error("that point can't be found any more.");
  const now = await point(path.join(top, dir)), kept = await names(top, 'ls-tree', '-r', '-z', '--name-only', at, '--', dir); if (kept === null) throw new Error('git could not read that point. Nothing was changed.');
  // Only the files that were there at the point are put back. A file that is new since then is left alone, staged or not, and so is a folder that now stands where a file was.
  const isDir = f => { try { return fs.lstatSync(path.join(top, f)).isDirectory(); } catch { return false; } }, files = kept.split('\0').filter(f => f && !isDir(f)), groups = [[]]; let size = 0;
  for (const f of files) { if (groups.at(-1).length >= 200 || size + f.length > 6000) { groups.push([]); size = 0; } groups.at(-1).push(f); size += f.length + 3; }
  for (const [i, g] of groups.entries()) if (g.length && await git(top, 'restore', '--source=' + at, '--worktree', '--', ...g) === null) throw new Error(`git could not put ${i ? 'all' : 'the'} files back${i ? '; some are back, some are not' : ''}.${now ? ` How they were a moment ago is kept as ${now.at.slice(0, 10)}.` : ''}`);
  return `The files git keeps there are as they were before. New files made since are still there.${now ? ` How they were a moment ago is kept too, as ${now.at.slice(0, 10)}.` : ''}`;
}
module.exports = { wrap, way, point, moved, back, PRIVATE, ROADS };

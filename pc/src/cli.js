'use strict';
/** Any command the user agrees to. The exact text is always shown first, unless it plainly only reads. */
const { spawn } = require('node:child_process'), os = require('node:os'), fs = require('node:fs'), path = require('node:path'), { fullPath, cleanEnv } = require('./mcp'); const WIN = process.platform === 'win32';
const READS = /^(?:ls|pwd|whoami|uname|df|du|free|uptime|which|ps|hostname|id|lsblk|nproc|git (?:status|log|diff --stat))(?: [\w./~=:@%+,-]+)*$/, PRIVATE = /\.(?:ssh|gnupg|aws|kube|netrc|env)|secret|token|credential|passw|--output|--ext-diff/i;
const HARSH = [[/\brm\s+(-\w*\s+)*-?\w*[rf]|\b(mkfs|dd|shred|wipefs)\b|Remove-Item|\bdel\b|\brmdir\b|git\s+(clean|reset\s+--hard|push\s+.*-f)/i, 'This can delete things for good.'], [/\b(sudo|pkexec|doas|runas)\b/i, 'This runs as administrator.'], [/(curl|wget|iwr|Invoke-WebRequest).*\|\s*(ba|z)?(sh|iex)|\biex\b/i, 'This runs a program straight from the internet.'], [/\b(curl|wget|scp|rsync|ssh|nc)\b/i, 'This can send data out.']];
/** Commands Krys may run by itself when it works on its own: looking around, opening and arranging things, and everyday project work. A list of what is fine, because a list of what isn't always has holes.
 *  These are harmless with anything after them. */
const FINE = new Set('ls pwd whoami uname df du free uptime which type id lsblk nproc cal echo cat head tail wc cut tr grep egrep fgrep stat basename dirname realpath readlink diff cmp md5sum sha256sum column seq sleep true wpctl notify-send mkdir touch pgrep pidof lscpu lsusb sensors acpi sw_vers pbpaste'.split(' '));
const has = (a, re) => re.test(a), PROGRAM = /\.(?:command|tool|terminal|workflow|scpt|app|desktop|jar|run|webloc|inetloc|url|appimage|sh|bash|py|pl|rb|js|exe|deb|rpm|pkg|dmg)$/i;
/** One document or folder, never a link or a file that is itself a program. */
const opens = a => has(a, /^[^-\s*?[:][^\s*?[:]*$/) && !PROGRAM.test(a.replace(/[./]+$/, ''));
/** A test file inside the project. */
const TEST = '(?!/|~|H(?:/|$)|\\S*\\.\\.)(?=\\S*(?:test|spec))[^-\\s]\\S*';
/** Looking at this screen, not at one on another computer. */
const screen = a => !has(a, /(?:^|\s)-(?:d|set|remove)/);
/** These are fine only with what is named here. Each rule gets everything after the program's name. */
const ARGS = {
  // looking
  hostname: a => !a,
  printf: a => a[0] !== '-',
  date: a => !has(a, /^\d|(?:^|\s)(?:-[uR]*s|--s)/),
  ps: a => has(' ' + a, /^ ?$|^(?: (?:[auxwfjl]+|-[aAdefFlwjHLTy]+|-[aAdefFlwy]*[oCuUpgt] [^-\s]\S*|--sort=\S+|--no-headers|--forest))+$/), // a bare e would print every program's environment
  find: a => !has(a, /-(?:exec|execdir|delete|ok|okdir|fprint\w*|fls)\b/),
  file: a => !has(a, /(?:^|\s)(?:-\w*C|--c)/),
  tree: a => !has(a, /(?:^|\s)-\w*[oR]/),
  rg: a => !has(a, /--(?:pre|hostname)/),
  sort: a => !has(a, /(?:^|\s)(?:-\w*o|--o|--co)/),
  uniq: a => has(a, /^(?:-[a-zA-Z]+\s?)*(?:[^-\s*?[][^\s*?[]*)?$/), // a second name would be written to
  jq: a => !has(a, /env/i),
  sed: a => has(a, /^-n \d+(?:,\d+)?p(?: [^-\s]\S*)*$/),
  command: a => has(a, /^-v [\w.-]+$/),
  dpkg: a => has(a, /^-[lLsS](?: [^-\s]\S*)*$/),
  apt: a => has(a, /^list(?: --installed| --upgradable)?$/),
  snap: a => a === 'list',
  flatpak: a => has(a, /^list(?: --app)?$/),
  gsettings: a => has(a, /^(?:get|list-keys|list-schemas)\b/),
  systemctl: a => has(a, /^(?:--user )?(?:status|list-units|list-timers|is-active|is-enabled)(?: (?:--no-pager|--all|--failed|--quiet|--type=\w+|-l|-n \d+|[\w@.][\w@.:-]*))*$/),
  docker: a => has(a, /^(?:ps|images|logs|stats --no-stream|version)\b/),
  nmcli: a => has(a, /^(?:$|general status|device status|device wifi list|connection show$)/),
  ip: a => has(a, /^(?:-br )?(?:a|addr|address|route|link)(?: show)?$/),
  java: a => has(a, /^--?version$/),
  lspci: a => !has(a, /(?:^|\s)-\w*[qO]/), // these two ask the network
  xprop: screen, xwininfo: screen, xdpyinfo: screen,
  // opening and arranging
  cd: a => !has(a, /[*?[]/),
  open: opens, 'xdg-open': opens, nautilus: a => !a || opens(a),
  'gtk-launch': a => has(a, /^[\w.][\w.-]*$/),
  playerctl: a => !has(a, /\bopen\b/),
  wmctrl: a => !has(a, /(?:^|\s)-\w*c/),
  xrandr: a => has(a, /^(?:-q|--query|--current|--listmonitors)?$/),
  pactl: a => has(a, /^(?:list|info|get-|set-sink-volume|set-sink-mute)/) && !has(a, /(?:^|\s)-(?:\w*s|-s)/),
  // everyday project work
  npm: a => !OUTWARD.test(a) && has(a, /^(?:test|run \w[\w:.-]*|ls(?: (?:-g|--depth=\d+|\w[\w/.-]*))*|outdated|-v|--version)$/),
  pnpm: a => !OUTWARD.test(a) && has(a, /^(?:test|run \w[\w:.-]*|-v|--version)$/),
  yarn: a => !OUTWARD.test(a) && has(a, /^(?:test|run \w[\w:.-]*|-v|--version)$/),
  node: a => has(a, new RegExp(`^(?:-v|--version|--test(?: ${TEST})*)$`, 'i')),
  python3: a => has(a, new RegExp(`^(?:-V|--version|-m (?:unittest|pytest)(?: (?:-[vqx]+|${TEST}))*)$`, 'i')),
  git: a => GIT.some(re => re.test(a)) && !has(a, /(?:^|\s)--(?:exec|up|ou|ext|config)/),
};
const NAME = '\\w[\\w./-]*', GIT = [
  /^(?:status|log|diff|show|rev-parse|ls-files|blame|stash list)(?: |$)/, /^remote(?: -v)?$/, /^add(?: (?:-A|-u|--all|[^-\s]\S*))+$/,
  /^commit(?: (?:-m \S+|-am \S+|-a|-s|--all))+$/, /^branch(?: -(?:[arv]+|-show-current|-list|-all|-merged|-no-merged))*$/, new RegExp(`^branch (?:--contains )?${NAME}(?: ${NAME})?$`),
  new RegExp(`^(?:switch|switch -c|switch --detach|checkout -b) ${NAME}(?: ${NAME})?$`), new RegExp(`^(?:fetch|pull)(?: (?:--all|--prune|-p|--tags|--rebase|--ff-only|--no-edit|${NAME}))*$`),
];
/** Private things, web addresses, and what running programs were started with. */
const SECRET = /history|cookie|\bkey|wallet|keyring|\/etc\/shadow|\benviron\b|(?:^|[\s/=])proc(?!\/(?:cpuinfo|meminfo|loadavg|uptime|version)\b)(?:\/|\s|$)|:\/\/|\bfd\b|\bhosts\.yml|\.(?:npmrc|pgpass|pypirc|docker|mozilla|pem|p12)\b|\bid_(?:rsa|dsa|ecdsa|ed25519)/i;
const hidden = c => PRIVATE.test(c) || SECRET.test(c), GLOBBED = /(?:^|[\s/])\.[^\s/]*[*?[]|[*?[][^\s/]*\/[^\s]/; // a pattern such as ~/.s*h/x would reach what is named above
/** The command with its quotes resolved from left to right, as the shell reads them: an option in quotes is still seen as one, and spaces and signs in them become _. Null when the shell would still work something out in there. */
function unquote(c) {
  let ok = true; const s = c.replace(/'([^']*)'|"([^"]*)"/g, (_, one, two, at) => {
    if (c[at - 1] === '$') ok = false; // $'…' has codes of its own
    if (two !== undefined) { two = two.replace(/\$(?:HOME|USER|PWD)\b/g, 'H'); if (/[$`]|\\(?![nt])/.test(two)) ok = false; }
    return (one ?? two).replace(/[^\w./:@%+,~=-]/g, '_');
  });
  return ok ? s : null;
}
/** A file or a folder of the project the command runs in, never somewhere else. */
const INSIDE = '(?!\\S*\\.\\.)[\\w][\\w./@-]*', WORDS = '(?: [\\w./:@%+,=-]+)*', OUTWARD = /install|deploy|publish|release|upload|push|login|logout|destroy|prune|clean|remove|delete|drop|reset|wipe|erase|purge|flush|migrat|send|pay|purchas|\bbuy|order|transfer|donat|charge|refund/i;
/** Never covered by any earlier yes: what deletes, installs, publishes, sends or changes things beyond the project. */
const weighty = c => OUTWARD.test(c) || /\s-D\b|--delete|-exec|--force|(?:^|[\s;|&(])(?:merge|mail|sendmail|mutt|crontab|p?kill\w*|chmod|chown|chattr|u?mount|systemctl|service|docker|podman|kubectl|helm|terraform|aws|gcloud|az|gh|glab|psql|mysql|sqlite3|mongo\w*|redis-cli|sudo|su|eval|exec|source|xargs|tee|mv|dd|ln|rm|rmdir|unlink|truncate|shred|trash\S*|gio|npx|pip3?|apt\w*|dnf|snap|brew)(?:\s|$)|\bmerge\b|\bgit (?:checkout|restore|reset|clean|rebase)\b|>/.test(c);
/** The folder project work may happen in, or '' for places that hold everything. */
function project(folder) {
  if (!folder) return ''; let f = path.resolve(os.homedir(), folder.replace(/^~(?=$|[\\/])/, os.homedir())); try { f = fs.realpathSync(f); } catch { return ''; }
  const home = fs.realpathSync(os.homedir()), all = [home, os.tmpdir(), '/tmp', '/var/tmp', '/dev/shm', ...['Downloads', 'Desktop', 'Documents', 'Public'].map(n => path.join(home, n))].map(real); return all.includes(f) || home.startsWith(f) || f === path.parse(f).root ? '' : f;
}
/** Running what belongs to a project: its programs, builds and checks. One yes covers these, because they are what working on a project is; they still never start without one. */
const WORK = {
  node: a => has(a, new RegExp(`^${INSIDE}\\.[cm]?js${WORDS}$`)), python3: a => has(a, new RegExp(`^${INSIDE}\\.py${WORDS}$`)), python: a => WORK.python3(a),
  npm: a => has(a, new RegExp(`^(?:test|run \\w[\\w:.-]*) --${WORDS}$`)),
  make: a => has(a, /^(?:-j\d* ?)?(?:\w[\w-]*)?$/), cargo: a => has(a, new RegExp(`^(?:build|test|check|clippy|fmt|run)${WORDS}$`)), go: a => has(a, new RegExp(`^(?:build|test|vet|fmt)${WORDS}$`)),
  gradle: a => has(a, /^(?:-q |--offline )*(?::?\w[\w:]*)(?: :?\w[\w:]*)*$/), './gradlew': a => WORK.gradle(a), mvn: a => has(a, /^(?:-q |-o )*(?:compile|test|package|verify)$/),
  tsc: a => has(a, /^(?:[\w./=-]+(?: |$))*$/), git: a => has(a, new RegExp(`^(?:stash(?: push)?|commit --amend --no-edit|mv ${INSIDE} ${INSIDE}|cherry-pick [0-9a-f]{7,40})$`)),
};
const isCalm = p => { const [w, ...a] = p.trim().split(/\s+/); return FINE.has(w) || Object.hasOwn(ARGS, w) && !a.some(x => /^[*?[]/.test(x)) && ARGS[w](a.join(' ')); };
const isWork = p => { const [w, ...a] = p.trim().split(/\s+/), rest = a.join(' '); return Object.hasOwn(WORK, w) && !OUTWARD.test(rest) && !a.some(x => /^(?:\/|~|H(?:\/|$))|[=:](?:\/|~|H\/)|\.\./.test(x)) && !/(?:^|\s)--?(?:eval|e|p|print|r|require|import|c|C|prefix|config)(?:[=\s]|$)/.test(rest) && WORK[w](rest); };
const calm = c => made(c, isCalm), work = c => !WIN && made(c, p => !/^\s*cd(?:\s|$)/.test(p) && (isCalm(p) || isWork(p)));
/** Everyday, but it runs what a project brings along, so a yes to looking around doesn't cover it. */
const programs = c => /(?:^|[;&|])\s*(?:npm|pnpm|yarn|node|python3?)\s/.test(c);
/** "cd ~/project && npm run build" is the second part, done in that folder. */
function within(c, folder) { const m = /^\s*cd\s+(?:"([^"$`\\]+)"|'([^'$]+)'|((?:~|\$HOME)?[\w./@+-]*))\s*&&\s*([^]+)$/.exec(c), to = m && (m[1] || m[2] || m[3]).replace(/^\$HOME(?=\/|$)/, '~'); return !to ? { c, folder } : { c: m[4], folder: /^(?:~|\/)/.test(to) ? to : path.join(real((folder || '~').replace(/^~(?=$|[\\/])/, os.homedir())), to) }; }
const real = f => { try { return fs.realpathSync(f); } catch { return f; } };
/** Reads the command as the shell does, and asks about each part of it. */
function made(c, fine) {
  c = c.trim(); if (!c || c.length > 600 || /#[^]*[\r\n]|[\r\n][^]*#/.test(c) || hidden(c)) return false;
  if (WIN) return fine === isCalm && /^(?:Get-(?!Credential|Clipboard|Content|History)[\w-]+|Test-Path|Start-Process(?= [\w.]+$))(?: [-\w.,*\\:'" ]*)?(?:\| *(?:Select|Sort|Format|Measure)-[\w-]+(?: [-\w.,*'" ]*)?)*$/i.test(c);
  let s = unquote(c); if (s === null || hidden(s) || GLOBBED.test(s)) return false;
  s = s.replace(/\s*(?:2>&1|[12]?>\s*\/dev\/null)(?![^\s;|&])/g, '').replace(/\$(?:HOME|USER)\b/g, 'H').replace(/(^|\s)\\[()](?=\s|$)/g, '$1_'); if (/[`$<>(){}\\'"\r\n]/.test(s)) return false; // $PWD without quotes can hold spaces, and so options
  // For ARGS no word may start with a pattern: a file can be named -delete.
  return s.split(/&&|\|\||[;|]/).every(p => !p.includes('&') && fine(p));
}
/** Krys' own settings and records, by the folder they really are in. No command of its own reads or changes them. */
function own(c, dir = '') {
  const flat = x => String(x).replace(/["'{}]/g, '').replace(/\\(?= )/g, '').replace(/\\/g, '/').replace(/\/(?:\.?\/)+/g, '/'), s = flat(c), h = os.homedir(), names = dir ? [dir, real(dir), dir.replace(h, '~'), dir.replace(h, '$HOME')].map(flat) : [];
  return names.some(n => { for (let at = n.length > 3 ? s.indexOf(n) : -1; at >= 0; at = s.indexOf(n, at + 1)) if (!/[\w-]/.test(s[at + n.length] || '')) return true; return false; }) || /(?:\.config|Application Support|AppData\/Roaming|APPDATA%?|XDG_CONFIG_HOME)\/(?:Krys|Companion)(?![\w.-])/i.test(s);
}
const reads = c => !WIN && READS.test(c.trim()) && calm(c), warning = c => HARSH.filter(h => h[0].test(c)).map(h => h[1]).join(' ');
/** box: { kind, project, own } for a command Krys runs by itself; without it the command runs as the user would run it. */
function run(command, { folder, signal, ms = 120000, box = null } = {}) {
  return fullPath().then(PATH => new Promise(done => {
    const env = { ...cleanEnv(), PATH, PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', NO_COLOR: '1' };
    const o = { cwd: folder ? folder.replace(/^~(?=$|[\\/])/, os.homedir()) : os.homedir(), env, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] };
    const held = box && !WIN ? require('./box').wrap(command, { ...box, cwd: o.cwd }) : null; if (held && box.kind === 'work') for (const k of require('./box').ROADS) delete env[k];
    const p = WIN ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], o) : held ? spawn(held.file, held.args, o) : spawn('/bin/bash', ['-c', command], o);
    let out = '', cut = 0, why = ''; const add = d => { out += d; if (out.length > 60000) { cut += out.length - 40000; out = out.slice(-40000); } }; p.stdout.on('data', add); p.stderr.on('data', add);
    const kill = w => { why = w; try { WIN ? spawn('taskkill', ['/pid', p.pid, '/t', '/f'], { windowsHide: true }) : process.kill(-p.pid, 'SIGKILL'); } catch { /* gone */ } }, t = setTimeout(() => kill(`Stopped after ${ms / 1000} seconds.`), ms), ab = () => kill('The user stopped it.'); signal?.addEventListener('abort', ab, { once: true });
    const end = code => { clearTimeout(t); signal?.removeEventListener('abort', ab); out = out.trim(); const long = out.length > 12000; done({ code, held: !!held, text: `${why || (code === 0 ? 'It finished with exit code 0.' : `It FAILED with exit code ${code}.`)} ${out ? `Output${long || cut ? ' (the end of it)' : ''}:\n${out.slice(-12000)}` : 'It printed nothing.'}` }); };
    p.on('error', e => { clearTimeout(t); done({ code: -1, text: 'It could not start: ' + e.message }); }); p.on('close', end);
  }));
}
module.exports = { calm, programs, work, within, weighty, project, run, reads, warning, cleanEnv, own };

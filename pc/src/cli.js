'use strict';
/** Any command the user agrees to. The exact text is always shown first, unless it plainly only reads. */
const { spawn } = require('node:child_process'), os = require('node:os'), { fullPath } = require('./mcp'); const WIN = process.platform === 'win32';
const READS = /^(?:ls|pwd|whoami|uname|df|du|free|uptime|which|ps|hostname|id|lsblk|nproc|git (?:status|log|diff --stat))(?: -{0,2}[\w./~=:@%+,-]+)*$/, PRIVATE = /\.(?:ssh|gnupg|aws|kube|netrc|env)|secret|token|credential|passw|--output|--ext-diff/i;
const HARSH = [[/\brm\s+(-\w*\s+)*-?\w*[rf]|\b(mkfs|dd|shred|wipefs)\b|Remove-Item|\bdel\b|\brmdir\b|git\s+(clean|reset\s+--hard|push\s+.*-f)/i, 'This can delete things for good.'], [/\b(sudo|pkexec|doas|runas)\b/i, 'This runs as administrator.'], [/(curl|wget|iwr|Invoke-WebRequest).*\|\s*(ba|z)?(sh|iex)|\biex\b/i, 'This runs a program straight from the internet.'], [/\b(curl|wget|scp|rsync|ssh|nc)\b/i, 'This can send data out.']];
/** Commands Krys may run by itself when it works on its own: looking around, opening and arranging things, and everyday project work. A list of what is fine, because a list of what isn't always has holes. */
const FINE = new Set('ls pwd whoami uname df du free uptime which type ps hostname id lsblk nproc date cal echo printf cat head tail wc sort uniq cut tr grep egrep fgrep rg stat file tree basename dirname realpath readlink diff cmp md5sum sha256sum column jq seq sleep true wmctrl xprop xwininfo xrandr xdpyinfo playerctl pactl wpctl gtk-launch notify-send nautilus xdg-open open mkdir touch pgrep pidof lscpu lsusb lspci sensors acpi sw_vers pbpaste'.split(' ')), ARGS = {
  find: a => !/-(?:exec|execdir|delete|ok|okdir|fprint|fprintf|fls)\b/.test(a), wmctrl: a => !/(?:^|\s)-\w*c/.test(a), git: a => /^(?:status|log|diff|show|fetch|pull|add|commit|rev-parse|ls-files|blame|remote(?: -v)?$|branch(?!.*\s-\w*[dDmM])|switch|checkout -b|stash list)\b/.test(a) && !/--(?:exec|upload-pack|output|ext-diff|force|config)|(?:^|\s)-c\s/.test(a), npm: a => /^(?:test|run [\w:.-]+$|ls|outdated|-v|--version)/.test(a), pnpm: a => /^(?:test|run [\w:.-]+$|-v|--version)/.test(a), yarn: a => /^(?:test|run [\w:.-]+$|-v|--version)/.test(a),
  node: a => /^(?:-v|--version)$/.test(a), python3: a => /^(?:-V|--version)$/.test(a), java: a => /^--?version$/.test(a), systemctl: a => /^(?:--user )?(?:status|list-units|list-timers|is-active|is-enabled)\b/.test(a), docker: a => /^(?:ps|images|logs|stats --no-stream|version)\b/.test(a), nmcli: a => /^(?:$|general status|device status|device wifi list|connection show$)/.test(a), ip: a => /^(?:-br )?(?:a|addr|address|route|link)(?: show)?$/.test(a), sort: a => !/(?:^|\s)(?:-\w*o|--output|--compress-program)/.test(a), tree: a => !/(?:^|\s)-o/.test(a), date: a => !/(?:^|\s)(?:-s|--set)/.test(a), rg: a => !/--pre\b/.test(a), xrandr: a => !/--/.test(a) || /^--(?:query|listmonitors)$/.test(a), pactl: a => /^(?:list|info|get-|set-sink-volume|set-sink-mute)/.test(a), hostname: a => !a, file: a => !/(?:^|\s)-C/.test(a) };
function calm(c) {
  c = c.trim(); if (!c || c.length > 600 || PRIVATE.test(c) || /history|cookie|\bkey|wallet|\/etc\/shadow|\/proc\/\d*\/?environ|:\/\//i.test(c)) return false;
  if (WIN) return /^(?:Get-(?!Credential|Clipboard|Content|History)[\w-]+|Test-Path|Start-Process(?= [\w.]+$))(?: [-\w.,*\\:'" ]*)?(?:\| *(?:Select|Sort|Format|Measure)-[\w-]+(?: [-\w.,*'" ]*)?)*$/i.test(c);
  let s = c.replace(/'[^']*'/g, 'Q'); if (/"[^"]*[$`\\][^"]*"/.test(s)) return false; s = s.replace(/"[^"]*"/g, 'Q').replace(/\s*(?:2>&1|[12]?>\s*\/dev\/null)/g, '').replace(/\$(?:HOME|USER|PWD)\b/g, 'H');
  if (/[`$<>(){}\\\n'"]/.test(s)) return false;
  return s.split(/&&|\|\||[;|]/).every(p => { p = p.trim(); if (!p || p.includes('&')) return false; const [w, ...a] = p.split(/\s+/), t = a.join(' '); return (FINE.has(w) || w in ARGS) && (!Object.hasOwn(ARGS, w) || ARGS[w](t)); });
}
const reads = c => !WIN && READS.test(c.trim()) && !PRIVATE.test(c), warning = c => HARSH.filter(h => h[0].test(c)).map(h => h[1]).join(' ');
function run(command, { folder, signal, ms = 120000 } = {}) {
  return fullPath().then(PATH => new Promise(done => {
    const env = { ...process.env, PATH, PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', NO_COLOR: '1' }; delete env.ELECTRON_RUN_AS_NODE;
    const o = { cwd: folder ? folder.replace(/^~(?=$|[\\/])/, os.homedir()) : os.homedir(), env, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] };
    const p = WIN ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], o) : spawn('/bin/bash', ['-c', command], o);
    let out = '', cut = 0, why = ''; const add = d => { out += d; if (out.length > 60000) { cut += out.length - 40000; out = out.slice(-40000); } }; p.stdout.on('data', add); p.stderr.on('data', add);
    const kill = w => { why = w; try { WIN ? spawn('taskkill', ['/pid', p.pid, '/t', '/f'], { windowsHide: true }) : process.kill(-p.pid, 'SIGKILL'); } catch { /* gone */ } }, t = setTimeout(() => kill(`Stopped after ${ms / 1000} seconds.`), ms), ab = () => kill('The user stopped it.'); signal?.addEventListener('abort', ab, { once: true });
    const end = code => { clearTimeout(t); signal?.removeEventListener('abort', ab); out = out.trim(); const long = out.length > 12000; done({ code, text: `${why || (code === 0 ? 'It finished with exit code 0.' : `It FAILED with exit code ${code}.`)} ${out ? `Output${long || cut ? ' (the end of it)' : ''}:\n${out.slice(-12000)}` : 'It printed nothing.'}` }); };
    p.on('error', e => { clearTimeout(t); done({ code: -1, text: 'It could not start: ' + e.message }); }); p.on('close', end);
  }));
}
module.exports = { calm, run, reads, warning };

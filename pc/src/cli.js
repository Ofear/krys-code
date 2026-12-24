'use strict';
/** Any command the user agrees to. The exact text is always shown first, unless it plainly only reads. */
const { spawn } = require('node:child_process'), os = require('node:os'), { fullPath } = require('./mcp'); const WIN = process.platform === 'win32';
const READS = /^(?:ls|pwd|whoami|uname|df|du|free|uptime|which|ps|hostname|id|lsblk|nproc|git (?:status|log|diff --stat))(?: -{0,2}[\w./~=:@%+,-]+)*$/, PRIVATE = /\.(?:ssh|gnupg|aws|kube|netrc|env)|secret|token|credential|passw|--output|--ext-diff/i;
const HARSH = [[/\brm\s+(-\w*\s+)*-?\w*[rf]|\b(mkfs|dd|shred|wipefs)\b|Remove-Item|\bdel\b|\brmdir\b|git\s+(clean|reset\s+--hard|push\s+.*-f)/i, 'This can delete things for good.'], [/\b(sudo|pkexec|doas|runas)\b/i, 'This runs as administrator.'], [/(curl|wget|iwr|Invoke-WebRequest).*\|\s*(ba|z)?(sh|iex)|\biex\b/i, 'This runs a program straight from the internet.'], [/\b(curl|wget|scp|rsync|ssh|nc)\b/i, 'This can send data out.']];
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
module.exports = { run, reads, warning };

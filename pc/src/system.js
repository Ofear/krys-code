'use strict';
/** Things the computer can do without touching the mouse: media, volume, brightness, apps. No shell strings are ever built from model text. */
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const win = process.platform === 'win32', mac = process.platform === 'darwin';
const run = (cmd, args, env, timeout = 12000) => new Promise(r => execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 4 << 20, env: { ...process.env, ...env } },
  (e, out) => r({ ok: !e, out: String(out || '').trim() })));
const ps = (script, env, wait) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], env, wait);
const pct = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

/** Fixed scripts only; anything from the model goes in as an argument, never as script. */
const osa = (script, ...args) => run('osascript', ['-e', script, ...args]);

/** What has the cursor in the Mac app in front: 'text', 'password', or '' when it can't be told. Some apps describe their fields only once asked to. */
const FIELD = `ObjC.import('AppKit'); ObjC.import('Carbon'); ObjC.bindFunction('AXUIElementCreateApplication', ['id', ['int']]); ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['id', 'id', 'id *']]); ObjC.bindFunction('AXUIElementSetAttributeValue', ['int', ['id', 'id', 'id']]);
const app = $.AXUIElementCreateApplication($.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier), get = (e, k) => { const r = Ref(); return $.AXUIElementCopyAttributeValue(e, $(k), r) === 0 ? r[0] : null; };
['AXManualAccessibility', 'AXEnhancedUserInterface'].forEach(k => $.AXUIElementSetAttributeValue(app, $(k), $(true)));
let out = ''; for (let i = 0; i < 12 && !out; i++) { const f = get(app, 'AXFocusedUIElement'); if (f) { const role = String(ObjC.unwrap(get(f, 'AXRole')) || ''), sub = String(ObjC.unwrap(get(f, 'AXSubrole')) || ''); if (sub === 'AXSecureTextField' || $.IsSecureEventInputEnabled()) out = 'password'; else if (/^AX(TextField|TextArea|ComboBox|SearchField)$/.test(role)) out = 'text'; } if (!out) delay(.4); } out`;
async function field() { const { ok, out } = await run('osascript', ['-l', 'JavaScript', '-e', FIELD]); return ok && /^(text|password)$/.test(out) ? out : ''; }
/** Presses Cmd+V, but only if the cursor is still in an ordinary text field at that very moment. The helper refuses this in some apps where it can't read the field; here the field was read. */
const PASTE = FIELD.replace(/ out$/, `
if (out === 'text') { ObjC.import('CoreGraphics'); [true, false].forEach(down => { const e = $.CGEventCreateKeyboardEvent($(), 9, down); $.CGEventSetFlags(e, $.kCGEventFlagMaskCommand); $.CGEventPost($.kCGHIDEventTap, e); delay(.05); }); } out`);
async function pasteKey() { const { ok, out } = await run('osascript', ['-l', 'JavaScript', '-e', PASTE]); return ok && out === 'text'; }

/** Turns the wheel sideways where the pointer is: right for a positive number of notches. Null when done, or why not. */
async function across(n) {
  n = Math.max(-30, Math.min(30, Math.round(Number(n) || 0))); if (!n) return null; let r;
  if (win) r = await ps(`$m = Add-Type -PassThru -Name W -Namespace K -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, int d, System.UIntPtr e);'; for ($i = 0; $i -lt ${Math.abs(n)}; $i++) { $m::mouse_event(0x1000, 0, 0, ${n > 0 ? 120 : -120}, [System.UIntPtr]::Zero); Start-Sleep -Milliseconds 20 }`, {}, 40000); // the first time, Windows has to build this helper
  else if (mac) r = await run('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('CoreGraphics'); for (let i = 0; i < ${Math.abs(n)}; i++) { $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateScrollWheelEvent2($(), $.kCGScrollEventUnitPixel, 2, 0, ${n > 0 ? -100 : 100}, 0)); delay(.02); }`]);
  else r = await run('xdotool', ['click', '--repeat', String(Math.abs(n)), '--delay', '20', n > 0 ? '7' : '6']);
  return r.ok ? null : 'The wheel could not be turned sideways here. Drag the bar at the bottom of the page or row, or press its arrow button.';
}

async function players() {
  const { out } = await run('busctl', ['--user', '--no-legend', 'list']);
  return out.split('\n').map(l => l.split(/\s+/)[0]).filter(n => n.startsWith('org.mpris.MediaPlayer2.'));
}
async function playing(p) { return (await run('busctl', ['--user', 'get-property', p, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', 'PlaybackStatus'])).out.includes('Playing'); }

async function media(action) {
  if (win) {
    const code = { play: 179, pause: 179, next: 176, previous: 177 }[action];
    if (!code) return 'That needs the player\'s own controls on the screen.';
    await ps(`(New-Object -ComObject WScript.Shell).SendKeys([char]${code})`);
    return 'Sent. On Windows play and pause are the same key, so check the screen if it matters.';
  }
  if (mac) {
    const verb = { play: 'play', pause: 'pause', next: 'next track', previous: 'previous track' }[action]; if (!verb) return "That needs the player's own controls on the screen.";
    for (const a of ['Spotify', 'Music']) if ((await osa(`application "${a}" is running`)).out === 'true') return (await osa(`tell application "${a}" to ${verb}`)).ok ? 'Done.' : `macOS did not let Krys control ${a}. It can be allowed under Privacy and Security, Automation.`;
    return 'No music player is open. For a video in the browser, use the screen: click it and press space.';
  }
  const list = await players();
  if (!list.length) return 'No media player is open.';
  let target = list[0];
  for (const p of list) if (await playing(p)) { target = p; break; }
  const seek = { forward: 10e6, rewind: -10e6 }[action];
  const call = (...a) => run('busctl', ['--user', 'call', target, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', ...a]);
  const r = seek ? await call('Seek', 'x', '--', String(seek)) : await call({ play: 'Play', pause: 'Pause', next: 'Next', previous: 'Previous' }[action] || 'PlayPause');
  return r.ok ? 'Done.' : 'The player did not accept that.';
}

async function volume({ level, change }) {
  const has = level !== undefined && level !== null, c = Math.max(-100, Math.min(100, Math.round(Number(change) || 0)));
  if (win) { // each volume key press is 2%
    const down = has ? 50 : c < 0 ? Math.ceil(-c / 2) : 0, up = has ? Math.round(pct(level) / 2) : c > 0 ? Math.ceil(c / 2) : 0;
    await ps(`$s=New-Object -ComObject WScript.Shell; for($i=0;$i -lt ${down};$i++){$s.SendKeys([char]174)}; for($i=0;$i -lt ${up};$i++){$s.SendKeys([char]175)}`);
    return 'Volume set.';
  }
  if (mac) { const now = await level_(), to = has ? pct(level) : now === null ? null : pct(now + c); return to !== null && (await osa(`set volume output volume ${to}`)).ok ? 'Volume set.' : 'I could not change the volume. A screen or speaker with its own volume has to be changed there.'; }
  const v = has ? pct(level) + '%' : Math.abs(c) + '%' + (c < 0 ? '-' : '+');
  if ((await run('wpctl', ['set-volume', '-l', '1', '@DEFAULT_AUDIO_SINK@', v])).ok) return 'Volume set.';
  if ((await run('pactl', ['set-sink-volume', '@DEFAULT_SINK@', has ? v : (c < 0 ? '-' : '+') + Math.abs(c) + '%'])).ok) return 'Volume set.';
  return 'I could not change the volume on this system.';
}

async function brightness(level) {
  const v = Math.max(1, pct(level));
  if (win) return (await ps(`$m=Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop; Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{Timeout=1;Brightness=${v}} -ErrorAction Stop`)).ok
    ? 'Brightness set.' : 'This screen does not allow it. External monitors usually have to be changed with their own buttons.';
  if (mac) return 'macOS does not let apps set the brightness. The brightness keys or Control Centre do it.';
  try {
    const dir = '/sys/class/backlight', dev = fs.readdirSync(dir)[0], max = Number(fs.readFileSync(path.join(dir, dev, 'max_brightness'), 'utf8'));
    if ((await run('busctl', ['call', 'org.freedesktop.login1', '/org/freedesktop/login1/session/auto', 'org.freedesktop.login1.Session', 'SetBrightness', 'ssu', 'backlight', dev, String(Math.max(1, Math.round(max * v / 100)))])).ok) return 'Brightness set.';
  } catch { /* no laptop panel */ }
  return 'This screen does not allow it. External monitors usually have to be changed with their own buttons.';
}

/** What they are now, so a change can be undone. Null where the system doesn't tell. */
const level_ = async () => { const { ok, out } = await osa('output volume of (get volume settings)'); return ok && /^\d+$/.test(out) ? +out : null; };
async function level() { if (win) return null; if (mac) return level_(); const { ok, out } = await run('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@']), m = ok && /Volume: ([\d.]+)/.exec(out); return m ? Math.round(+m[1] * 100) : null; }
async function light() { if (win || mac) return null; try { const d = '/sys/class/backlight', x = path.join(d, fs.readdirSync(d)[0]); return Math.round(100 * fs.readFileSync(path.join(x, 'brightness'), 'utf8') / fs.readFileSync(path.join(x, 'max_brightness'), 'utf8')); } catch { return null; } }

let cache = null;
async function apps() {
  if (cache && Date.now() - cache.at < 300000) return cache.list;
  let list = [];
  if (win) {
    const { out } = await ps('[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress');
    try { list = [].concat(JSON.parse(out)).map(a => ({ name: a.Name, id: a.AppID })); } catch { /* none */ }
  } else if (mac) {
    for (const d of ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', path.join(os.homedir(), 'Applications')]) { let f = []; try { f = fs.readdirSync(d); } catch { continue; } for (const a of f) if (a.endsWith('.app')) list.push({ name: a.slice(0, -4), id: path.join(d, a) }); }
    list.push({ name: 'Finder', id: '/System/Library/CoreServices/Finder.app' });
  } else {
    const dirs = [path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'applications'),
      ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').map(d => path.join(d, 'applications')),
      '/var/lib/flatpak/exports/share/applications', '/var/lib/snapd/desktop/applications'];
    const seen = new Set();
    for (const d of dirs) { let files = []; try { files = fs.readdirSync(d); } catch { continue; }
      for (const f of files) if (f.endsWith('.desktop') && !seen.has(f)) { seen.add(f);
        let t = ''; try { t = fs.readFileSync(path.join(d, f), 'utf8').split(/\n\[(?!Desktop Entry)/)[0]; } catch { continue; }
        const g = k => (t.match(new RegExp('^' + k + '=(.*)$', 'm')) || [])[1];
        if (g('Name') && g('NoDisplay') !== 'true' && g('Hidden') !== 'true') list.push({ name: g('Name'), id: f, more: [g('GenericName'), g('Keywords'), f].join(' ') }); } }
  }
  cache = { at: Date.now(), list };
  return list;
}
function match(list, want) {
  const w = String(want).toLowerCase().trim();
  let best = null, score = 0;
  for (const a of list) { const n = a.name.toLowerCase();
    const s = n === w ? 5 : n.startsWith(w) ? 4 : n.includes(w) ? 3 : n.length > 2 && w.includes(n) ? 2 : (a.more || '').toLowerCase().includes(w) ? 1 : 0;
    if (s > score || (s === score && s && best && n.length < best.name.length)) { score = s; best = a; } }
  return best;
}
async function openApp(want) {
  const list = await apps(), a = match(list, want);
  if (!a) return { text: 'No app by that name. Installed: ' + list.map(x => x.name).slice(0, 150).join(', ') };
  const p = mac ? spawn('open', [a.id], { detached: true, stdio: 'ignore' }) : win ? spawn('explorer.exe', ['shell:AppsFolder\\' + a.id], { detached: true, stdio: 'ignore' })
    : spawn('gtk-launch', [a.id.replace(/\.desktop$/, '')], { detached: true, stdio: 'ignore' });
  const ok = await new Promise(r => { p.on('error', () => r(false)); setTimeout(() => r(true), 400); });
  p.unref();
  return ok ? { text: `Opened ${a.name}.`, opened: true } : { text: 'This system has no way to start apps by name (gtk-launch is missing). Use the screen instead.' };
}
const pidOf = async asn => Number(/\d+/.exec((await run('lsappinfo', ['info', '-only', 'pid', asn])).out.split('=').pop())?.[0]) || 0, ASN = /ASN:0x[\da-f]+-0x[\da-f]+/gi;
/** Mac: the number of the app right behind Krys. The system lists the open apps from front to back. */
async function behind(me) { const l = (await run('lsappinfo', ['visibleProcessList'])).out.match(ASN) || []; return (await Promise.all(l.slice(0, 4).map(pidOf))).find(p => p && p !== me) || 0; }
/** Mac: puts that app in front again, if Krys is still in front. free(): asked at the last moment, false when the user is busy with Krys again. */
async function giveBack(me, app, free) {
  const [now] = (await run('lsappinfo', ['front'])).out.match(ASN) || [], p = await app; if (!now || !p || await pidOf(now) !== me || !free()) return;
  await run('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${p}).activateWithOptions(3)`]);
}
module.exports = { behind, giveBack, media, volume, brightness, openApp, match, apps, level, light, field, pasteKey, PASTE, across };

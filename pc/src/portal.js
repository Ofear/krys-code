'use strict';
/** Eyes and hands on Wayland, through the desktop's own permission service (RemoteDesktop and ScreenCast portals). Same shape as DeskDive.
 *  The desktop asks the user once; the token it gives back lets later requests through without asking. */
const { spawn } = require('node:child_process'), fs = require('node:fs'), { fileURLToPath } = require('node:url');
const DEST = 'org.freedesktop.portal.Desktop', PATH = '/org/freedesktop/portal/desktop', sleep = ms => new Promise(r => setTimeout(r, ms));
const KEYS = { enter: 0xff0d, return: 0xff0d, tab: 0xff09, esc: 0xff1b, escape: 0xff1b, backspace: 0xff08, delete: 0xffff, del: 0xffff, insert: 0xff63, home: 0xff50, end: 0xff57, pageup: 0xff55, pagedown: 0xff56,
  left: 0xff51, up: 0xff52, right: 0xff53, down: 0xff54, space: 0x20, ctrl: 0xffe3, control: 0xffe3, shift: 0xffe1, alt: 0xffe9, super: 0xffeb, win: 0xffeb, meta: 0xffeb, cmd: 0xffeb, menu: 0xff67, print: 0xff61 };
for (let i = 1; i <= 12; i++) KEYS['f' + i] = 0xffbd + i;
const keysym = k => KEYS[k] || ([...k].length === 1 ? sym(k) : 0), sym = c => { const n = c.codePointAt(0); return n < 0x100 ? n : 0x1000000 + n; };

class Portal {
  sideways = true; // its wheel also turns left and right
  /** tokens: { get(), set(v) }. encode(bgra, width, height, max) and shrink(file bytes, max) return { jpeg, width, height }. */
  constructor({ tokens, encode, shrink, onStatus = () => {} }) { Object.assign(this, { tokens, encode, shrink, onStatus }); this.n = 0; this.view = null; this.hands = false; }

  /** Whoever comes second waits for the first; the desktop is asked once. */
  start() { return this.starting ||= this.begin().catch(e => { this.starting = null; throw e; }); }
  async begin() {
    if (this.session) return; if (this.max === undefined) await this.wait?.(); // the desktop's permission slip is good for one session at a time
    const { sessionBus, Variant } = require('dbus-next');
    this.V = (t, v) => new Variant(t, v);
    const bus = this.bus = sessionBus(); bus.on('error', () => {});
    let o;
    try { o = await bus.getProxyObject(DEST, PATH); } catch { throw new Error('This desktop has no xdg-desktop-portal service, which Krys needs to see the screen on Wayland.'); }
    this.me = bus.name.slice(1).replace(/\./g, '_');
    try { this.rd = o.getInterface('org.freedesktop.portal.RemoteDesktop'); this.sc = o.getInterface('org.freedesktop.portal.ScreenCast'); } catch { /* checked next */ }
    this.shots = (() => { try { return o.getInterface('org.freedesktop.portal.Screenshot'); } catch { return null; } })();
    if (!this.rd || !this.sc) { if (this.shots) { this.lookOnly = 'This desktop lets apps look at the screen but not use the mouse and keyboard.'; this.session = 'none'; return; }
      throw new Error("This desktop doesn't let apps see the screen (no RemoteDesktop portal)."); }
    const made = await this.ask((t, v) => this.rd.CreateSession({ handle_token: v('s', t), session_handle_token: v('s', 'krys' + Date.now()) }), 15);
    const s = this.session = made.session_handle.value;
    const old = this.tokens.get();
    await this.ask((t, v) => this.rd.SelectDevices(s, { handle_token: v('s', t), types: v('u', 3), persist_mode: v('u', 2), ...(old ? { restore_token: v('s', old) } : {}) }), 15);
    await this.ask((t, v) => this.sc.SelectSources(s, { handle_token: v('s', t), types: v('u', 1), multiple: v('b', false), cursor_mode: v('u', 1) }), 15);
    const wait = setTimeout(() => this.onStatus('Your desktop is asking for permission. Choose the screen, allow remote interaction, and press Share.'), 1200);
    let r;
    try { r = await this.ask((t, v) => this.rd.Start(s, '', { handle_token: v('s', t) }), 120); } catch (e) { this.tokens.set(''); throw e; } finally { clearTimeout(wait); }
    const stream = r.streams?.value?.[0];
    if (!stream) throw new Error('No screen was shared.');
    this.node = stream[0]; const size = stream[1].size?.value; this.size = size ? { w: size[0], h: size[1] } : null;
    this.hands = ((r.devices?.value || 0) & 3) === 3;
    this.tokens.set(this.hands ? r.restore_token?.value || '' : ''); // a look-only answer is not remembered, or it could never be changed
    if (!this.hands) this.lookOnly = 'Only looking was allowed. To let Krys act, turn on "Allow Remote Interaction" when your desktop asks.';
  }

  /** Portal calls answer through a signal on a request object. */
  async ask(call, seconds) {
    const token = 'krys' + process.pid + '_' + ++this.n + '_' + Date.now(), path = `${PATH}/request/${this.me}/${token}`, { Message } = require('dbus-next');
    const rule = `type='signal',interface='org.freedesktop.portal.Request',member='Response',path='${path}'`;
    await this.bus.call(new Message({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'AddMatch', signature: 's', body: [rule] }));
    let hear, timer;
    try {
      const answer = new Promise((ok, no) => {
        hear = m => { if (m.path === path && m.member === 'Response') m.body[0] === 0 ? ok(m.body[1]) : no(new Error(m.body[0] === 1 ? 'You did not share the screen, so Krys cannot see it.' : 'The desktop ended the screen sharing request.')); };
        this.bus.on('message', hear); timer = setTimeout(() => no(new Error('Nobody answered the permission window.')), seconds * 1000);
      });
      answer.catch(() => {});
      await call(token, this.V);
      return await answer;
    } finally { clearTimeout(timer); this.bus.off('message', hear); }
  }

  async see() {
    await this.start();
    let p;
    try { if (!this.node) throw new Error('no stream'); p = await this.frame(); }
    catch (e) { if (!this.shots) throw e; try { p = await this.still(); } catch { throw new Error(`${e.message} Install the packages gstreamer1.0-tools and gstreamer1.0-pipewire, then try again.`); } }
    return this.view = { ...p, envelope: {} };
  }

  /** One frame from the shared stream. Needs gst-launch-1.0 and GStreamer's PipeWire plugin; the .deb brings them, the AppImage can't. */
  frame() {
    return new Promise((ok, no) => {
      const g = spawn('gst-launch-1.0', ['-v', 'pipewiresrc', 'path=' + this.node, 'num-buffers=1', 'always-copy=true', '!', 'videoconvert', '!', 'video/x-raw,format=BGRx', '!', 'fdsink', 'fd=3'], { stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
      const data = []; let log = '', done = false;
      const end = (f, v) => { if (done) return; done = true; clearTimeout(t); g.kill('SIGKILL'); f(v); }, t = setTimeout(() => end(no, new Error('The screen stream sent no picture.')), 6000);
      g.stdio[3].on('data', d => data.push(d)); g.stdout.on('data', d => log += d); g.stderr.on('data', d => log += d);
      g.on('error', () => end(no, new Error('GStreamer is missing.')));
      g.on('close', () => { const c = [...log.matchAll(/format=\(string\)BGRx, width=\(int\)(\d+), height=\(int\)(\d+)|width=\(int\)(\d+), height=\(int\)(\d+)/g)].pop(), b = Buffer.concat(data);
        const w = +(c?.[1] || c?.[3]), h = +(c?.[2] || c?.[4]);
        if (!w || b.length < w * h * 4) return end(no, new Error('The screen stream sent no picture.'));
        for (let i = 3; i < b.length; i += 4) b[i] = 255;
        end(ok, this.encode(b.subarray(0, w * h * 4), w, h, this.max || 1280)); });
    });
  }

  /** The slower way: the desktop's screenshot service. */
  async still() {
    const r = await this.ask((t, v) => this.shots.Screenshot('', { handle_token: v('s', t), interactive: v('b', false) }), 60), f = fileURLToPath(r.uri.value), b = fs.readFileSync(f);
    try { fs.unlinkSync(f); } catch { /* not ours to remove */ }
    return this.shrink(b, this.max || 1280);
  }

  title() { return ''; } // Wayland doesn't tell apps which window is in front
  point(x, y) { const c = v => Math.max(0, Math.min(1, v)); return { point: { x: c(x / this.view.width), y: c(y / this.view.height) } }; }

  async act(a) {
    if (!this.view) return 'Look at the screen first.';
    if (this.lookOnly) return this.lookOnly + ' Stop here.';
    const s = this.session, move = p => this.rd.NotifyPointerMotionAbsolute(s, {}, this.node, p.point.x * this.size.w, p.point.y * this.size.h), press = (b, v) => this.rd.NotifyPointerButton(s, {}, b, v), key = (k, v) => this.rd.NotifyKeyboardKeysym(s, {}, k, v);
    try {
      if (!this.awake) { // the desktop makes its virtual mouse and keyboard at the first event and can lose that event, so the first one is harmless
        await this.rd.NotifyPointerMotion(s, {}, 1, 0); await key(0xffe1, 1); await key(0xffe1, 0); await sleep(350);
        await this.rd.NotifyPointerMotion(s, {}, -1, 0); await key(0xffe1, 1); await key(0xffe1, 0); await sleep(150); this.awake = true;
      }
      if (a.click) {
        const b = { left: 0x110, right: 0x111, middle: 0x112 }[a.click.button] || 0x110;
        await move(a.click.target); await sleep(120);
        for (let i = 0; i < (a.click.count || 1); i++) { await press(b, 1); await sleep(40); await press(b, 0); await sleep(70); }
      } else if (a.drag) {
        const f = a.drag.from.point, t = a.drag.to.point; await move({ point: f }); await sleep(120); await press(0x110, 1);
        for (let i = 1; i <= 12; i++) { await move({ point: { x: f.x + (t.x - f.x) * i / 12, y: f.y + (t.y - f.y) * i / 12 } }); await sleep(25); }
        await press(0x110, 0);
      } else if (a.scroll) {
        await move(a.scroll.target); await sleep(80); const across = a.scroll.across, d = across || -a.scroll.delta; // axis 0 is up and down, 1 is left and right
        for (let i = 0; i < Math.abs(d); i++) { await this.rd.NotifyPointerAxisDiscrete(s, {}, across ? 1 : 0, Math.sign(d)); await sleep(20); }
      } else if (a.text !== undefined) for (const c of a.text.replace(/\r\n?/g, '\n')) { const k = c === '\n' ? 0xff0d : c === '\t' ? 0xff09 : sym(c); await key(k, 1); await key(k, 0); await sleep(12); }
      else if (a.key) {
        const ks = a.key.chord.map(keysym); if (ks.some(k => !k)) return `There is no key called ${a.key.chord.join('+')}.`;
        for (const k of ks) { await key(k, 1); await sleep(25); } for (const k of ks.reverse()) { await key(k, 0); await sleep(15); }
      } else return 'That action is not available here.';
      return null;
    } catch (e) { return 'The desktop refused: ' + e.message + '. Stop here.'; }
  }

  stop() {
    const bus = this.bus, s = this.session; this.starting = null; this.bus = this.session = null; this.awake = false; if (!bus) return;
    return (async () => { try { if (s && s !== 'none') { const { Message } = require('dbus-next'); await bus.call(new Message({ destination: DEST, path: s, interface: 'org.freedesktop.portal.Session', member: 'Close' })); } } catch { /* already closed */ } bus.disconnect(); })();
  }
}
module.exports = { Portal };

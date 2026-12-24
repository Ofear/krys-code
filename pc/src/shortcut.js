'use strict';
/** The shortcut on Wayland. An app can't watch the keyboard there, so the desktop does it: GNOME runs a command for a key, which rings Krys over D-Bus;
 *  other desktops have the GlobalShortcuts portal. */
const { execFile } = require('node:child_process'), { Portal } = require('./portal');
const KEYS = 'org.gnome.settings-daemon.plugins.media-keys', PATH = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/krys/', ONE = `${KEYS}.custom-keybinding:${PATH}`, NAME = 'dev.ofir.Krys', OBJ = '/dev/ofir/Krys';
const NAMED = { space: 'space', enter: 'Return', return: 'Return', tab: 'Tab', escape: 'Escape', esc: 'Escape', backspace: 'BackSpace', delete: 'Delete', insert: 'Insert', home: 'Home', end: 'End', pageup: 'Page_Up', pagedown: 'Page_Down', up: 'Up', down: 'Down', left: 'Left', right: 'Right',
  '`': 'grave', '-': 'minus', '=': 'equal', '[': 'bracketleft', ']': 'bracketright', ';': 'semicolon', "'": 'apostrophe', ',': 'comma', '.': 'period', '/': 'slash', '\\': 'backslash' };
const parts = a => { const p = a.split('+'), key = p.pop(); return { mods: p.map(m => ({ control: 'Control', ctrl: 'Control', commandorcontrol: 'Control', alt: 'Alt', shift: 'Shift', super: 'Super', meta: 'Super' })[m.toLowerCase()]).filter(Boolean), key: NAMED[key.toLowerCase()] || (/^F\d+$/i.test(key) ? key.toUpperCase() : key.toLowerCase()) }; };
const gnomeKey = a => { const { mods, key } = parts(a); return mods.map(m => `<${m}>`).join('') + key; };
const portalKey = a => { const { mods, key } = parts(a); return [...mods.map(m => ({ Control: 'CTRL', Alt: 'ALT', Shift: 'SHIFT', Super: 'LOGO' })[m]), key].join('+'); };
const gs = (...a) => new Promise((ok, no) => execFile('gsettings', a, { timeout: 5000 }, (e, out, err) => e ? no(new Error(err || e.message)) : ok(out.trim())));
const list = async () => { const s = await gs('get', KEYS, 'custom-keybindings'); return [...s.matchAll(/'([^']+)'/g)].map(m => m[1]); };
const quote = s => "'" + s.replace(/'/g, `'\\''`) + "'";
const gnome = () => /gnome|unity|ubuntu/i.test(process.env.XDG_CURRENT_DESKTOP || '');

class DesktopKey {
  /** start: the command that opens Krys when it isn't running. */
  constructor({ press, start }) { this.press = press; this.start = start; }
  async bind(accel) { try { return gnome() ? await this.gnome(accel) : await this.portal(accel); } catch { return false; } }

  async gnome(accel) {
    await this.listen();
    const run = `gdbus call --session --dest ${NAME} --object-path ${OBJ} --method ${NAME}.Ask --timeout 2 >/dev/null 2>&1 || ${this.start.map(quote).join(' ')} --ask`;
    await gs('set', ONE, 'name', 'Ask Krys'); await gs('set', ONE, 'command', `sh -c ${quote(run)}`); await gs('set', ONE, 'binding', gnomeKey(accel));
    const l = await list(); if (!l.includes(PATH)) await gs('set', KEYS, 'custom-keybindings', `[${[...l, PATH].map(p => `'${p}'`).join(', ')}]`);
    return (await gs('get', ONE, 'binding')) === `'${gnomeKey(accel)}'` && (await list()).includes(PATH);
  }
  async listen() {
    if (this.bus) return;
    const dbus = require('dbus-next'), press = this.press;
    class Bell extends dbus.interface.Interface { Ask() { press(); } }
    Bell.configureMembers({ methods: { Ask: { inSignature: '', outSignature: '' } } });
    const bus = dbus.sessionBus(); bus.on('error', () => {});
    bus.export(OBJ, new Bell(NAME)); await bus.requestName(NAME, 4); this.bus = bus;
  }

  async portal(accel) {
    this.session?.disconnect(); this.session = null;
    const p = new Portal({ tokens: {} }), { sessionBus, Variant, Message } = require('dbus-next'), DEST = 'org.freedesktop.portal.Desktop'; p.V = (t, v) => new Variant(t, v);
    const bus = p.bus = sessionBus(); bus.on('error', () => {});
    const o = await bus.getProxyObject(DEST, '/org/freedesktop/portal/desktop'), g = o.getInterface('org.freedesktop.portal.GlobalShortcuts'); p.me = bus.name.slice(1).replace(/\./g, '_');
    const s = (await p.ask((t, v) => g.CreateSession({ handle_token: v('s', t), session_handle_token: v('s', 'krys' + Date.now()) }), 15)).session_handle.value;
    await bus.call(new Message({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'AddMatch', signature: 's', body: ["type='signal',interface='org.freedesktop.portal.GlobalShortcuts',member='Activated'"] }));
    bus.on('message', m => { if (m.member === 'Activated' && m.body?.[0] === s) this.press(); });
    const r = await p.ask((t, v) => g.BindShortcuts(s, [['ask', { description: v('s', 'Ask Krys'), preferred_trigger: v('s', portalKey(accel)) }]], '', { handle_token: v('s', t) }), 120);
    this.session = bus; return !!r.shortcuts?.value?.length;
  }
}
module.exports = { DesktopKey, gnomeKey, portalKey };

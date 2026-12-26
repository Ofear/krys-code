'use strict';
/** Starts Krys with the computer. On from the first run, and off for good once the user turns it off, here or in the system's own settings. */
const fs = require('node:fs'), path = require('node:path'), ARG = '--startup';
class Startup {
  /** exe: what to run. installed: false for a copy that only runs from where it was unpacked. */
  constructor({ app, store, exe, platform = process.platform, installed = () => true }) { Object.assign(this, { app, store, exe, platform, installed }); this.file = path.join(app.getPath('appData'), 'autostart', 'krys.desktop'); }
  /** What the system will really do. */
  on() {
    if (this.platform === 'linux') { try { const t = fs.readFileSync(this.file, 'utf8'); return !/^(?:Hidden\s*=\s*true|X-GNOME-Autostart-enabled\s*=\s*false)\s*$/mi.test(t); } catch { return false; } }
    if (this.platform === 'win32') return !!this.app.getLoginItemSettings({ path: this.exe, args: [ARG] }).launchItems?.some(i => i.name === 'Krys' && i.enabled);
    return this.app.getLoginItemSettings().openAtLogin;
  }
  write(on) {
    if (this.platform === 'win32') return this.app.setLoginItemSettings({ openAtLogin: on, enabled: on, path: this.exe, args: [ARG], name: 'Krys' });
    if (this.platform !== 'linux') return this.app.setLoginItemSettings({ openAtLogin: on });
    if (!on) return fs.rmSync(this.file, { force: true });
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, `[Desktop Entry]\nType=Application\nName=Krys\nComment=Your companion\nIcon=krys\nExec="${this.exe.replace(/(["\\`$])/g, '\\$1').replace(/\\/g, '\\\\').replace(/%/g, '%%')}" ${ARG}\nX-GNOME-Autostart-enabled=true\n`);
  }
  set(on) { this.write(!!on); this.store.set('startup', !!on); this.store.set('startupSet', true); return this.on() === !!on; }
  begin() {
    if (!this.installed()) return;
    if (!this.store.get('startupSet')) this.set(this.store.get('startup'));
    else if (this.store.get('startup') && !this.on()) this.store.set('startup', false); // turned off in the system's own settings: that counts
    else if (this.store.get('startup') && this.platform === 'linux') this.write(true); // the app may have moved
  }
  /** Did the system start it, and not a person? */
  quiet(argv = process.argv) { return argv.includes(ARG) || this.platform === 'darwin' && !!this.app.getLoginItemSettings().wasOpenedAtLogin; }
}
module.exports = { Startup, ARG };

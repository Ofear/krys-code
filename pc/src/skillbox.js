'use strict';
/** Where the script of a skill runs: an empty page of its own, with no internet, no files and nothing on the screen. All it can reach is what it was handed, and Krys' tools through one door.
 *  Each run gets a new page, and the page is gone when the run ends. A script that never ends is stopped; the time it waits for a tool, and so maybe for the user, is not counted. */
const DOOR = 'krys-skill-tool';
const PAGE = 'data:text/html,' + encodeURIComponent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'">');
class SkillBox {
  /** make(): a new hidden window in a store of its own. ipc: where the page's calls arrive. patience: how long a script may work. */
  constructor({ make, ipc, patience = 20000 }) { Object.assign(this, { make, ipc, patience, line: Promise.resolve() }); }
  /** One at a time, so that a call from a page can only belong to the run that is on. */
  run(code, input, call) { const r = this.line.then(() => this.once(code, input, call)); this.line = r.catch(() => {}); return r; }
  async once(code, input, call) {
    const w = this.make(), c = w.webContents; let waiting = 0, left = this.patience, tick;
    this.ipc.handle(DOOR, async (e, name, args) => { if (e.sender !== c) return ''; waiting++; try { return await call(name, args); } finally { waiting--; } });
    try {
      await w.loadURL(PAGE);
      const work = c.executeJavaScript(`(async (input, krys) => {\n${code}\n})(${JSON.stringify(String(input))}, { tool: (n, a) => krysHost.call(String(n), a === undefined ? {} : a) }).then(v => typeof v === 'string' ? v : v === undefined ? '' : JSON.stringify(v))`, false).then(v => ({ v }), e => ({ e }));
      const out = await Promise.race([work, new Promise(r => { tick = setInterval(() => { if (!waiting && (left -= 250) <= 0) r({ stuck: true }); }, 250); })]);
      if (out.stuck) throw new Error(`it worked for more than ${Math.round(this.patience / 1000)} seconds.`); if (out.e) throw new Error(String(out.e.message || out.e).replace(/^Error invoking remote method[^:]*:\s*/, '').replace(/^Script failed to execute[^:]*:?\s*/i, '') || 'it has a mistake in it.');
      return String(out.v ?? '');
    } finally { clearInterval(tick); this.ipc.removeHandler(DOOR); if (!w.isDestroyed()) { try { c.forcefullyCrashRenderer(); } catch {} w.destroy(); } }
  }
}
module.exports = { SkillBox, DOOR, PAGE };

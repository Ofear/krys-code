'use strict';
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Eyes and hands: DeskDive's MCP server, started for one request and stopped after it, so nothing can act in between. */
class DeskDive {
  constructor(path, { env = {}, onStatus = () => {} } = {}) { this.path = path; this.env = env; this.onStatus = onStatus; this.id = 0; this.waiting = new Map(); this.n = 0; }

  /** It sometimes starts without ever answering, most often the first time on Windows. Starting and looking change nothing, so they are simply tried again with a fresh copy. */
  async start() {
    if (this.p) return;
    for (let n = 0; ; n++) try { return await this.open(12000 + n * 8000); } catch (e) { this.kill(); if (n > 1 || !/did not answer|stopped/.test(e.message)) throw e; }
  }
  kill() { const p = this.p; this.p = null; for (const w of this.waiting.values()) w.reject(new Error('DeskDive stopped.')); this.waiting.clear(); try { p?.kill(); } catch { /* gone */ } }

  async open(ms) {
    const p = this.p = spawn(this.path, ['mcp', '--hud-anchor', 'bottom-right'], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ...this.env }, windowsHide: true });
    const gone = e => { if (this.p !== p) return; this.p = null; for (const w of this.waiting.values()) w.reject(new Error(e || 'DeskDive stopped.')); this.waiting.clear(); };
    p.on('error', e => gone('DeskDive could not start: ' + e.message));
    p.on('exit', () => gone());
    p.stdin.on('error', () => {});
    readline.createInterface({ input: p.stdout }).on('line', l => { let m; try { m = JSON.parse(l); } catch { return; }
      const w = this.waiting.get(m.id); if (w) { this.waiting.delete(m.id); w.resolve(m); } });
    await this.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'companion', version: '1.0' } }, ms);
    p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  }

  rpc(method, params, ms = 30000) {
    return new Promise((resolve, reject) => {
      if (!this.p) return reject(new Error('DeskDive is not running.'));
      const id = ++this.id, timer = setTimeout(() => { this.waiting.delete(id); reject(new Error('DeskDive did not answer.')); }, ms);
      this.waiting.set(id, { resolve: m => { clearTimeout(timer); resolve(m); }, reject: e => { clearTimeout(timer); reject(e); } });
      this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async call(name, args = {}, ms) {
    const m = await this.rpc('tools/call', { name, arguments: args }, ms);
    if (m.error) return { error: m.error.message, state: m.error.data?.state };
    const c = m.result.content || [], t = c.find(x => x.type === 'text'), i = c.find(x => x.type === 'image');
    let data = m.result.structuredContent; if (!data && t) try { data = JSON.parse(t.text); } catch { data = { reason: t.text }; }
    return { ...data, jpeg: i?.data, failed: m.result.isError };
  }

  /** A fresh picture. Its envelope is what lets the next action through, so an action never lands on a screen the model hasn't seen. */
  async see() {
    try { return await this.look(); } catch (e) { if (!/did not answer|stopped/.test(e.message)) throw e; this.kill(); return this.look(); }
  }
  async look() {
    await this.start();
    const args = { max_size: [this.max || 1280, this.max || 1280] };
    if (this.monitor) args.monitor_id = this.monitor;
    let o = await this.call('desktop_observe', args, 10000);
    if (!this.monitor && o.monitors?.length > 1) { // one screen at a time stays readable
      this.monitor = (o.monitors.find(m => m.primary) || o.monitors[0]).id;
      o = await this.call('desktop_observe', { ...args, monitor_id: this.monitor }, 10000);
    }
    if (!o.envelope) throw new Error(o.error || o.reason || "The screen can't be captured.");
    this.view = o;
    return o;
  }

  title() { const w = this.view?.active_window; return w ? [w.app, w.title].filter(Boolean).join(' ') : ''; }
  point(x, y) { const c = v => Math.max(0, Math.min(1, v)); return { point: { x: c(x / this.view.width), y: c(y / this.view.height) } }; }

  /** Performs one action. Resolves to null when done, or to a sentence on why not. */
  async act(action, signal) {
    if (!this.view) return 'Look at the screen first.';
    const r = await this.call('desktop_act', { envelope: { ...this.view.envelope, command_id: 'c' + ++this.n }, action });
    this.view = { ...this.view, envelope: this.view.envelope };
    if (r.status === 'reviewing' || r.state === 'reviewing') {
      this.onStatus('Approve this step on the DeskDive card at the bottom right.');
      return this.settle(signal, 90, 'reviewing');
    }
    if (r.state === 'paused' || r.status === 'paused') { this.onStatus('You took over, so I paused.'); return this.settle(signal, 20, 'paused'); }
    if (r.status === 'nack') return 'The screen changed since the last look.';
    if (r.error || r.failed || ['failed', 'rejected', 'cancelled'].includes(r.status)) return r.error || r.reason || 'That was not carried out.';
    return null;
  }

  async settle(signal, seconds, from) {
    for (let i = 0; i < seconds * 2; i++) {
      signal?.throwIfAborted();
      await sleep(500);
      const s = await this.call('session_status');
      if (s.state === from || s.state === 'paused') continue;
      if (s.state === 'terminated') return 'The user stopped it. Stop here.';
      return from === 'paused' ? 'The user moved the mouse or typed, so that step was skipped. Look again before going on.' : null;
    }
    return from === 'paused' ? 'The user has taken over. Stop here.' : 'The user did not approve it. Stop here.';
  }

  stop() { const p = this.p; this.p = null; if (p) { try { p.stdin.end(); } catch { /* gone */ } setTimeout(() => p.kill(), 300); } }
}
module.exports = { DeskDive, sleep };

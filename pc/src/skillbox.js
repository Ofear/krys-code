'use strict';
/** Where the script of a skill runs: a worker of its own in an empty page, with no internet, no files and nothing on the screen. A worker has no page to change, no windows to open and no calls from page to page.
 *  All it can reach is what it was handed, and Krys' tools through one door. Each run gets a new page, and the page is gone when the run ends. A script that never ends is stopped; the time it waits for a tool, and so maybe for the user, is not counted. The same as SkillBox.java. */
const DOOR = 'krys-skill-tool';
const PAGE = 'data:text/html,' + encodeURIComponent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:">`);
/** What runs inside the worker, around the script. The same text as in Skills.java. */
const WORKER = "var waiting={},n=0;var krys={tool:function(name,a){return new Promise(function(r){var id=String(++n);waiting[id]=r;postMessage({call:id,name:String(name),args:JSON.stringify(a===undefined?{}:a)});});}};onmessage=function(e){var d=e.data;if(d.back){var r=waiting[d.back];delete waiting[d.back];if(r)r(d.text);return;}var f;try{f=new (Object.getPrototypeOf(async function(){}).constructor)('input','krys',d.code);}catch(x){postMessage({fail:String(x&&x.message||x)});return;}f(d.input,krys).then(function(v){var t;try{t=typeof v==='string'?v:v===undefined?'':JSON.stringify(v);}catch(x){postMessage({fail:String(x&&x.message||x)});return;}postMessage({done:t===undefined?'':t});},function(x){postMessage({fail:String(x&&x.message||x)});});};";
/** What runs in the page: it starts the worker and passes on its calls for a tool. */
const start = (code, input) => `new Promise((yes, no) => { const w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER)}], { type: 'text/javascript' })));
  w.onerror = e => no(new Error(e.message || 'it has a mistake in it.'));
  w.onmessage = e => { const d = e.data; if (d.call) krysHost.call(d.name, JSON.parse(d.args)).then(t => w.postMessage({ back: d.call, text: t }), x => w.postMessage({ back: d.call, text: "That didn't work: " + x.message })); else if ('done' in d) yes(d.done); else no(new Error(d.fail)); };
  w.postMessage({ code: ${JSON.stringify(code)}, input: ${JSON.stringify(String(input))} }); })`;
class SkillBox {
  /** make(): a new hidden window in a store of its own. ipc: where the page's calls arrive. patience: how long a script may work. */
  constructor({ make, ipc, patience = 20000 }) { Object.assign(this, { make, ipc, patience, line: Promise.resolve() }); }
  /** One at a time, so that a call from a page can only belong to the run that is on. */
  run(code, input, call, signal) { const r = this.line.then(() => this.once(code, input, call, signal)); this.line = r.catch(() => {}); return r; }
  async once(code, input, call, signal) {
    signal?.throwIfAborted(); const w = await this.make(), c = w.webContents; let waiting = 0, left = this.patience, tick, stuck = false, stop;
    this.ipc.handle(DOOR, async (e, name, args) => { if (e.sender !== c) return ''; waiting++; try { return await call(name, args); } finally { waiting--; } });
    try {
      await w.loadURL(PAGE);
      const work = c.executeJavaScript(start(code, input), false).then(v => ({ v }), e => ({ e }));
      const out = await Promise.race([work, new Promise(r => { tick = setInterval(() => { if (!waiting && (left -= 250) <= 0) r({ stuck: true }); }, 250); }), new Promise(r => { stop = () => r({ stopped: true }); signal?.addEventListener('abort', stop); })]);
      if (out.stopped) { stuck = true; signal.throwIfAborted(); } stuck = !!out.stuck; if (out.stuck) throw new Error(`it worked for more than ${Math.round(this.patience / 1000)} seconds.`); if (out.e) throw new Error(String(out.e.message || out.e).replace(/^Error invoking remote method[^:]*:\s*/, '').replace(/^Script failed to execute[^:]*:?\s*/i, '') || 'it has a mistake in it.');
      return String(out.v ?? '');
    } finally { clearInterval(tick); signal?.removeEventListener('abort', stop); this.ipc.removeHandler(DOOR); if (!w.isDestroyed()) { if (stuck) try { c.forcefullyCrashRenderer(); } catch { /* it goes with the window */ } w.destroy(); } }
  }
}
module.exports = { SkillBox, DOOR, PAGE, WORKER };

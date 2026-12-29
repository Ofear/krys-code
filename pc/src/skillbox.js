'use strict';
/** Where the script of a skill runs: a worker of its own in an empty page that is never shown, so it does not hold up Krys while it works.
 *  It gets what it was handed, it can use fetch, and it reaches Krys' tools through one door. Each run gets a new page, and the page is gone when the run ends or the user stops the work. The same as SkillBox.java. */
const DOOR = 'krys-skill-tool', PAGE = 'data:text/html,';
/** What runs inside the worker, around the script. The same text as in Skills.java. */
const WORKER = "var waiting={},n=0;var krys={tool:function(name,a){return new Promise(function(r){var id=String(++n);waiting[id]=r;postMessage({call:id,name:String(name),args:JSON.stringify(a===undefined?{}:a)});});}};onmessage=function(e){var d=e.data;if(d.back){var r=waiting[d.back];delete waiting[d.back];if(r)r(d.text);return;}var f;try{f=new (Object.getPrototypeOf(async function(){}).constructor)('input','krys',d.code);}catch(x){postMessage({fail:String(x&&x.message||x)});return;}f(d.input,krys).then(function(v){var t;try{t=typeof v==='string'?v:v===undefined?'':JSON.stringify(v);}catch(x){postMessage({fail:String(x&&x.message||x)});return;}postMessage({done:t===undefined?'':t});},function(x){postMessage({fail:String(x&&x.message||x)});});};";
/** What runs in the page: it starts the worker and passes on its calls for a tool. */
const start = (code, input) => `new Promise((yes, no) => { const w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER)}], { type: 'text/javascript' })));
  w.onerror = e => no(new Error(e.message || 'it has a mistake in it.'));
  w.onmessage = e => { const d = e.data; if (d.call) krysHost.call(d.name, JSON.parse(d.args)).then(t => w.postMessage({ back: d.call, text: t }), x => w.postMessage({ back: d.call, text: "That didn't work: " + x.message })); else if ('done' in d) yes(d.done); else no(new Error(d.fail)); };
  w.postMessage({ code: ${JSON.stringify(code)}, input: ${JSON.stringify(String(input))} }); })`;
class SkillBox {
  /** make(): a new hidden window. ipc: where the page's calls arrive. */
  constructor({ make, ipc }) { Object.assign(this, { make, ipc, line: Promise.resolve() }); }
  /** One at a time, so that a call from a page can only belong to the run that is on. */
  run(code, input, call, signal) { const r = this.line.then(() => this.once(code, input, call, signal)); this.line = r.catch(() => {}); return r; }
  async once(code, input, call, signal) {
    signal?.throwIfAborted(); const w = await this.make(), c = w.webContents; let stop, stopped = false;
    this.ipc.handle(DOOR, (e, name, args) => e.sender === c ? call(name, args) : '');
    try {
      await w.loadURL(PAGE);
      const work = c.executeJavaScript(start(code, input), false).then(v => ({ v }), e => ({ e }));
      const out = await Promise.race([work, new Promise(r => { stop = () => r({ stopped: true }); signal?.addEventListener('abort', stop); })]);
      if (out.stopped) { stopped = true; signal.throwIfAborted(); }
      if (out.e) throw new Error(String(out.e.message || out.e).replace(/^Error invoking remote method[^:]*:\s*/, '').replace(/^Script failed to execute[^:]*:?\s*/i, '') || 'it has a mistake in it.');
      return String(out.v ?? '');
    } finally { signal?.removeEventListener('abort', stop); this.ipc.removeHandler(DOOR); if (!w.isDestroyed()) { if (stopped) try { c.forcefullyCrashRenderer(); } catch { /* it goes with the window */ } w.destroy(); } }
  }
}
module.exports = { SkillBox, DOOR, PAGE, WORKER };

'use strict';
/** What the AI costs in tokens, time and money. Numbers only, never what was said. Each device counts its own; the last five weeks are shared between the user's devices. The same shapes as Usage.java.
 *  days: { 'YYYY-MM-DD': { u: { 'what|provider|model': [answers, requests, input, cached, output, thinking, ms, failed, first word ms] }, t: { tool: [times, failed] } } } */
const fs = require('node:fs'), DAY = 864e5, WEEK = 7 * DAY, KEEP = 400, SHARE = 35, LIST = 'https://openrouter.ai/api/v1/models', CALL = .05; // a live call, about, per minute
const WHAT = { ask: 'Your questions', far: 'Asked from another device', agent: 'Other agents', live: 'Live calls', hear: 'Turning speech into text', learn: 'Learning about you', study: 'Improving itself', night: 'Night work', goals: 'Goals', ahead: 'Looking ahead', other: 'Small checks' }, BACK = ['learn', 'study', 'night', 'goals', 'ahead', 'other'];
const day = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const maker = { openai: 'openai', anthropic: 'anthropic', gemini: 'google' }, plain = s => String(s).toLowerCase().replace(/^models\//, '').replace(/-(?:\d{8}|\d{4}-\d\d-\d\d|latest)$/, '').replace(/[._]/g, '-');
const nameOf = (provider, model) => (provider === 'openrouter' ? plain(model).replace(/:.*$/, '') : maker[provider] ? `${maker[provider]}/${plain(model)}` : '');

/** The steps of one answer in words: how long the AI took each time, and how long each tool took. */
const steps = l => l.map(s => s.tool ? `${s.tool} ${(s.ms / 1000).toFixed(1)} s` : `the AI ${(s.ai / 1000).toFixed(1)} s${s.in ? ` (${s.in} tokens in, ${s.cached} reused, ${s.out} out${s.think ? `, ${s.think} of them thinking` : ''})` : ''}${s.web ? `, with ${s.web} web search${s.web === 1 ? '' : 'es'} inside` : ''}`);

class Usage {
  /** share(days): hands this device's last weeks to the shared mind. others(): what the other devices shared. */
  constructor({ file, now = () => Date.now(), share = () => {}, others = () => [], get = async u => (await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(20000) })).json() }) { Object.assign(this, { file, now, share, others, get }); try { this.d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.d = {}; } this.d = { days: {}, prices: {}, asked: 0, last: null, ...this.d }; this.shared = 0; }
  save() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 1500); this.timer.unref?.(); }
  flush() { clearTimeout(this.timer); try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.d), { mode: 0o600 }); fs.renameSync(this.file + '.tmp', this.file); } catch { /* kept for next time */ } }
  today() { const k = day(this.now()); if (!this.d.days[k]) { this.d.days[k] = { u: {}, t: {} }; const all = Object.keys(this.d.days).sort(); for (const o of all.slice(0, -KEEP)) delete this.d.days[o]; } return this.d.days[k]; }
  /** One finished answer. parts: how the first package was made up, in characters. */
  add({ what = 'other', provider = '', model = '', requests = 1, input = 0, cached = 0, output = 0, think = 0, ms = 0, first = 0, failed = false, top = 0, start = 0, parts, pictures = 0, tools = 0, steps = [] }) {
    const k = [what, provider, model].map(s => String(s).replace(/\|/g, '/')).join('|'), u = this.today().u[k] ||= [0, 0, 0, 0, 0, 0, 0, 0, 0];
    [failed ? 0 : 1, requests, input, cached, output, think, Math.round(ms), failed ? 1 : 0, Math.round(first)].forEach((n, i) => { u[i] += Number(n) || 0; });
    if ((what === 'ask' || what === 'far') && start && parts) { // the package of the last question, in tokens: what the AI counted, divided the way the characters were
      const sum = Object.values(parts).reduce((a, b) => a + b, 0) || 1, p = Object.fromEntries(Object.entries(parts).map(([n, c]) => [n, Math.round(start * c / sum)]));
      this.d.last = { t: this.now(), provider, model, start, top: Math.max(top, start), parts: { ...p, work: Math.max(0, top - start) }, input, cached, output, think, requests, tools, ms: Math.round(ms), pictures, first: Math.round(first), steps };
    }
    this.save(); if (this.now() - this.shared > 600000) { this.shared = this.now(); this.share(this.recent()); }
  }
  tool(name, failed) { const t = this.today().t[name] ||= [0, 0]; t[0]++; if (failed) t[1]++; this.save(); }
  recent(n = SHARE) { const from = day(this.now() - (n - 1) * DAY); return Object.fromEntries(Object.entries(this.d.days).filter(([k]) => k >= from)); }
  /** Context sizes and list prices, from a public list, once a week. Nothing about the user is sent. */
  async prices(models) {
    const want = [...new Set(models.map(([p, m]) => nameOf(p, m)).filter(Boolean))]; if (!want.length || this.now() - this.d.asked < WEEK && want.every(w => w in this.d.prices) || this.now() - (this.tried || 0) < 300000) return false; this.tried = this.now();
    let l; try { l = (await this.get(LIST)).data; } catch { return false; } if (!Array.isArray(l)) return false;
    const by = new Map(l.map(x => [plain(x.id), x])); for (const w of want) { const x = by.get(w), n = v => Math.max(0, Number(v) || 0) * 1e6; this.d.prices[w] = x ? { ctx: Number(x.context_length) || 0, in: n(x.pricing?.prompt), cached: x.pricing?.input_cache_read ? n(x.pricing.input_cache_read) : n(x.pricing?.prompt), out: n(x.pricing?.completion) } : null; }
    this.d.asked = this.now(); this.save(); return true;
  }
  /** The words for the AI, with the prices of what was used. */
  async told(days) { await this.prices(this.models()); return this.words(days); }
  price(provider, model) { return this.d.prices[nameOf(provider, model)] || null; }
  models() { return [...new Set([this.d.days, ...this.others().map(o => o.days || {})].flatMap(d => Object.values(d)).flatMap(d => Object.keys(d.u || {})))].map(k => k.split('|').slice(1)).filter(([p, m]) => p && m); }
  /** Dollars for one line, or null when its price is not known. */
  cost(k, u) { const [w, p, m] = k.split('|'); if (w === 'live') return u[6] / 60000 * CALL; if (w === 'hear') return null; const c = this.price(p, m); return c ? ((u[2] - u[3]) * c.in + u[3] * c.cached + u[4] * c.out) / 1e6 : p === 'custom' ? 0 : null; }
  /** Everything together, over the last days, from every device. */
  sum(days = 30) {
    const from = day(this.now() - (days - 1) * DAY), z = () => ({ n: 0, req: 0, in: 0, cached: 0, out: 0, think: 0, ms: 0, failed: 0, first: 0, cost: 0, unknown: false }), all = z(), what = {}, model = {}, device = {}, tool = {}, by = {};
    for (const o of [{ name: 'This device', days: this.d.days }, ...this.others()]) for (const [d, v] of Object.entries(o.days || {})) { if (d < from) continue;
      for (const [k, u] of Object.entries(v.u || {})) { const [w, , m] = k.split('|'), c = this.cost(k, u); for (const x of [all, what[w] ||= z(), model[m] ||= z(), device[o.name] ||= z(), by[d] ||= z()]) { ['n', 'req', 'in', 'cached', 'out', 'think', 'ms', 'failed', 'first'].forEach((f, i) => { x[f] += u[i] || 0; }); if (c === null) x.unknown ||= w !== 'hear'; else x.cost += c; } }
      for (const [n, t] of Object.entries(v.t || {})) { const x = tool[n] ||= [0, 0]; x[0] += t[0]; x[1] += t[1]; } }
    return { all, what, model, device, tool, by };
  }
  month() { const n = new Date(this.now()).getDate(); return this.sum(n).all.cost; }
  /** In words, for Krys itself. */
  words(days = 7) {
    const s = this.sum(days), $ = c => `$${c < 1 ? c.toFixed(3) : c.toFixed(2)}`, line = (n, x) => `${n}: ${x.n} answers, ${x.req} requests, ${x.in} tokens in (${x.cached} of them cached), ${x.out} out${x.cost ? `, about ${$(x.cost)}` : ''}`, l = this.d.last, a = s.what.ask, top = o => Object.entries(o).sort((a, b) => b[1].cost - a[1].cost || b[1].in - a[1].in);
    return `Your own usage in the last ${days} day${days === 1 ? '' : 's'}, counted by the app; money is an estimate from public list prices, not the bill.\n${line('Together', s.all)}\nBy purpose:\n${top(s.what).map(([k, x]) => '- ' + (k === 'live' ? `Live calls: ${Math.round(x.ms / 60000)} minutes, about ${$(x.cost)}` : line(WHAT[k] || k, x))).join('\n') || '- nothing yet'}\nBy model:\n${top(s.model).map(([k, x]) => '- ' + line(k, x)).join('\n') || '- nothing yet'}\nBy device:\n${top(s.device).map(([k, x]) => '- ' + line(k, x)).join('\n') || '- nothing yet'}${a?.n ? `\nA question took ${(a.ms / a.n / 1000).toFixed(1)} seconds and ${(a.req / a.n).toFixed(1)} requests on average; the first words came after ${(a.first / a.n / 1000).toFixed(1)} seconds.` : ''}\nTools used most: ${Object.entries(s.tool).sort((a, b) => b[1][0] - a[1][0]).slice(0, 12).map(([n, [t, f]]) => `${n} ${t}${f ? ` (${f} failed)` : ''}`).join(', ') || 'none'}${l ? `\nThe last question: ${l.top} tokens at its largest${this.price(l.provider, l.model)?.ctx ? ` of the ${this.price(l.provider, l.model).ctx} the model can take` : ''}; at the start: ${Object.entries(l.parts).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ')}.${l.steps?.length ? `\nWhere its ${(l.ms / 1000).toFixed(1)} seconds went, step by step: ${steps(l.steps).join('; ')}.` : ''}` : ''}`;
  }
  view() { return { name: this.name || '', days: this.recent(), others: this.others(), last: this.d.last, prices: Object.fromEntries(this.models().map(([p, m]) => [`${p}|${m}`, this.price(p, m)])), call: CALL, month: this.month() }; }
}
module.exports = { Usage, WHAT, BACK, nameOf, steps };

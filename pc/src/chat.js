'use strict';
const { byId } = require('./providers');
const MAX_STEPS = 40, MAX_HISTORY = 24;
class ApiError extends Error { constructor(status, m) { super(m); this.status = status; } }
const parse = s => { try { return JSON.parse(s) || {}; } catch { return {}; } };
const errText = e => (e && e.error && e.error.message) || (e && e.message) || (e && typeof e.error === 'string' && e.error) || 'The request failed.';
const image = b64 => 'data:image/jpeg;base64,' + b64;

/** One conversation with one provider. ask() streams the answer and runs tools until the model is finished. */
class Chat {
  constructor(provider, base) { this.provider = provider; this.base = base; this.history = []; }

  /** what: what it is for. meter gets the numbers of every answer, also of one that failed or was stopped. */
  async ask(o) {
    const m = this.used = { requests: 0, input: 0, cached: 0, output: 0, think: 0, start: 0, top: 0, first: 0, tools: 0, steps: [] }, t = performance.now(), onText = o.onText || (() => {}), len = x => typeof x === 'string' ? x.length : JSON.stringify(x || '').length; let failed = true;
    try { const r = await this.ask_({ ...o, onText: d => { m.first ||= performance.now() - t; onText(d); }, onSearch: () => { this.webs = (this.webs || 0) + 1; o.onSearch?.(); } }); failed = false; return r; }
    finally { try { if (m.requests || failed && !o.signal?.aborted) Chat.meter?.({ ...m, failed, what: o.what || 'other', provider: this.provider.id, model: o.model, ms: performance.now() - t, pictures: (o.images || []).length, parts: { instructions: Math.max(0, len(o.system) - (o.known || 0)), memory: o.known || 0, abilities: o.tools ? len(o.tools.specs) : 0, conversation: this.sent || 0, question: len(o.question) + (o.images || []).length * 4000 } }); } catch { /* counting must never break an answer */ } }
  }
  /** One request's own count, in whichever words this provider uses. */
  count(u) {
    const m = this.used, ms = Math.round(performance.now() - (this.sentAt || performance.now())); if (!u) { m.requests++; this.step({ ai: ms }); return; } const d = u.input_tokens_details || u.prompt_tokens_details || {}, cached = (d.cached_tokens || 0) + (u.cache_read_input_tokens || 0), input = (u.input_tokens ?? u.prompt_tokens ?? 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    m.requests++; m.input += input; m.cached += cached; m.output += u.output_tokens ?? u.completion_tokens ?? 0; m.think += (u.output_tokens_details || u.completion_tokens_details || {}).reasoning_tokens || 0; m.start ||= input; m.top = Math.max(m.top, input);
    this.step({ ai: ms, in: input, cached, out: u.output_tokens ?? u.completion_tokens ?? 0, think: (u.output_tokens_details || u.completion_tokens_details || {}).reasoning_tokens || 0 });
  }
  /** Where the time of this answer went, one line for each request to the AI and each tool: the numbers only, never what was said. */
  step(s) { if (s.ai !== undefined && this.webs) { s.web = this.webs; this.webs = 0; } if (this.used.steps.length < 80) this.used.steps.push(s); }
  async ask_({ key, model, system, search, question, images = [], tools, onText = () => {}, onSearch = () => {}, signal }) {
    this.sent = JSON.stringify(this.history).length;
    const run = async withTools => {
      const cx = { key, model, system, search: search && this.provider.search, tools: withTools, signal, answer: '', acted: false,
        onSearch, add: s => { if (s) { cx.answer += s; onText(s); } }, gap: () => { if (cx.answer && !/\s$/.test(cx.answer)) cx.add(' '); } };
      cx.run = async (name, args) => { signal?.throwIfAborted(); cx.acted = true; this.used.tools++; const from = performance.now(); try { return await withTools.run(name, args); } finally { this.step({ tool: String(name).slice(0, 40), ms: Math.round(performance.now() - from) }); signal?.throwIfAborted(); } };
      try { return [await this[this.provider.format]([...this.history, { role: 'user', content: images.length ? this.shown(question, images) : question }], cx), cx]; }
      catch (e) { e.acted = cx.acted; throw e; }
    };
    let stop, cx;
    try { [stop, cx] = await run(tools); }
    catch (e) { // some models, mostly small local ones, can't use tools: answer without them
      if (!tools || e.acted || e.status === 401 || !(e instanceof ApiError) || !/tool|function/i.test(e.message)) throw e;
      [stop, cx] = await run(null);
    }
    signal?.throwIfAborted();
    let text = cx.answer.trim();
    if (stop === 'refusal') return text || "Sorry, I can't help with that one.";
    if (!text && cx.acted) text = stop === 'steps' ? 'I stopped, because this was taking too many steps.' : 'I went through the steps, but I have nothing to confirm the result with.';
    if (!text) throw new Error('The answer came back empty. Try asking again.');
    this.history.push({ role: 'user', content: question }, { role: 'assistant', content: text });
    while (this.history.length > MAX_HISTORY) this.history.splice(0, 2);
    return text;
  }

  /** A question with pictures, the way each provider wants it. */
  shown(q, images) {
    const f = this.provider.format;
    return f === 'responses' ? [{ type: 'input_text', text: q }, ...images.map(b => ({ type: 'input_image', detail: 'high', image_url: image(b) }))]
      : f === 'messages' ? [...images.map(b => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b } })), { type: 'text', text: q }] : [{ type: 'text', text: q }, ...images.map(b => ({ type: 'image_url', image_url: { url: image(b) } }))];
  }

  headers(key) {
    return this.provider.format === 'messages' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : key ? { authorization: 'Bearer ' + key } : {};
  }

  async open(path, key, body, signal, headers = { 'content-type': 'application/json' }) {
    let r;
    try {
      this.sentAt = performance.now(); r = await fetch(this.base + path, { method: body ? 'POST' : 'GET', headers: { ...this.headers(key), ...(body ? headers : {}) }, redirect: 'error', signal,
        body: !body ? undefined : typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body) });
    } catch (e) { if (signal?.aborted) throw e; throw new Error(`I can't reach ${this.provider.name} right now.`); }
    if (r.ok) return r;
    if (r.status === 401) throw new ApiError(401, `${this.provider.name} didn't accept that API key. Check it in the settings.`);
    let j = parse(await r.text()); if (Array.isArray(j)) j = j[0];
    throw new ApiError(r.status, Object.keys(j).length ? errText(j) : `${this.provider.name} returned error ${r.status}.`);
  }

  async *events(path, cx, body) {
    const r = await this.open(path, cx.key, body, cx.signal), dec = new TextDecoder();
    let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
        const line = buf.slice(0, i);
        if (line.startsWith('data:')) { const d = line.slice(5).trim(); if (d === '[DONE]') { yield { done: true }; return; } yield JSON.parse(d); }
      }
    }
  }

  async responses(input, cx) {
    const { tools } = cx, ts = [];
    if (cx.search) ts.push({ type: 'web_search' });
    for (const t of tools?.specs || []) ts.push({ type: 'function', ...t, strict: false });
    for (let n = 0; n < MAX_STEPS; n++) {
      const body = { model: cx.model, instructions: cx.system, input, stream: true, store: false };
      if (ts.length) body.tools = ts;
      if (/^gpt-6/.test(cx.model)) body.reasoning = { effort: 'low' };
      if (/^(gpt-[5-9]|o\d)/.test(cx.model)) body.include = ['reasoning.encrypted_content'];
      const items = []; let finished = false;
      for await (const e of this.events('/responses', cx, body)) {
        if (e.type === 'response.output_text.delta' || e.type === 'response.refusal.delta') cx.add(e.delta);
        else if (e.type === 'response.web_search_call.in_progress') cx.onSearch();
        else if (e.type === 'response.output_item.done') items.push(e.item);
        else if (e.type === 'response.completed') { this.count(e.response?.usage); finished = true; break; }
        else if (e.type === 'response.incomplete') { this.count(e.response?.usage); return 'end'; }
        else if (e.type === 'response.failed') throw new Error(errText(e.response));
        else if (e.type === 'error') throw new Error(errText(e));
      }
      if (!finished) throw new Error('The connection dropped mid-answer.');
      const calls = items.filter(i => i.type === 'function_call');
      input.push(...items.filter(i => i.type !== 'reasoning' || i.encrypted_content));
      if (!calls.length) return 'end';
      for (const c of calls) {
        const r = await cx.run(c.name, parse(c.arguments));
        input.push({ type: 'function_call_output', call_id: c.call_id, output: r.jpeg
          ? [{ type: 'input_text', text: r.text }, { type: 'input_image', detail: 'high', image_url: image(r.jpeg) }] : r.text });
      }
      this.trim(input, i => i.type === 'function_call_output' && Array.isArray(i.output), i => { i.output = i.output[0].text; });
      cx.gap();
    }
    return 'steps';
  }

  async messages(messages, cx) {
    const ts = cx.search ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] : [];
    for (const t of cx.tools?.specs || []) ts.push({ name: t.name, description: t.description, input_schema: t.parameters });
    let content = [];
    for (let n = 0; n < MAX_STEPS; n++) {
      const blocks = [], use = {}; let stop = '', finished = false;
      const body = { model: cx.model, max_tokens: 4096, stream: true, system: cx.system, messages: content.length ? [...messages, { role: 'assistant', content }] : messages };
      if (ts.length) body.tools = ts;
      for await (const e of this.events('/messages', cx, body)) {
        if (e.type === 'message_start') Object.assign(use, e.message?.usage);
        else if (e.type === 'content_block_start') {
          const b = blocks[e.index] = { ...e.content_block, _s: '' };
          if (b.type === 'server_tool_use') cx.onSearch();
          if (b.type === 'text' && e.index && blocks[e.index - 1]?.type !== 'text') cx.gap();
        } else if (e.type === 'content_block_delta') {
          const b = blocks[e.index], d = e.delta;
          if (d.type === 'text_delta') { b._s += d.text; cx.add(d.text); }
          else if (d.type === 'input_json_delta') b._s += d.partial_json;
          else if (d.type === 'thinking_delta') b._s += d.thinking;
          else if (d.type === 'signature_delta') b.signature = d.signature;
          else if (d.type === 'citations_delta') (b.citations ||= []).push(d.citation);
        } else if (e.type === 'message_delta') { stop = e.delta.stop_reason || stop; if (e.usage?.output_tokens) use.output_tokens = e.usage.output_tokens; }
        else if (e.type === 'message_stop') { if (use.output_tokens !== undefined || use.input_tokens) this.count(use); finished = true; break; }
        else if (e.type === 'error') throw new Error(errText(e));
      }
      if (!finished) throw new Error('The connection dropped mid-answer.');
      for (const { _s, ...b } of blocks.filter(Boolean)) {
        if (b.type === 'text') { if (!_s) continue; b.text = _s; }
        else if (b.type === 'thinking') b.thinking = _s;
        else if (b.type.endsWith('tool_use') && _s) b.input = parse(_s);
        content.push(b);
      }
      if (stop === 'pause_turn') continue;
      if (stop !== 'tool_use') return stop;
      const results = [];
      for (const b of content.filter(b => b.type === 'tool_use')) {
        const r = await cx.run(b.name, b.input || {});
        results.push({ type: 'tool_result', tool_use_id: b.id, content: [{ type: 'text', text: r.text },
          ...(r.jpeg ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: r.jpeg } }] : [])] });
      }
      messages.push({ role: 'assistant', content }, { role: 'user', content: results });
      this.trim(messages.flatMap(m => Array.isArray(m.content) ? m.content : []), b => b.type === 'tool_result' && b.content.length > 1, b => b.content.length = 1);
      content = [];
      cx.gap();
    }
    return 'steps';
  }

  async chat(messages, cx) {
    messages = [{ role: 'system', content: cx.system }, ...messages];
    const ts = cx.search && this.provider.id === 'openrouter' ? [{ type: 'openrouter:web_search' }] : [];
    for (const t of cx.tools?.specs || []) ts.push({ type: 'function', function: t });
    for (let n = 0; n < MAX_STEPS; n++) {
      const body = { model: cx.model, messages, stream: true, ...(this.noCount ? {} : { stream_options: { include_usage: true } }) }, calls = [], open = {}, from = cx.answer.length;
      if (ts.length) body.tools = ts;
      let finish = null, use = null, ev = this.events('/chat/completions', cx, body), head;
      try { head = await ev.next(); } catch (e) { if (this.noCount || !(e instanceof ApiError) || !/stream_options|include_usage/i.test(e.message)) throw e; this.noCount = true; delete body.stream_options; ev = this.events('/chat/completions', cx, body); head = await ev.next(); } // some local servers can't count
      for (let it = head; !it.done; it = await ev.next()) { const e = it.value; if (e.usage) use = e.usage;
        if (e.done) { finish ||= 'end'; break; }
        if (e.error) throw new Error(errText(e));
        const c = e.choices?.[0]; if (!c) continue;
        if (c.delta?.content) cx.add(c.delta.content);
        (c.delta?.tool_calls || []).forEach((d, at) => {
          const i = d.index ?? at; let call = open[i];
          if (!call || (d.id && call.id && d.id !== call.id)) calls.push(call = open[i] = { id: d.id || 'call_' + calls.length, type: 'function', function: { name: '', arguments: '' } });
          for (const k in d) if (!['index', 'id', 'type', 'function'].includes(k)) call[k] = d[k]; // Gemini needs its signature sent back
          if (d.function?.name && !call.function.name) call.function.name = d.function.name;
          call.function.arguments += d.function?.arguments || '';
        });
        if (c.finish_reason) finish = c.finish_reason === 'content_filter' ? 'refusal' : 'end';
      }
      if (!finish) throw new Error('The connection dropped mid-answer.'); this.count(use);
      if (!calls.length) return finish;
      messages.push({ role: 'assistant', content: cx.answer.slice(from) || null, tool_calls: calls });
      const pictures = [];
      for (const c of calls) {
        const r = await cx.run(c.function.name, parse(c.function.arguments));
        messages.push({ role: 'tool', tool_call_id: c.id, content: r.text });
        if (r.jpeg) pictures.push({ type: 'image_url', image_url: { url: image(r.jpeg) } });
      }
      if (pictures.length) messages.push({ role: 'user', content: [...pictures, { type: 'text', text: 'The screenshot you asked for.' }], _shot: true });
      this.trim(messages, m => m._shot, m => { delete m._shot; m.content = '(older screenshot removed)'; });
      for (const m of messages) if (m._shot) Object.defineProperty(m, '_shot', { value: true, enumerable: false, configurable: true });
      cx.gap();
    }
    return 'steps';
  }

  /** Keeps only the three newest screenshots, so that long tasks stay quick and cheap. */
  trim(list, has, drop) { list.filter(has).slice(0, -3).forEach(drop); }

  async models(key) {
    const r = await this.open(this.provider.format === 'messages' ? '/models?limit=100' : '/models', key);
    return (await r.json()).data.sort((a, b) => (b.created || 0) - (a.created || 0)).map(m => m.id.replace(/^models\//, ''))
      .filter(id => !/embed|whisper|tts|dall-e|image|moderation|transcribe|realtime|audio|sora|veo|imagen|rerank/i.test(id));
  }

  /** OpenAI only: speech in any language to { text, language }. */
  async transcribe(key, wav, signal) {
    const b = '----companion' + Math.random().toString(16).slice(2), part = n => `--${b}\r\nContent-Disposition: form-data; name=${n}`;
    const body = Buffer.concat([Buffer.from(`${part('"model"')}\r\n\r\ngpt-transcribe\r\n${part('"response_format"')}\r\n\r\njson\r\n`
      + `${part('"prompt"')}\r\n\r\nA question to an assistant called Krys (כריס), in any language, most often English or Hebrew.\r\n`
      + `${part('"file"; filename="question.wav"')}\r\nContent-Type: audio/wav\r\n\r\n`), Buffer.from(wav), Buffer.from(`\r\n--${b}--\r\n`)]);
    const r = await (await this.open('/audio/transcriptions', key, body, signal, { 'content-type': 'multipart/form-data; boundary=' + b })).json();
    return { text: (r.text || '').trim(), language: r.languages?.[0]?.code || '' };
  }
}
module.exports = { Chat, ApiError, openai: () => new Chat(byId('openai'), byId('openai').base) };

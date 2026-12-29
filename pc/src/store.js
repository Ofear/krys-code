'use strict';
const fs = require('node:fs'), path = require('node:path');
const { PROVIDERS, checkBase, byId } = require('./providers');
const FEMALE = ['marin', 'coral', 'sage', 'shimmer', 'alloy'], MALE = ['cedar', 'ash', 'ballad', 'echo', 'verse'];
const DEFAULTS = { provider: 'openai', about: '', gender: 0, voice: 'system', style: 0, size: 150, captions: true, speak: true, follow: false, talk: 'live', liveVoice: '',
  search: true, actions: true, control: true, ask: 'own', cli: 'read', learn: true, door: false, doorLan: false, doorKnows: false, helper: false, reach: false, night: 3, guess: true, improve: true, proof: true, seen: false, seenPics: false, seenNot: '', seenDays: 90, seenUse: false, tellMe: 'speak', rules: 'watch', notice: true, early: true, drift: true, screenToken: '', checked: null, shortcut: 'Control+Alt+Space', startup: true, startupSet: false, budget: 0 };
/** Settings in one JSON file; keys go through the system keychain. */
class Store {
  constructor(dir, safe) {
    this.file = path.join(dir, 'settings.json'); this.safe = safe;
    try { this.d = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.d = {}; }
  }
  get(k) { return this.d[k] ?? DEFAULTS[k]; }
  set(k, v) {
    if (!(k in DEFAULTS) && !/^(model|base)_[a-z]+$|^[xy]$/.test(k)) return;
    this.d[k] = v; if (/^model_/.test(k)) (this.d.times ||= {})[k] = Date.now();
    if (k === 'gender' && this.d.voice && this.d.voice !== 'system' && !this.voices().includes(this.d.voice)) this.d.voice = v === 2 ? MALE[0] : FEMALE[0];
    this.save();
  }
  save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.d, null, 1), { mode: 0o600 }); fs.renameSync(this.file + '.tmp', this.file); }
  hasKey(id) { return !!this.d.keys?.[id]; }
  key(id) { const k = this.d.keys?.[id]; if (!k) return ''; try { return this.safe.decryptString(Buffer.from(k, 'base64')); } catch { return ''; } }
  /** A key saved under another keychain entry can't be read back; asking for it again beats failing later. */
  dropUnreadableKeys() {
    for (const id of Object.keys(this.d.aside || {})) { const was = this.d.keys?.[id]; this.d.keys = { ...this.d.keys, [id]: this.d.aside[id] }; if (this.key(id) && !was) { delete this.d.aside[id]; this.save(); } else if (was) this.d.keys[id] = was; else delete this.d.keys[id]; } // the keychain was only locked last time
    for (const id of Object.keys(this.d.keys || {})) if (!this.key(id)) { (this.d.aside ||= {})[id] = this.d.keys[id]; delete this.d.keys[id]; this.save(); }
  }
  /** What approved devices share: AI keys, and which model goes with each. */
  shared() {
    const o = {}, t = this.d.times || {}; for (const p of PROVIDERS) { if (p.custom) continue; if (this.hasKey(p.id) && this.key(p.id)) o['key_' + p.id] = { t: t['key_' + p.id] || 1, v: this.key(p.id) }; else if (t['key_' + p.id]) o['key_' + p.id] = { t: t['key_' + p.id], v: '' }; const m = 'model_' + p.id; if (this.d[m]) o[m] = { t: t[m] || 1, v: this.d[m] }; } return o;
  }
  takeShared(news) {
    for (const [k, { t, v }] of Object.entries(news)) { const m = /^(key|model)_([a-z]+)$/.exec(k), p = m && PROVIDERS.find(p => p.id === m[2] && !p.custom); if (!p || typeof v !== 'string') continue;
      if (m[1] === 'model') this.d[k] = v; else if (v) try { this.setKey(p.id, v); } catch { continue; } else this.dropKey(p.id); (this.d.times ||= {})[k] = t; }
    if (this.missing(this.provider())) { const p = PROVIDERS.find(p => !this.missing(p)); if (p) this.d.provider = p.id; } this.save();
  }
  setKey(id, key) {
    if (this.d.aside) delete this.d.aside[id];
    if (!this.safe.isEncryptionAvailable()) throw new Error('This computer has no keychain to store the key in. On Linux, install gnome-keyring or KWallet.');
    this.d.keys = { ...this.d.keys, [id]: this.safe.encryptString(key).toString('base64') }; (this.d.times ||= {})['key_' + id] = Date.now(); this.save();
  }
  dropKey(id) { if (this.d.keys?.[id]) { delete this.d.keys[id]; (this.d.times ||= {})['key_' + id] = Date.now(); this.save(); } }
  liveVoices() { const g = this.get('gender'), f = ['marin', 'gleam', 'halo', 'willow', 'pearl'], m = ['meridian', 'vesper', 'ripple', 'stone']; return g === 1 ? f : g === 2 ? m : [...f, ...m]; }
  liveVoice() { const v = this.get('liveVoice'), l = this.liveVoices(); return l.includes(v) ? v : l[0]; }
  voices() { const g = this.get('gender'); return ['system', ...(g !== 2 ? FEMALE : []), ...(g !== 1 ? MALE : [])]; }
  voice() { const v = this.get('voice'); return this.hasKey('openai') && this.voices().includes(v) ? v : 'system'; }
  provider() { return byId(this.get('provider')); }
  model(p) { return this.d['model_' + p.id] ?? p.model; }
  base(p) { return p.custom ? this.d.base_custom || '' : p.base; }
  missing(p) {
    if (p.custom) { try { checkBase(this.base(p)); } catch (e) { return e.message; } } else if (!this.hasKey(p.id)) return `Add your ${p.name} key first`;
    return this.model(p) ? '' : `Choose a model for ${p.name} first`;
  }
  next(p) { const n = PROVIDERS.length, at = PROVIDERS.indexOf(p); for (let i = 1; i < n; i++) { const q = PROVIDERS[(at + i) % n]; if (!this.missing(q)) return q; } return p; }
  persona() {
    const g = this.get('gender');
    return !g ? '' : g === 1 ? ' Your voice and persona are female. In languages with grammatical gender, such as Hebrew, always speak about yourself in the feminine (for example אני יכולה, אני שמחה).'
      : ' Your voice and persona are male. In languages with grammatical gender, such as Hebrew, always speak about yourself in the masculine (for example אני יכול, אני שמח).';
  }
  voiceStyle() {
    return ['', 'Speak with a female voice. ', 'Speak with a male voice. '][this.get('gender')] + ['Sound natural and friendly, at a brisk conversational pace.', 'Sound calm, warm and unhurried, close to the microphone.',
      'Sound like a poised, highly advanced artificial intelligence: clear, smooth, precise, quietly confident.'][this.get('style')];
  }
}
module.exports = { Store, DEFAULTS };

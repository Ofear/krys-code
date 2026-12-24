'use strict';
/** The services the crystal can ask. format: messages (Anthropic), responses (OpenAI), chat (OpenAI-compatible). */
const PROVIDERS = [
  { id: 'openai', name: 'OpenAI', maker: 'OpenAI', base: 'https://api.openai.com/v1', format: 'responses', search: true, keyHint: 'sk-…', model: '' },
  { id: 'anthropic', name: 'Claude', maker: 'Anthropic', base: 'https://api.anthropic.com/v1', format: 'messages', search: true, keyHint: 'sk-ant-…', model: 'claude-opus-5-6' },
  { id: 'gemini', name: 'Gemini', maker: 'Google', base: 'https://generativelanguage.googleapis.com/v1beta/openai', format: 'chat', search: false, keyHint: 'Google AI Studio key', model: '' },
  { id: 'openrouter', name: 'OpenRouter', maker: '', base: 'https://openrouter.ai/api/v1', format: 'chat', search: true, keyHint: 'sk-or-…', model: '' },
  { id: 'custom', name: 'Custom', maker: '', base: '', format: 'chat', search: false, keyHint: 'Leave empty if it needs none', model: '', custom: true },
];
const LOCAL = /^(localhost|.*\.local|(127|10)(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/;
function checkBase(s) {
  s = String(s || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  let u; try { u = new URL(s); } catch { /* below */ }
  if (!u || !/^https?:$/.test(u.protocol)) throw new Error('Enter a full address, such as http://localhost:11434/v1');
  if (u.protocol === 'http:' && !LOCAL.test(u.hostname)) throw new Error('Use https for addresses outside your own network');
  return s;
}
module.exports = { PROVIDERS, checkBase, byId: id => PROVIDERS.find(p => p.id === id) || PROVIDERS[0] };

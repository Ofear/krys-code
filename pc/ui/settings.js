'use strict';
const app = document.getElementById('app'), stone = new Crystal(document.getElementById('c'));
const phone = () => S.platform === 'android', wide = matchMedia('(min-width: 860px)');
let S = null, page = location.hash.slice(1), drag = null; // page '' is the home screen, on narrow screens only
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k.startsWith('aria') || k === 'role') e.setAttribute(k.replace('aria', 'aria-').toLowerCase(), v); else if (k === 'style') e.style.cssText = v; else e[k] = v; e.append(...kids.filter(k => k !== null && k !== undefined && k !== false)); return e; };
let toastTimer; const toast = t => { const x = document.getElementById('toast'); x.textContent = t; x.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => x.hidden = true, 5000); };
async function call(n, ...a) { const r = await host.call(n, ...a); if (r?.error) { toast(r.error); throw new Error(r.error); } return r?.value; }
const set = async (k, v) => { S = await call('set', k, v); render(); };
const cap = s => s[0].toUpperCase() + s.slice(1);

const toggle = (k, title, note, o = {}) => el('button', { className: 'row' + (o.sub ? ' sub' : ''), role: 'switch', ariaChecked: !!S[k], onclick: () => set(k, !S[k]) }, el('div', {}, el('b', {}, title), note && el('small', {}, note)), el('span', { className: 'sw' }));
const picks = (list, now, pick) => el('div', { className: 'picks', role: 'group' }, ...list.map(([v, name, dot]) => el('button', { className: 'pick cut', ariaPressed: v === now, onclick: () => pick(v) }, dot && el('i'), name)));
const group = (title, note, ...kids) => el('section', {}, title && el('h2', {}, title), note && el('p', {}, note), ...kids.flat());
const lab = t => el('div', { className: 'lab' }, t);
const row = (title, note, side) => el('div', { className: 'row' }, el('div', {}, el('b', {}, title), note && el('small', {}, note)), side);
const button = (t, f, need, of) => el('button', { className: 'btn' + (need ? ' need' : ''), onclick: f, ...(of ? { ariaLabel: `${t}: ${of}` } : {}) }, t);

function sheet(title, items, now, pick, search) {
  const ul = el('ul'), fill = q => ul.replaceChildren(...items.filter(i => i[1].toLowerCase().includes(q)).slice(0, 400).map(([v, t]) => el('li', {}, el('button', { ariaCurrent: v === now, onclick: () => { d.close(); pick(v); } }, t))));
  const d = el('dialog', { onclose: () => d.remove(), onclick: e => e.target === d && d.close() }, el('header', {}, el('h2', {}, title), search && el('input', { placeholder: 'Search', ariaLabel: 'Search', oninput: e => fill(e.target.value.toLowerCase()) })), ul);
  fill(''); document.body.append(d); d.showModal();
}

function who() {
  const p = S.providers.find(x => x.id === S.provider), kids = [];
  if (p.custom) kids.push(lab('Address'), el('div', { className: 'field' }, el('input', { value: p.base, placeholder: 'http://localhost:11434/v1', ariaLabel: 'Address', onchange: e => set('base_custom', e.target.value.trim()) })));
  if (p.id === 'openrouter' || !S.providers.some(x => x.ready)) kids.push(el('div', { className: 'btns' }, el('button', { className: 'btn' + (S.providers.find(x => x.id === 'openrouter').hasKey ? '' : ' need'), onclick: e => busy(e.target, 'Finish in your browser…', () => call('openrouter')) }, S.providers.find(x => x.id === 'openrouter').hasKey ? 'Sign in again' : 'Continue with OpenRouter')), el('p', {}, 'One account for most AI models, with nothing to copy. You pay OpenRouter for what you use.' + (p.id === 'openrouter' ? '' : ' Or use a key you already have:')));
  const key = el('input', { type: 'password', placeholder: p.hasKey ? 'Saved. Paste a new one to replace it' : p.keyHint, ariaLabel: 'API key', autocomplete: 'off', spellcheck: false });
  const save = async () => { if (!key.value.trim()) return; S = await call('setKey', p.id, key.value); render(); toast(`${p.name} key saved`); if (!S.providers.find(x => x.id === p.id).model) models(p); };
  key.onkeydown = e => { if (e.key === 'Enter') save(); };
  kids.push(lab(p.custom ? 'API key, if it needs one' : `${p.name} API key`), el('div', { className: 'field' }, key, button('Save key', save, !p.hasKey && !p.custom)));
  const m = button(p.model ? 'Change' : 'Choose', () => models(p, m), !p.model && (p.hasKey || p.custom));
  kids.push(row(p.model || 'No model chosen', p.search ? 'Can search the web' : "Can't search the web", m));
  return group(null, 'Krys stays the same whichever AI is thinking. A small gem marks the ones that are ready.', picks(S.providers.map(x => [x.id, x.name, x.ready]), S.provider, v => set('provider', v)), ...kids);
}
async function models(p, b) {
  if (b) { b.disabled = true; b.textContent = 'Loading…'; }
  try { const list = await call('models', p.id); if (!list.length) return toast('No models found'); sheet(`${p.name} models`, list.map(m => [m, m]), p.model, v => set('model_' + p.id, v), list.length > 9); }
  catch { /* shown */ } finally { render(); }
}

function voice() {
  const own = phone() ? 'phone' : 'system', sys = S.voice === own, openai = S.providers.find(p => p.id === 'openai').hasKey, need = t => toast(t + ' needs an OpenAI key. Add one under Thinking.');
  return [group('Character', 'Sets which voices you can pick, and how Krys speaks about itself in languages like Hebrew.', picks([[0, 'Neutral'], [1, 'Female'], [2, 'Male']], S.gender, v => set('gender', v))),
    S.liveVoices && group('How you talk', S.talk === 'live' ? 'Like a phone call: you can both talk at once, and cut in whenever you like. OpenAI charges about 5 cents a minute for the call, plus the thinking. Krys hangs up after a quiet minute.' : 'You speak, then Krys answers. Click it to interrupt.',
      picks([['live', 'Live conversation'], ['turns', 'Take turns']], S.talk, v => v === 'live' && !openai ? need('Live conversation') : set('talk', v)),
      S.talk === 'live' && openai && lab('Voice in live conversation'), S.talk === 'live' && openai && picks(S.liveVoices.map(v => [v, cap(v)]), S.liveVoice, v => set('liveVoice', v))),
    group(S.liveVoices ? 'Voice when taking turns' : 'Voice', null,
      picks(S.voices.map(v => [v, v === own ? (phone() ? "Phone's voice" : "Computer's voice") : cap(v)]), S.voice, v => v !== own && !openai ? need('That voice') : set('voice', v)),
      !sys && lab('Speaking style'), !sys && picks([[0, 'Natural'], [1, 'Calm and warm'], [2, 'Futuristic']], S.style, v => set('style', v)),
      el('div', { className: 'btns' }, button('Hear it', () => call('hear', 'en')), button('Hear it in Hebrew', () => call('hear', 'he')),
        phone() && sys && button('Change English voice', () => phoneVoice('en', 'English')), phone() && sys && button('Change Hebrew voice', () => phoneVoice('he', 'Hebrew')))),
    group('Conversation', null,
      phone() && lab('Language you speak'), phone() && picks([[3, 'Any, detected'], [1, 'English'], [2, 'Hebrew'], [0, 'Same as phone']], S.lang, v => v === 3 && !openai ? need('Detecting the language') : set('lang', v)),
      toggle('speak', 'Read answers aloud', 'Off is the same as the mute button next to the answer'), toggle('follow', 'Keep listening after an answer', 'For back and forth without tapping'))];
}
async function phoneVoice(lang, name) { const v = await call('phoneVoices', lang); if (!v.list.length) return toast(`The phone doesn't list any ${name} voices`); sheet(`${name} voice`, v.list, v.now, async x => { await call('pickPhoneVoice', lang, x); call('hear', lang); }); }

function look() {
  const min = phone() ? 64 : 80, max = phone() ? 240 : 320, at = v => `--at:${(v - min) / (max - min) * 100}%`;
  let sent = 0, last;
  const live = v => { size(v); r.style.cssText = at(v); clearTimeout(last); const go = () => { sent = Date.now(); host.call('set', 'size', v); }; if (Date.now() - sent > 60) go(); else last = setTimeout(go, 60); }; // the real crystal follows along
  const r = el('input', { type: 'range', min, max, value: S.size, ariaLabel: 'Crystal size', style: at(S.size), oninput: () => { drag = +r.value; live(drag); }, onchange: () => { clearTimeout(last); drag = null; set('size', +r.value); } });
  return [group('Size', S.running ? 'Shown at its real size. The one on your screen changes too.' : 'Shown at its real size.', r),
    group('On screen', null, toggle('captions', 'Show the text window', S.speak ? 'When off, answers are only spoken' : 'Stays on while answers are not read aloud'),
      phone() && toggle('startup', 'Start with the phone', /xiaomi|redmi|poco|oppo|realme|oneplus|vivo|huawei|honor/i.test(S.maker || '') ? 'The crystal is there after a restart. This phone may also need Autostart allowed for Krys in its own settings' : 'The crystal is there after a restart'),
      phone() && lab('While a video plays'), phone() && picks([[2, 'Hide'], [1, 'Shrink to a spark'], [0, 'Stay']], S.video, v => set('video', v)))];
}
const size = v => document.documentElement.style.setProperty('--size', v + 'px');

function perm(ok, title, note, label, name) { return row(title, note, ok ? el('span', { className: 'good' }, 'On') : button(label || 'Allow', () => call('permission', name), true)); }
/** The self-check: a practice target, found, pressed and typed into for real. Shows what Krys saw. */
let proof = null, checking = false;
const TRY = 'Krys שלום 42', wait = ms => new Promise(r => setTimeout(r, ms));
async function phoneCheck() {
  const r = { see: false, click: false, type: false, jpeg: '', problem: '' }; let hit = false;
  const b = el('button', { ariaLabel: 'Practice button', style: 'background:#ff00c8;height:90px;width:100%;border:0;border-radius:0;display:block', onclick: () => hit = true });
  const i = el('input', { ariaLabel: 'Practice field', autocomplete: 'off', style: 'background:#00e65a;height:90px;width:100%;border:0;border-radius:0;color:#000;margin-top:14px;padding:0 16px' });
  const d = el('dialog', { className: 'practice' }, el('p', {}, 'Krys is pressing and typing here to check itself.'), b, i); document.body.append(d); d.showModal(); document.activeElement?.blur();
  const look = async () => { r.jpeg = await call('checkLook'); const p = new Image(); p.src = 'data:image/jpeg;base64,' + r.jpeg; await p.decode(); const c = el('canvas', { width: p.width, height: p.height }), x = c.getContext('2d'); x.drawImage(p, 0, 0); return { w: p.width, h: p.height, d: x.getImageData(0, 0, p.width, p.height).data }; };
  const find = (p, R, G, B) => { let n = 0, x = 0, y = 0; for (let k = 0; k < p.d.length; k += 4) if (Math.abs(p.d[k] - R) < 45 && Math.abs(p.d[k + 1] - G) < 45 && Math.abs(p.d[k + 2] - B) < 45) { n++; x += k / 4 % p.w; y += Math.floor(k / 4 / p.w); } return n > 300 ? [Math.round(x / n), Math.round(y / n)] : null; };
  try {
    await wait(900); let p = await look(), at = find(p, 255, 0, 200);
    if (!at) { r.problem = 'A picture came back, but not of this screen.'; return r; }
    r.see = true; await call('checkTap', ...at); await wait(900); r.click = hit;
    if (!hit) { r.problem = 'The tap never reached the button. If the crystal is over it, move it and try again.'; return r; }
    await wait(1100); p = await look(); at = find(p, 0, 230, 90);
    if (at) { r.problem = await call('checkType', ...at, TRY) || ''; await wait(500); r.type = i.value === TRY; if (!r.type && !r.problem) r.problem = i.value ? `It typed "${i.value}" instead of "${TRY}".` : 'The typing never reached the field.'; }
    await wait(1100); await look();
  } catch (e) { r.problem = r.problem || e.message; } finally { d.close(); d.remove(); }
  return r;
}
const runCheck = async () => { checking = true; proof = null; render(); try { proof = phone() ? await phoneCheck() : await call('check'); if (proof.state) S = proof.state; } catch { /* shown */ } checking = false; render(); };
function checked() {
  const r = proof, line = (ok, t) => el('div', { className: 'proof' + (ok ? ' ok' : '') }, el('b', {}, ok ? 'Works' : 'Failed'), t);
  return [row('Check that it works', S.checked && !r ? `Last time: ${S.checked.see && S.checked.click && S.checked.type ? 'everything worked' : S.checked.problem || 'something failed'}` : 'Krys looks, clicks and types in a practice window, then shows you the proof', el('button', { className: 'btn', disabled: checking, onclick: runCheck }, checking ? 'Checking…' : 'Check')),
    r && el('div', { className: 'proofs' }, line(r.see, 'Seeing the screen'), line(r.click, phone() ? 'Tapping' : 'Clicking'), line(r.type, 'Typing, English and Hebrew')), r?.problem && el('p', { role: 'status' }, r.problem),
    r?.jpeg && el('figure', { className: 'seen' }, el('img', { src: 'data:image/jpeg;base64,' + r.jpeg, alt: 'What Krys saw' }), el('figcaption', {}, 'What Krys saw just now'))];
}
const macSwitch = (which, title, note) => row(title, note, S.macNeeds === null || which === 'screen' && S.macNeeds === 'hands' ? el('span', { className: 'good' }, 'On') : button('Allow', async () => { S = await call('macAllow', which); render(); }, true));
const rules = () => [lab('Newer safety rules'), picks([['watch', 'Only note'], ['on', 'On']], S.rules, v => set('rules', v)),
  el('p', { style: 'color:var(--fog);margin-bottom:12px' }, `With these, “just do it” counts for the request it was said in, working on its own for good is turned on only here, keys, passwords and card numbers stay on this device, only a device known here may ask this one, a request that runs in circles is stopped, on a computer the commands it runs by itself can’t reach your keys and logins, and a step that reaches out after reading something from outside gets a second look by your AI, which costs a little. ${S.rules === 'on' ? 'They are on.' : `For now they only note what they would have changed: ${S.watched || 0} time${S.watched === 1 ? '' : 's'} in the last 7 days.`}`)];
function reach() {
  if (S.platform === 'android') return group(null, 'It looks at the screen only when a request needs it, and never fills in passwords.',
    toggle('actions', 'Use the phone', 'Media, volume, apps, timers and more'),
    S.actions && lab('Ask me first'),
    S.actions && picks([['own', 'Only what matters'], ['risky', 'Every risky step'], ['task', 'Once per request'], ['every', 'Before every step']], S.ask, v => set('ask', v)),
    S.actions && el('p', { style: 'color:var(--fog);margin-bottom:12px' }, S.ask === 'own' ? 'It works on its own. No fixed rule asks you: Krys itself decides when something is important enough to ask you first.' : S.ask === 'task' ? 'It asks once in each request before it uses the screen. Steps that look like sending, paying or deleting still ask.' : S.ask === 'every' ? 'It asks before every tap, press and typing.' : 'Steps that look like sending, paying or deleting ask. Saying “just do it” lets it carry on by itself for a while.'),
    ...(S.actions && S.ask !== 'own' ? rules() : []),
    S.actions && perm(S.perms.screen, 'See and use the screen', S.perms.screen ? null : 'In the list that opens, look for Krys under Installed apps or Downloaded apps', 'Allow', 'screen'),
    S.actions && !S.perms.screen && row('Greyed out in that list?', 'On its app page, tap the three dots and choose Allow restricted settings', button('App page', () => call('permission', 'app'))),
    S.actions && S.perms.screen && S.pictures && checked(),
    S.actions && perm(S.perms.brightness, 'Change brightness', null, 'Allow', 'brightness'), toggle('search', 'Search the web'));
  return group(null, 'It looks at the screen only when a request needs it, and what it sees goes to the AI you chose. Passwords are always yours to type.',
    toggle('actions', 'Use the computer', 'Media, volume, apps, links and timers'),
    S.actions && S.hands && toggle('control', 'See the screen and use mouse and keyboard', S.portal ? 'Your desktop asks for permission the first time: turn on "Allow Remote Interaction", then press Share. Click the crystal to stop' : 'Works through DeskDive. Move the mouse at any time to take over'),
    S.actions && !S.hands && row('Screen control is missing', 'This build has no DeskDive for your type of processor'),
    S.mac && S.actions && S.hands && S.control && macSwitch('screen', 'Screen Recording', 'Turn on Krys in the list that opens, then open Krys again'), S.mac && S.actions && S.hands && S.control && macSwitch('hands', 'Accessibility', 'Lets it use the mouse and keyboard'),
    S.actions && S.hands && S.control && checked(),
    S.actions && S.hands && S.control && lab('Ask me first'),
    S.actions && S.hands && S.control && picks([['own', 'Only what matters'], ['risky', 'Every risky step'], ['task', 'Once per request'], ['every', 'Before every step']], S.ask, v => set('ask', v)),
    S.actions && S.hands && S.control && el('p', { style: 'color:var(--fog);margin-bottom:12px' }, S.ask === 'own' ? 'It works on its own. No fixed rule asks you: Krys itself decides when something is important enough to ask you first.' : 'Steps that look like sending, paying, deleting or running commands ask. Saying “just do it” lets it carry on by itself for a while.'),
    ...(S.actions && S.hands && S.control && S.ask !== 'own' ? rules() : []),
    toggle('search', 'Search the web'));
}
const keyName = s => s.replace('Control', 'Ctrl').split('+').join(' ');
/** Waits for the next key combination and uses it. Plain letters are refused, because they would stop working everywhere else. */
function recordKeys(b) {
  const was = b.textContent; b.textContent = 'Press the keys now'; b.focus();
  const end = () => { removeEventListener('keydown', key, true); b.removeEventListener('blur', end); b.textContent = was; };
  const key = e => { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') return end(); if (/^(Control|Shift|Alt|Meta|AltGraph|Fn|OS)$/.test(e.key)) return;
    const c = e.code, k = /^Key[A-Z]$/.test(c) ? c[3] : /^Digit\d$/.test(c) ? c[5] : /^F\d+$/.test(c) ? c : { Space: 'Space', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Backquote: '`' }[c];
    const m = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    if (!k) return toast("Krys can't use that key"); if (!/^F\d/.test(k) && !m.some(x => x !== 'Shift')) return toast('Add Ctrl, Alt or Super to that key');
    end(); set('shortcut', [...m, k].join('+')); };
  addEventListener('keydown', key, true); b.addEventListener('blur', end);
}
function shortcut() {
  return group(null, null, lab('Keyboard shortcut'), picks([['Control+Alt+Space', 'Ctrl Alt Space'], ['Control+Shift+Space', 'Ctrl Shift Space'], ['F9', 'F9'], ...(['Control+Alt+Space', 'Control+Shift+Space', 'F9'].includes(S.shortcut) ? [] : [[S.shortcut, keyName(S.shortcut)]])], S.shortcut, v => set('shortcut', v)),
    button('Use other keys', e => recordKeys(e.currentTarget)),
    !S.shortcutOk && row('This shortcut is not active', S.wayland ? 'Your desktop would not take it. Add a shortcut in its keyboard settings that runs Krys with --ask' : 'Another app may be using it. Pick a different one'),
    toggle('startup', S.os === 'win32' ? 'Start with Windows' : 'Start when I log in', 'Krys is then there from the beginning. No window opens'));
}
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return !t ? 'Not yet' : m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }); };
const busy = async (b, t, f) => { b.disabled = true; b.textContent = t; try { S = (await f()) || S; } catch { /* shown */ } render(); };
function together() {
  const m = S.mind, kids = [];
  if (m.on) kids.push(row(m.error ? 'Not in sync' : 'In sync', m.error || `Last checked: ${ago(m.at)}`, el('button', { className: 'btn', onclick: e => busy(e.target, 'Syncing…', () => call('syncNow')) }, 'Sync now')),
    el('div', { className: 'btns', style: 'margin-top:12px' }, button('Disconnect this device', async () => { S = await call('disconnect'); render(); }),
      el('button', { className: 'btn', onclick: e => e.target.dataset.sure ? busy(e.target, 'Erasing…', () => call('erase')) : (e.target.dataset.sure = 1, e.target.textContent = `Erase from ${m.where} and disconnect all? Press again`) }, 'Erase the synced copy')));
  else if (S.joining) kids.push(...(/\d/.test(S.joining)
    ? [lab('Now say yes on a device that already has Krys'), el('div', { className: 'code' }, S.joining), el('p', {}, 'Open Krys there. It asks whether to let this one in, and should show the same number.'),
      el('div', { className: 'btns' }, button('Cancel', stopGoogle), el('button', { className: 'btn', onclick: e => e.target.dataset.sure ? google(true) : (e.target.dataset.sure = 1, e.target.textContent = 'Erase the old memory for good? Press again') }, 'No other device? Start fresh'))]
    : [row(S.joining === 'browser' ? (phone() ? 'Choose your Google account' : 'Finish in your browser') : 'Looking for your other devices…', 'This page notices by itself', button('Cancel', stopGoogle))]));
  else kids.push(el('div', { className: 'btns' }, el('button', { className: 'btn need big', onclick: () => google() }, 'Continue with Google')));
  return group(null, m.on ? `The same conversations, memories, voice and AI keys on every device you allow. They travel through ${m.where === 'Google' ? 'a hidden folder in your Google Drive' : 'a hidden page in your GitHub account'}, locked so that only your devices can read them.`
    : 'One Krys on your phone and computers, with the same memory. It keeps a hidden folder in your Google Drive, locked so that only devices you allow can read it.', ...kids,
    S.reach !== undefined && m.on && m.where === 'Google' && toggle('reach', 'Let my other devices use this one', S.reach ? `On your other devices, ask Krys to do something on ${S.myName}. Risky steps ask you there. It doesn't work while this one is locked` : 'So you can ask from there to have something done here'),
    ...(S.devices || []).map(d => row(d.name, Date.now() - d.t < 900000 ? 'Ready. Just ask for something on it' : 'Not seen lately. It may be off or asleep')),
    ...(S.known || []).map(d => row(d.name, d.ok ? 'Known here by its own key' : 'It asked to use this one. Not allowed yet', el('span', {}, !d.ok && el('button', { className: 'btn', ariaLabel: 'Allow ' + d.name, onclick: async () => { S = await call('allowDevice', d.id); render(); } }, 'Allow'), ' ', el('button', { className: 'btn', ariaLabel: 'Forget ' + d.name, onclick: async () => { S = await call('forgetDevice', d.id); render(); } }, 'Forget')))));
}
const google = async fresh => { try { S = await call('google', fresh); toast(S.mind.on ? 'Connected. Krys is the same here now.' : ''); } catch { /* shown */ } render(); }, stopGoogle = async () => { S = await call('googleCancel'); render(); };
/** What may be done without asking. */
function allowed() {
  if (!S.permits) return null;
  return group('Allowed without asking', S.permits.length ? 'Only on this device, and only when you ask for it yourself.' : S.ask === 'own' ? 'Krys works on its own here, so nothing in this list is needed.' : 'Nothing. When Krys asks, choose “Always allow” or say it. Paying, deleting, installing, publishing and passwords always need your yes.',
    ...S.permits.map(p => el('div', { className: 'row' }, el('div', { dir: 'auto' }, cap(p.label), el('small', {}, `Since ${new Date(p.t).toLocaleDateString()}${p.n ? `, used ${p.n} time${p.n === 1 ? '' : 's'}` : ', not used yet'}`)), el('button', { className: 'btn', ariaLabel: 'Stop allowing ' + p.label, onclick: async () => { S = await call('dropPermit', p.key); render(); } }, 'Ask again'))));
}
function memory() {
  const add = el('input', { ariaLabel: 'Something to remember', dir: 'auto', placeholder: 'Something Krys should always know', onkeydown: e => e.key === 'Enter' && save() });
  const save = async () => { if (add.value.trim()) { S = await call('remember', add.value.trim()); render(); } };
  return group('What Krys remembers', S.mind.locked ? 'Some of its memory was locked when Krys started, because your system’s password store was closed. Nothing is lost: quit Krys and open it again.' : S.mind.memories.length ? null : 'Nothing yet. Say "remember that…", or add something here.',
    ...S.mind.memories.map(x => el('div', { className: 'row' }, el('div', { dir: 'auto' }, x.text, (x.learned || x.read || x.before) && el('small', {}, [x.learned && 'Worked out from what you said', x.read && 'From something Krys read, with your yes', x.before && 'Before: ' + x.before].filter(Boolean).join('. '))), el('button', { className: 'btn', ariaLabel: 'Forget: ' + x.text, onclick: async () => { S = await call('forget', x.id); render(); } }, 'Forget'))),
    el('div', { className: 'field', style: 'margin-top:14px' }, add, button('Add', save)),
    S.learn !== undefined && toggle('learn', 'Learn from conversations', 'After a few exchanges, your AI picks lasting facts from your own words. It uses one short extra request'),
    S.mind.history !== undefined && row('Everything said', S.mind.history ? `${S.mind.history} exchange${S.mind.history === 1 ? '' : 's'} Krys can look back at` : 'Nothing yet', S.mind.history ? el('button', { className: 'btn', onclick: e => e.target.dataset.sure ? busy(e.target, 'Erasing…', () => call('wipeHistory')) : (e.target.dataset.sure = 1, e.target.textContent = 'Erase on all devices? Press again') }, 'Erase') : null),
    row('Conversation', S.mind.turns ? `${S.mind.turns} recent exchange${S.mind.turns === 1 ? '' : 's'} in mind` : 'A fresh start', S.mind.turns ? button('New chat', async () => { S = await call('newChat'); render(); }) : null));
}
let add = { server: '', key: '', agent: '', token: '' };
/** Services with a Connect button. A few need something first: a key, or for Google a one-time setup. */
let opened = '', given = {}, changing = false;
function services() {
  const on = n => S.servers.find(s => s.service === n), box = (k, label, o = {}) => { const i = el('input', { ariaLabel: label, value: given[k] || '', autocomplete: 'off', spellcheck: false, oninput: () => given[k] = i.value, ...o }); return el('div', { className: 'field' }, i); };
  const go = (s, key) => e => { const b = e.target, wait = s.key || s.open; b.textContent = wait ? 'Connecting…' : 'Finish in your browser…'; b.disabled = !!wait; // a tab that was closed: press again
    call('connectService', s.name, key).then(v => { S = v || S; const x = on(s.name); if (x?.on) { opened = ''; given = {}; toast(`${s.name} is connected`); } else if (x?.error) toast(x.error); render(); }, render); }, page_ = u => call('openSource', u);
  const first = s => s.client && (!S.googleReady || changing) ? 'google' : s.key ? 'key' : '', steps = ['Open Google Cloud and make a project, or choose one.', 'Turn on these: Gmail API, Gmail MCP API, Google Calendar API, Calendar MCP API, Google Drive API, Drive MCP API.', 'Make an OAuth client of the type Desktop app, for your personal use. Say that it is for an AI agent.', 'Paste its ID and its secret here. You do this once, for all three.'];
  const more = s => first(s) === 'key' ? [el('p', {}, `${s.name} gives you a key for this. Make one, and paste it here.`), el('div', { className: 'btns' }, button('Get a key', () => page_(s.key))), box('key', s.name + ' key', { type: 'password', placeholder: 'Key' }), el('div', { className: 'btns' }, el('button', { className: 'btn need', onclick: e => go(s, given.key)(e) }, 'Connect'))]
    : [el('p', {}, 'Google lets an app into your mail only when the app is registered. For your own use this is free and takes some minutes.'), el('ol', { className: 'long' }, ...steps.map(t => el('li', {}, t))), el('div', { className: 'btns' }, button('Open Google Cloud', () => page_('https://console.cloud.google.com/auth/clients'))), box('gid', 'Client ID', { placeholder: 'Client ID' }), box('gsecret', 'Client secret', { type: 'password', placeholder: 'Client secret' }),
      el('div', { className: 'btns' }, el('button', { className: 'btn need', onclick: async e => { S = await call('googleClient', given.gid, given.gsecret); changing = false; opened = ''; given = {}; render(); } }, 'Save'))];
  const line = s => { const x = on(s.name), need = first(s); return el('div', { className: 'item' }, row(s.name, x ? x.error || (x.on ? `Connected. ${x.tools} things it can do` : 'Connecting…') : s.about, x && !x.signin ? el('span', {}, x.error && el('button', { className: 'btn need', ariaLabel: 'Try again: ' + s.name, onclick: e => busy(e.target, 'Trying…', () => call('retryServers')) }, 'Try again'), x.error && ' ', el('button', { className: 'btn', ariaLabel: 'Disconnect ' + s.name, onclick: async () => { S = await call('removeServer', x.name); render(); } }, 'Disconnect'))
      : el('button', { className: 'btn' + (x ? ' need' : ''), ariaLabel: `${x ? 'Sign in to' : 'Connect'} ${s.name}`, onclick: need ? () => { opened = opened === s.name ? '' : s.name; render(); } : go(s) }, x ? 'Sign in' : 'Connect')), ...(opened === s.name && need && (!x || x.signin || changing) ? more(s) : [])); };
  return [group('', 'Connect a service, and Krys can use it when you ask, and in its own work at night. You sign in on the service’s own page, in your browser. Each device connects by itself.'), ...S.services.map(g => group(g.title, '', ...g.list.map(line), g.list[0].client && S.googleReady && !changing && el('div', { className: 'btns' }, button('Change the Google setup', () => { changing = true; opened = g.list[0].name; render(); })))), group('Something else?', 'Any service with an MCP server works too. Add its address under Connections.', el('div', { className: 'btns' }, button('Open Connections', () => goto('links'))))];
}
const RULES = [['changes', 'Before changes'], ['always', 'Every time'], ['never', 'Never']];
function links() {
  const box = (k, label, o = {}) => { const i = el(o.tag || 'input', { ariaLabel: label, value: add[k], autocomplete: 'off', spellcheck: false, oninput: () => add[k] = i.value, ...o }); return i; }, pc = !phone();
  return [pc && group('Claude can ask Krys', 'Claude on this computer can ask your Krys for help. ' + (S.ask === 'own' ? 'Krys does it as if you had asked.' : 'Anything it would do needs your yes.'), toggle('helper', 'Let Claude ask Krys', S.helper ? S.doorError || 'Restart the Claude app once' : 'Adds Krys to the Claude app'),
    S.helper && el('div', { className: 'btns' }, button('Copy setup for another app', () => { call('helperCopy'); toast('Copied. It works in any app that takes MCP servers'); }))),
  group('Tools from other services', (pc ? 'Paste an MCP server\'s JSON, its link, or the command that starts it. Only add ones you trust: they run with your access.' : 'MCP servers with a web address. Add ones that run as a program on your computer instead.'),
    ...S.servers.map(s => el('div', { className: 'item' }, row(s.name, s.error || (s.on ? `${s.tools} tool${s.tools === 1 ? '' : 's'}. ${s.where}` : 'Connecting…'), el('span', {}, s.signin && el('button', { className: 'btn need', ariaLabel: 'Sign in to ' + s.name, onclick: e => { if (S.services.some(g => g.list.some(x => x.name === s.service && x.key))) { opened = s.service; return goto('services'); } e.target.textContent = 'Finish in your browser…'; call('signInServer', s.name).then(v => { S = v || S; render(); }, render); } }, 'Sign in'), s.signin && ' ', el('button', { className: 'btn', ariaLabel: 'Remove ' + s.name, onclick: async () => { S = await call('removeServer', s.name); render(); } }, 'Remove'))),
      lab('Ask me'), picks(RULES, s.ask, async v => { S = await call('serverRule', s.name, v); render(); }))),
    S.servers.some(s => s.error) && el('div', { className: 'btns' }, el('button', { className: 'btn', onclick: e => busy(e.target, 'Trying…', () => call('retryServers')) }, 'Try again')),
    el('div', { className: 'field', style: 'margin-top:14px' }, box('server', 'Server to add', pc ? { tag: 'textarea', rows: 3, placeholder: 'npx -y @modelcontextprotocol/server-filesystem ~/Documents' } : { placeholder: 'https://example.com/mcp' })), !pc && el('div', { className: 'field' }, box('key', 'Key', { type: 'password', placeholder: 'Key, if it needs one' })),
    el('div', { className: 'btns' }, el('button', { className: 'btn need', onclick: e => busy(e.target, 'Connecting…', async () => { const v = await call('addServer', add.server, add.key); add.server = add.key = ''; return v; }) }, 'Add server'))),
  pc && group('Command line', 'Krys can write and run any command. ' + (S.ask === 'own' ? 'They run without a question, because it works on its own. What it did shows each one afterwards.' : 'You see the exact text first, except for simple ones that only look, such as listing files.'), picks(S.ask === 'own' ? [['off', 'Off'], ['read', 'On']] : [['off', 'Off'], ['read', 'Ask, except for looking'], ['always', 'Ask every time']], S.ask === 'own' && S.cli === 'always' ? 'read' : S.cli, v => set('cli', v))),
  group('Agents Krys can ask', 'Any agent that speaks A2A.', ...S.agents.map(a => el('div', { className: 'item' }, row(a.name, a.about || a.url, el('button', { className: 'btn', ariaLabel: 'Remove ' + a.name, onclick: async () => { S = await call('removeAgent', a.name); render(); } }, 'Remove')), lab('Ask me before sending'), picks([['ask', 'Every time'], ['never', 'Never']], a.ask, async v => { S = await call('agentRule', a.name, v); render(); }))),
    el('div', { className: 'field', style: 'margin-top:14px' }, box('agent', 'Agent address', { placeholder: 'https://agent.example.com' })), el('div', { className: 'field' }, box('token', 'Agent token', { type: 'password', placeholder: 'Token, if it needs one' })),
    el('div', { className: 'btns' }, el('button', { className: 'btn need', onclick: e => busy(e.target, 'Finding it…', async () => { const v = await call('addAgent', add.agent, add.token); add.agent = add.token = ''; return v; }) }, 'Add agent'))),
  pc && group('Agents that can talk to Krys', S.ask === 'own' ? 'They get answers, and Krys does what they ask as if you had asked.' : 'They get answers. Anything on this computer, or about you, needs your yes on the screen.', toggle('door', 'Let other agents in', S.doorError || (S.door ? S.doorUrl : 'Off')),
    S.door && S.doorUrl && el('div', { className: 'btns' }, button('Copy address', () => { call('doorCopy', 'url'); toast('Address copied'); }), button('Copy token', () => { call('doorCopy', 'token'); toast('Token copied. Give it only to agents you trust'); }), button('New token', async () => { S = await call('doorNew'); toast('The old token no longer works'); render(); })),
    S.door && toggle('doorLan', 'Reach it from your home network', 'Off means only programs on this computer. On sends the token unencrypted over your network'), S.door && toggle('doorKnows', 'Share what Krys remembers', 'Agents with the token can ask about you'))];
}
function about() {
  const t = el('textarea', { value: S.about, ariaLabel: 'About you', dir: 'auto', placeholder: 'Your name, how you like answers, details it can use to fill in forms', onchange: () => call('set', 'about', t.value) });
  return group('About you', 'Sent with every question, to whichever AI is thinking.', t);
}

const when = t => { const d = new Date(t), n = new Date(), days = Math.round((new Date(d).setHours(0, 0, 0, 0) - n.setHours(0, 0, 0, 0)) / 864e5), h = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })) + ', ' + h; };
const copyBtn = (text, label = 'Copy', of = '') => text && el('button', { className: 'btn', ...(of ? { ariaLabel: `${label}: ${of}` } : {}), onclick: async e => { const b = e.currentTarget; await call('copy', text); b.textContent = 'Copied'; setTimeout(() => { b.textContent = label; }, 1500); } }, label);
const long = (label, text) => { const d = el('details', {}, el('summary', {}, label)); d.append(el('p', { className: 'long', dir: 'auto' }, text)); return d; };
const drop = (x, label, name) => el('button', { className: 'btn', ariaLabel: `${label}: ${name}`, onclick: async () => { S = await call('dropItem', x.id); render(); } }, label);
const TASK = { working: 'Being done now', waiting: 'Needs your yes', queued: 'Waiting for its turn', stopped: 'Stopped before the end', failed: 'Did not work', done: 'Done' };
const STEP = { now: '● ', done: '✓ ', failed: '✕ ', stopped: '– ' }, stepWords = l => l.map(s => STEP[s.s] + s.x + (s.s === 'now' ? '' : ` (${s.ms < 60000 ? Math.floor(s.ms / 1000) + ' s' : Math.round(s.ms / 60000) + ' min'})`)).join('\n');
/** What is being done, what comes next, and how the rest ended. */
function tasks() {
  const L = S.tasks || [], of = (...s) => L.filter(t => s.includes(t.state)), do_ = (t, w) => async () => { S = await call('task', t.id, w); render(); }, add = el('input', { ariaLabel: 'A task for later', dir: 'auto', placeholder: 'Something to do when it is free', onkeydown: e => e.key === 'Enter' && put() });
  const put = async (device = '') => { if (!add.value.trim()) return add.focus(); const v = add.value; add.value = ''; S = await call('addTask', v, device); render(); };
  const card = t => el('div', { className: 'item' }, row(t.q, [TASK[t.state], t.name && (t.dev !== S.me || (S.devices || []).length > 0) && 'On the ' + t.name, when(t.ended || t.started || t.at), t.step && !t.log?.length && 'Last step: ' + t.step, t.why].filter(Boolean).join('. ')), t.log?.length > 0 && (t.state === 'working' ? el('p', { className: 'long', dir: 'auto' }, stepWords(t.log)) : long(`The steps (${t.log.length})`, stepWords(t.log))), t.ask && el('p', { className: 'long', dir: 'auto' }, t.ask), t.a && long('The result', t.a),
    el('div', { className: 'btns' }, ...[t.state === 'waiting' && button('Yes, go ahead', do_(t, 'yes'), true, t.q), t.state === 'working' && t.dev === S.me && button('Stop', async () => { S = await call('stopTask'); render(); }), /^(?:stopped|failed|waiting)$/.test(t.state) && button('Do it again', do_(t, 'again'), t.state === 'stopped', t.q), copyBtn(t.a, 'Copy the result', t.q), t.state !== 'working' && button(t.state === 'queued' ? 'Take it off' : t.state === 'waiting' ? 'No' : 'Clear', do_(t, 'drop'), false, t.q)].filter(Boolean)));
  const part = (title, l, none) => (l.length || none) && group(title, '', ...(l.length ? l.map(card) : [el('p', { className: 'none' }, none)]));
  return [group('', 'Everything you asked for that is more than a question. Nothing gets lost: not when something fails, and not when Krys is closed.', el('div', { className: 'field' }, add), el('div', { className: 'btns' }, button('Add to the queue', () => put(), true), ...(S.devices || []).map(d => button('Do it on ' + d.name, () => put(d.name))))),
    part('Now', of('working'), 'Nothing is being done right now.'), part('Needs you', of('waiting')), part('In the queue', of('queued').sort((a, b) => a.at - b.at)), part('Not finished', of('stopped', 'failed')), part('Done', of('done'))].filter(Boolean);
}

/** Every conversation and what was done in it, from all devices. Asked for page by page, because it can be long. */
let H = { query: '', device: '', list: null, more: false, devices: [], total: 0, busy: false }, typed = 0;
async function loadHistory(further) {
  const last = H.list?.[H.list.length - 1], ask = { query: H.query, device: H.device, before: further && last ? last.t : 0 }, run = H.run = {}; H.busy = true;
  try { const r = await call('history', ask); if (H.run !== run) return; H = { ...H, ...r, list: further ? [...H.list, ...r.list] : r.list, at: S.mind.history }; } catch { if (H.run === run) H.list = H.list || []; } finally { if (H.run === run) { H.busy = false; if (page === 'history') render(); } }
}
function history_() {
  if ((!H.list || H.at !== S.mind.history && !H.query && H.list.length <= 30) && !H.busy) loadHistory();
  const find = el('input', { id: 'find', type: 'search', value: H.query, ariaLabel: 'Search everything said', dir: 'auto', placeholder: 'Search', oninput: () => { H.query = find.value; clearTimeout(typed); typed = setTimeout(() => loadHistory(), 350); } }), out = []; let day = '';
  for (const x of H.list || []) {
    const d = when(x.t).split(',').slice(0, -1).join(','), own = x.q.startsWith('(nothing was asked'), q = own ? '' : x.q; if (d !== day) out.push(el('h2', { className: 'day' }, day = d));
    out.push(el('article', { className: 'talk' }, el('small', {}, [new Date(x.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), x.d && 'on the ' + x.d, own && 'Krys brought this up', x.s === 'failed' && 'This did not work', x.s === 'stopped' && 'Stopped before the end'].filter(Boolean).join(', ')), q && el('b', { dir: 'auto' }, q), x.a && el('p', { className: 'long', dir: 'auto' }, x.a), x.did?.length > 0 && long(`What it did (${x.did.length})`, x.did.map(d => '• ' + d).join('\n')), el('div', { className: 'btns' }, copyBtn([q, x.a].filter(Boolean).join('\n\n'), 'Copy', q || x.a), ...(H.confirm === x.id ? [button('Yes, delete', async () => { S = await call('deleteHistory', x.id); H.list = H.list.filter(y => y.id !== x.id); H.total = Math.max(0, H.total - 1); H.at = S.mind.history; H.confirm = null; render(); }, false, q || x.a), button('Cancel', () => { H.confirm = null; render(); }, false, q || x.a)] : [button('Delete', () => { H.confirm = x.id; render(); }, false, q || x.a)]))));
  }
  return [group('', S.mind.on ? 'Everything you and Krys said, and what it did, from all your linked devices.' : 'Everything you and Krys said on this device, and what it did. Link your devices to see all of them here.', el('div', { className: 'field' }, find), H.devices.length > 1 && picks([['', 'All devices'], ...H.devices.map(d => [d, cap(d)])], H.device, v => { H.device = v; H.list = null; render(); })),
    ...(out.length ? out : [el('p', { className: 'none' }, H.busy || !H.list ? 'Looking…' : H.query ? 'Nothing like that was said.' : 'Nothing yet.')]), H.more && el('div', { className: 'btns' }, button('Show older', () => loadHistory(true)))].filter(Boolean);
}
/** What Krys brought up by itself, and how it does that. */
function messages() {
  return [group('', '', ...(S.news.length ? S.news.map(n => el('div', { className: 'item' }, row(n.title, [n.fresh && 'New', when(n.t), n.from && 'From your ' + n.from].filter(Boolean).join('. '), el('button', { className: 'btn', ariaLabel: 'Clear ' + n.title, onclick: async () => { S = n.id ? await call('dropNote', n.id) : await call('dropNews', n.t); render(); } }, 'Clear')), n.text && long('Read it', n.text), el('div', { className: 'btns' }, copyBtn(n.copy || n.text, n.copy ? 'Copy the draft' : 'Copy', n.title)))) : [el('p', { className: 'none' }, 'No messages.')])),
    group('How Krys tells you', phone() ? 'When a task ends, or something you wait for happens, also when you have not opened the app. While the phone sleeps this can take up to 20 minutes. Do not disturb and silent mode are always respected.' : 'When a task ends, or something you wait for happens. If you are not at this computer, your phone tells you.', picks([['speak', 'Show it and say it'], ['show', 'Show it silently'], ['quiet', 'Only leave a message']], S.tellMe, v => set('tellMe', v)),
      phone() && S.perms.post === false && perm(false, 'Notifications', 'Android blocks them, so nothing can reach you while the crystal is away', 'Allow', 'post'))].filter(Boolean);
}
/** Everything it carries for the user, in one place. */
function self() {
  const L = S.life, empty = t => el('p', { className: 'none' }, t), some = (l, f, t) => l.length ? l.map(x => el('div', { className: 'item' }, ...f(x).filter(Boolean))) : [empty(t)];
  return [group('Promises', 'Say “I promised Dana the numbers by Friday”. A draft is waiting before it is due.', ...some(L.promise, p => [row(p.what, [p.to && `To ${p.to}`, p.due ? when(p.due) : 'No date'].filter(Boolean).join('. '), drop(p, 'Done', p.what)), p.draft && long('The draft', p.draft), p.draft && el('div', { className: 'btns' }, button('Copy the draft', () => { call('copy', p.draft); toast('Copied'); }))], 'Nothing promised right now.')),
    group('Watching', 'Say “tell me when the build is done” and forget about it.', ...some(L.watch, w => [row(w.what, w.last ? 'Last look: ' + w.last : w.how === 'notification' ? 'Waiting for the notification' : 'Not looked yet', drop(w, 'Stop', w.what))], 'Nothing to watch.')),
    phone() && group('Guarding your attention', 'Say “hold my notifications for an hour, except Dana”. Calls and alarms always come through, and afterwards you see everything it held.', perm(S.perms.notices, 'Notification access', 'Needed to hold them, and to wait for a message', 'Allow', 'notices'), S.hold && row(`Quiet until ${when(S.hold.until)}`, `${S.hold.n} held so far`, button('Stop', async () => { S = await call('release'); render(); })), S.hold && S.hold.n > 0 && long('See them', S.hold.list)),
    phone() && group('Before you meet someone', 'A few minutes ahead, your glasses show what you promised them and what you know. Only shown, never spoken.', perm(S.perms.calendar, 'Calendar', 'To know who you are meeting', 'Allow', 'calendar'), S.perms.calendar && toggle('whisper', 'Remind me before meetings', 'Only when there is something to say')),
    group('Tonight', 'Say “look into this tonight”. It works while you are away, and brings the results in the morning.' + (S.ask === 'own' ? '' : ' It can only read and write drafts.'), picks([[-1, 'Off'], [22, '22:00'], [0, 'Midnight'], [3, '03:00']], S.night, v => set('night', v)), ...some(L.night, x => [row(x.what, x.ready ? 'Ready' : 'Waiting for tonight', drop(x, 'Remove', x.what)), x.ready && long('The result', x.result)], 'The list is empty.')),
    group('Routines', phone() ? 'Say “let me show you how I do it”, then do it once.' : 'Show it something once. Next time, say its name.', ...some(L.routine, x => [row(x.name, x.about, drop(x, 'Forget', x.name)), long('The steps', x.steps)], 'None yet.'), el('div', { className: 'field', style: 'margin-top:14px' }, el('input', { id: 'teach', ariaLabel: 'What will you show', placeholder: 'Weekly report', maxLength: 60 })), el('div', { className: 'btns' }, button('Show it', () => { const v = document.getElementById('teach').value.trim(); if (!v) return document.getElementById('teach').focus(); call('teachMe', v); }, true))),
    group('Decisions', 'What you chose, and why. Ask “why did we pick this?” months later, or “what would future me say?”', ...some(L.decision, d => [row(d.what, when(d.at).split(',').slice(0, -1).join(','), drop(d, 'Forget', d.what)), el('p', { className: 'long', dir: 'auto' }, ['Because ' + d.why, d.instead && 'Instead of ' + d.instead, d.outcome && 'How it went: ' + d.outcome].filter(Boolean).join('\n'))], 'None yet.')),
    group('Earning your trust', 'When it asks you something, it also guesses your answer to itself. When it is nearly always right, it offers to stop asking.', toggle('guess', 'Guess my answers', 'It never acts on a guess'), ...S.judged.map(j => row(cap(j.label), `Right ${j.right} of the last ${j.of}`)))];
}
function better() {
  const act = f => async () => { S = await f(); render(); }, all = S.life.idea, of = s => all.filter(i => i.state === s), more = i => [i.compared?.length > 0 && long('What it compared', i.compared.map(c => `${c.option}\n+ ${c.good}${c.bad ? `\n− ${c.bad}` : ''}`).join('\n\n')), i.sources?.length > 0 && el('div', { className: 'btns' }, ...i.sources.map(u => button(u.split('/')[2].replace(/^www\./, ''), () => call('openSource', u))))];
  const card = (i, ...b) => el('div', { className: 'item' }, row(i.title, i.problem), el('p', { className: 'long', dir: 'auto' }, i.change), i.why && el('p', { className: 'long', dir: 'auto' }, 'Why this: ' + i.why), i.state === 'new' && el('p', { className: 'long', dir: 'auto' }, `${i.sure}% sure.${i.weak ? ' Weak point: ' + i.weak : ''}`), ...more(i).filter(Boolean), el('div', { className: 'btns' }, ...b));
  return [group('', 'It keeps the moments it fell short, and ' + (phone() ? 'a computer with Krys studies' : 'studies') + ' them at night: it looks up better ways, compares them, and then tries to prove itself wrong. What survives waits here for you. It uses your AI, at most once a night.', toggle('improve', 'Work on itself', 'Off means it keeps no list of mistakes')),
    group('Waiting for you', '', ...(of('new').length ? of('new').map(i => card(i, button(i.kind === 'way' ? 'Work this way' : i.kind === 'skill' ? 'Keep this skill' : 'Write the request', act(() => call('idea', i.id, true)), true), button('No', act(() => call('idea', i.id, false))))) : [el('p', { className: 'none' }, 'Nothing yet. New ideas come in the morning.')])),
    group('Skills it taught itself', 'When it works out how to do something, it keeps the steps as a skill. A skill is kept with your memories: every device has it, and an update leaves it alone. Say “learn how to do this”.', ...((S.life.skill || []).length ? S.life.skill.map(x => el('div', { className: 'item' }, row(x.name, [x.when, x.script && 'Has a script'].filter(Boolean).join('. '), drop(x, 'Forget', x.name)), long('The steps', x.steps), x.script && long('The script', x.script))) : [el('p', { className: 'none' }, 'None yet.')])),
    of('wanted').length > 0 && group('Needs building', 'These need new code. Ask Krys to write it on a computer that has its code, or give the request to whoever builds it.', ...of('wanted').map(i => card(i, button('Copy the request', () => { call('ideaCopy', i.id); toast('Copied'); }, true), button('Built, or no longer needed', act(() => call('dropItem', i.id)))))),
    group('How it works now', 'What it learned from its mistakes, with your yes. It can never change what needs your permission.', ...(of('on').length ? of('on').map(i => card(i, button('Drop it', act(() => call('idea', i.id, false))))) : [el('p', { className: 'none' }, 'Nothing yet.')])),
    group('Where it fell short', '', ...(S.life.slip.length ? S.life.slip.slice(0, 30).map(s => row(s.what, [cap(s.kind), s.n > 1 && `${s.n} times`, when(s.last || s.at)].filter(Boolean).join('. '), drop(s, 'Remove', s.what))) : [el('p', { className: 'none' }, 'No mistakes noted yet.')]))].filter(Boolean);
}
/** Goals over days, what matters, what it noticed, and early warnings. */
function ahead() {
  const L = S.life, act = f => async () => { S = await f(); render(); }, none = t => el('p', { className: 'none' }, t), field = (id, label, hint, f) => [el('div', { className: 'field', style: 'margin-top:14px' }, el('input', { id, ariaLabel: label, placeholder: hint, dir: 'auto', maxLength: 400, onkeydown: e => e.key === 'Enter' && f() })), el('div', { className: 'btns' }, button(label, f))], val = id => document.getElementById(id).value.trim();
  const word = { active: 'Working on it', waiting: 'Has a question for you', paused: 'Paused', finished: 'Reached' }, mark = { done: '✓', doing: '…', user: '→', todo: '○' }, date = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  const goal = g => { const ans = el('input', { ariaLabel: 'Your answer', dir: 'auto', placeholder: 'Your answer', maxLength: 1500 }), d = (g.plan || []).filter(p => p.state === 'done').length; return el('div', { className: 'item' }, row(g.what, [word[g.state], g.plan?.length && `${d} of ${g.plan.length} steps`, g.log?.length && 'Last step ' + when(g.log[g.log.length - 1].t)].filter(Boolean).join('. ')),
    ...[g.state === 'waiting' && el('p', { className: 'long', dir: 'auto' }, g.ask), g.state === 'waiting' && el('div', { className: 'field' }, ans), g.result && long('The result', g.result), g.plan?.length > 0 && long('The plan', g.plan.map(p => `${mark[p.state]} ${p.what}`).join('\n')), g.log?.length > 0 && long('What it did', g.log.slice().reverse().map(l => `${when(l.t)}\n${l.did}`).join('\n\n')), ...(g.yours || []).map(y => long('For you: ' + y.what, y.draft || 'Nothing to copy, only to do.')),
      el('div', { className: 'btns' }, ...[g.state === 'waiting' && button('Answer', act(() => call('goalDo', g.id, 'answer', ans.value)), true), g.state === 'paused' && button('Go on', act(() => call('goalDo', g.id, 'go')), true), g.result && button('Copy the result', () => { call('copy', g.result); toast('Copied'); }), g.state === 'active' && button('Pause', act(() => call('goalDo', g.id, 'pause'))), drop(g, g.state === 'finished' ? 'Clear' : 'Stop', g.what)].filter(Boolean))].filter(Boolean)); };
  const hint = h => el('div', { className: 'item' }, row(h.title, h.k === 'risk' || h.date ? `Would matter on ${date(h.date)}. ${h.sure}% sure` : when(h.at)), el('p', { className: 'long', dir: 'auto' }, h.why), el('p', { className: 'long', dir: 'auto' }, h.step ? 'What prevents it: ' + h.step : h.offer), h.weak && el('p', { className: 'long', dir: 'auto' }, 'It could be wrong: ' + h.weak), el('div', { className: 'btns' }, button(h.date ? 'Taken care of' : 'Useful', act(() => h.date ? call('dropItem', h.id) : call('hint', h.id, true)), true), button('Not helpful', act(() => call('hint', h.id, false))))), open = l => (l || []).filter(x => x.state === 'new' || x.date && x.state !== 'no').slice(0, 10);
  const add = async () => { if (!val('goal')) return document.getElementById('goal').focus(); S = await call('addGoal', val('goal'), ''); render(); }, aim = async () => { if (!val('aim')) return document.getElementById('aim').focus(); S = await call('addAim', val('aim')); render(); };
  return [group('Goals', `Give it something that takes days. It works on it by itself, step by step, and tells you each evening what it did.${S.ask === 'own' ? ' It does what it can do itself, and leaves you only what it has no way to do.' : ' It can look things up and prepare; sending, buying and booking stay with you.'}${phone() ? ' This phone does it by itself while its battery is above 20%, or your computer does, whichever took it on.' : ''}`, ...(L.goal.length ? L.goal.map(goal) : [none('No goals yet.')]), ...field('goal', 'Take it on', 'Find us a flat in Haifa under 6,000 a month', add)),
    group('What matters to you now', 'Say it in your own words. Once a week it compares this with where your screen time went, and speaks up only if the gap is plain.' + (!phone() && !(S.seen && S.seenUse) ? ' For that it needs Screen memory, and the switch below that lets it look there.' : ''), ...L.aim.map(a => row(a.what, `Since ${date(a.at)}`, drop(a, 'Remove', a.what))), ...field('aim', 'Add', 'Finishing the book', aim)),
    group('It noticed', '', ...(open(L.hint).length ? open(L.hint).map(hint) : [none('Nothing right now.')])),
    group('Caught early', 'Things that could become a problem in weeks or months.', ...(open(L.risk).length ? open(L.risk).map(hint) : [none('Nothing found.')])),
    !phone() && group('What it may do by itself', 'Each of these uses your AI in the background, only to look and think.', toggle('notice', 'Notice what I need', 'At most three times a day, and less if you say no'), toggle('early', 'Look for problems early', 'Once a week, at night'), toggle('drift', 'Tell me when I drift', 'Once a week'), toggle('seenUse', 'Let it look through Screen memory for this', S.seen ? 'Then parts of what was on your screen go to your AI without you asking each time' : 'Turn on Screen memory first. Then parts of what was on your screen go to your AI without you asking each time'))].filter(Boolean);
}
/** Tokens, context, cost and speed, from every device. The numbers come from the app; only the adding up happens here. */
const USE = { ask: 'Your questions', far: 'Asked from another device', agent: 'Other agents', live: 'Live calls', hear: 'Turning speech into text', learn: 'Learning about you', study: 'Improving itself', night: 'Night work', goals: 'Goals', ahead: 'Looking ahead', other: 'Small checks' };
let useDays = 7, usePrices = 0;
const roughly = (c, more) => c > 0 && c < .01 ? cash(c, more) : 'about ' + cash(c, more), many = n => n < 1000 ? String(Math.round(n)) : n < 1e6 ? (n / 1000).toFixed(n < 1e4 ? 1 : 0) + 'k' : (n / 1e6).toFixed(n < 1e7 ? 2 : 1) + 'M', cash = (c, more) => (c > 0 && c < .01 ? 'less than $0.01' : '$' + c.toFixed(2)) + (more ? ' or more' : ''), secs = ms => ms < 60000 ? (ms / 1000).toFixed(1) + ' s' : Math.round(ms / 60000) + ' min';
function useSum(days) {
  const U = S.usage, key = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, from = key(Date.now() - (days - 1) * 864e5), z = () => ({ n: 0, req: 0, in: 0, cached: 0, out: 0, think: 0, ms: 0, failed: 0, first: 0, cost: 0, unknown: false }), all = z(), what = {}, model = {}, device = {}, tool = {}, by = {};
  for (let i = days - 1; i >= 0; i--) by[key(Date.now() - i * 864e5)] = z();
  for (const o of [{ name: 'This device', days: U.days }, ...U.others]) for (const [d, v] of Object.entries(o.days || {})) { if (d < from) continue;
    for (const [k, u] of Object.entries(v.u || {})) { const [w, p, m] = k.split('|'), c = U.prices[`${p}|${m}`], cost = w === 'live' ? u[6] / 60000 * U.call : w === 'hear' ? null : c ? ((u[2] - u[3]) * c.in + u[3] * c.cached + u[4] * c.out) / 1e6 : p === 'custom' ? 0 : null;
      for (const x of [all, what[w] = what[w] || z(), model[m] = model[m] || z(), device[o.name] = device[o.name] || z(), by[d] = by[d] || z()]) { ['n', 'req', 'in', 'cached', 'out', 'think', 'ms', 'failed', 'first'].forEach((f, i) => { x[f] += u[i] || 0; }); if (cost === null) x.unknown = x.unknown || w !== 'hear'; else x.cost += cost; } }
    for (const [n, t] of Object.entries(v.t || {})) { const x = tool[n] = tool[n] || [0, 0]; x[0] += t[0]; x[1] += t[1]; } }
  return { all, what, model, device, tool, by };
}
/** What the numbers say, in plain sentences. Only what is clear enough to act on. */
function useSays(s, last, ctx) {
  const out = [], a = s.all, back = ['learn', 'study', 'night', 'goals', 'ahead', 'other'].reduce((n, k) => n + (s.what[k]?.cost || 0), 0), q = s.what.ask, bad = Object.entries(s.tool).filter(([, [t, f]]) => t >= 4 && f / t >= .25).sort((x, y) => y[1][1] - x[1][1])[0];
  if (a.cost > .02 && back / a.cost > .4) out.push(`${Math.round(back / a.cost * 100)}% of the cost is work Krys does by itself. The switches are under Looking ahead and Getting better.`);
  if (q && q.n >= 5 && q.req / q.n > 6) out.push(`A question takes ${(q.req / q.n).toFixed(1)} requests on average. Teaching a routine for something you ask often makes it quicker and cheaper.`);
  if (a.in > 50000 && a.cached / a.in < .2) out.push(`Only ${Math.round(a.cached / a.in * 100)}% of what is sent is reused from before, which would cost less.`);
  if (bad) out.push(`“${bad[0].replace(/_/g, ' ')}” failed ${bad[1][1]} of ${bad[1][0]} times. Krys looks at this when it works on itself.`);
  if (last && ctx && last.top / ctx > .5) out.push('Your last question filled more than half of what the AI can take in. A new chat starts light again.');
  if (q && q.n >= 5 && q.first / q.n > 6000) out.push(`The first words come after ${secs(q.first / q.n)} on average. A smaller model answers sooner.`);
  return out;
}
function usage() {
  const U = S.usage; if (!U) return [group('', 'Nothing was counted yet.')]; if (Date.now() - usePrices > 600000) { usePrices = Date.now(); call('usagePrices').then(v => { if (v?.usage) { S = v; if (page === 'usage') render(); } }, () => {}); }
  const s = useSum(useDays), a = s.all, l = U.last, p = l && U.prices[`${l.provider}|${l.model}`], ctx = p?.ctx || 0, big = Math.max(1, ...Object.values(s.by).map(x => x.in + x.out)), say = useSays(s, l, ctx), q = s.what.ask;
  const fact = (v, t) => el('div', { className: 'fact' }, el('b', {}, v), el('small', {}, t)), bars = (o, name) => { const e = Object.entries(o).filter(([k]) => k !== 'hear').sort((x, y) => y[1].cost - x[1].cost || y[1].in - x[1].in), top = Math.max(1e-9, ...e.map(([, x]) => x.cost)), topIn = Math.max(1, ...e.map(([, x]) => x.in)); return e.map(([k, x]) => el('div', { className: 'use' }, el('div', {}, el('b', {}, name(k)), el('small', {}, k === 'live' || /^gpt-live/.test(k) ? `${Math.max(1, Math.round(x.ms / 60000))} min, ${roughly(x.cost)}` : `${x.n} answer${x.n === 1 ? '' : 's'}, ${many(x.in + x.out)} tokens${x.cost ? ', ' + roughly(x.cost, x.unknown) : ''}`)), el('i', { style: `width:${Math.max(1, (x.cost ? x.cost / top : x.in / topIn) * 100)}%` }))); };
  const parts = l && [['Instructions', l.parts.instructions], ['What it can do', l.parts.abilities], ['What it knows about you', l.parts.memory], ['The conversation', l.parts.conversation], ['Your question and files', l.parts.question], ['Steps and screenshots on the way', l.parts.work]].filter(x => x[1] > 0), b = el('input', { type: 'number', min: 0, max: 10000, step: 1, value: S.budget || '', placeholder: 'No limit', ariaLabel: 'Monthly limit in dollars', inputMode: 'decimal', onchange: () => set('budget', +b.value || 0) });
  return [group('', '', picks([[1, 'Today'], [7, '7 days'], [30, '30 days']], useDays, v => { useDays = v; render(); }),
      el('div', { className: 'facts' }, fact(cash(a.cost, a.unknown), 'About, from list prices'), fact(many(a.in), 'Tokens sent'), fact(many(a.out), 'Tokens written'), fact(q ? secs(q.ms / Math.max(1, q.n + q.failed)) : '–', 'Per question')),
      useDays > 1 && el('div', { className: 'days', role: 'img', ariaLabel: 'Tokens per day' }, ...Object.entries(s.by).map(([d, x]) => el('i', { title: `${new Date(d + 'T12:00').toLocaleDateString([], { day: 'numeric', month: 'short' })}: ${many(x.in + x.out)} tokens, ${roughly(x.cost)}`, style: `height:${x.in + x.out ? Math.max(4, (x.in + x.out) / big * 100) : 1.5}%` }))), useDays > 1 && el('small', { className: 'axis' }, el('span', {}, `${useDays - 1} days ago`), el('span', {}, big > 1 ? `Busiest day ${many(big)} tokens` : 'Nothing used yet'), el('span', {}, 'Today'))),
    say.length > 0 && group('What stands out', '', ...say.map(t => el('p', { className: 'long' }, t))),
    l && group('How full the last question was', `${many(l.top)} tokens${ctx ? ` of the ${many(ctx)} that ${l.model} can take in, ${(l.top / ctx * 100).toFixed(l.top / ctx < .1 ? 1 : 0)}%` : ''}. The AI remembers nothing between questions, so all of this is sent each time${l.requests > 1 ? `, and again at each of its ${l.requests} requests` : ''}.`, el('div', { className: 'fill', role: 'img', ariaLabel: 'What it was made of' }, ...parts.map(([, n], i) => el('i', { className: 'c' + i, style: `flex:${n}` }))), ...parts.map(([t, n], i) => el('div', { className: 'key' }, el('i', { className: 'c' + i }), el('span', {}, t), el('b', {}, many(n)))), el('p', {}, `${when(l.t)}: ${l.tools} step${l.tools === 1 ? '' : 's'}, ${secs(l.ms)}, ${many(l.input)} tokens sent in all (${Math.round(l.cached / Math.max(1, l.input) * 100)}% reused at a lower price), ${many(l.output)} written${l.think ? `, ${many(l.think)} of them thinking` : ''}. The split is an estimate; the totals are the AI’s own count.`),
      l.steps?.length > 0 && long(`Where the ${secs(l.ms)} went, step by step`, [...l.steps.map((s, i) => `${i + 1}. ${s.tool ? `${s.tool.replace(/_/g, ' ')}: ${secs(s.ms)}` : `The AI thought: ${secs(s.ai)}${s.in ? `, read ${many(s.in)} tokens (${Math.round(s.cached / Math.max(1, s.in) * 100)}% reused), wrote ${many(s.out)}` : ''}${s.web ? `, and searched the web ${s.web === 1 ? 'once' : s.web + ' times'} in that time` : ''}`}`), `In all: the AI ${secs(l.steps.reduce((n, s) => n + (s.ai || 0), 0))}, tools ${secs(l.steps.reduce((n, s) => n + (s.tool ? s.ms : 0), 0))}. A tool's time includes waiting for your yes.`].join('\n'))),
    group('What it was used for', a.n ? '' : 'Nothing yet.', ...bars(s.what, k => USE[k] || k)), Object.keys(s.model).length > 1 && group('By model', '', ...bars(s.model, k => k)), U.others.length > 0 && group('By device', '', ...bars(s.device, k => k)),
    Object.keys(s.tool).length > 0 && group('What it did most', '', ...Object.entries(s.tool).sort((x, y) => y[1][0] - x[1][0]).slice(0, 8).map(([n, [t, f]]) => row(n.replace(/_/g, ' '), f ? `${t} time${t === 1 ? '' : 's'}, ${f} failed` : `${t} time${t === 1 ? '' : 's'}`))),
    group('Monthly limit', `In dollars, estimated. At the limit Krys stops the work it does by itself on this ${phone() ? 'phone' : 'computer'}; your own questions always work. Each device has its own limit, and the sum counts all of them. This month: ${roughly(U.month)}.`, el('div', { className: 'field' }, b)),
    el('p', { className: 'none' }, 'Money is worked out from public list prices, so your bill can differ, and spoken answers and speech recognition aren’t included. Only numbers are kept, never what you said. You can also ask: “How much did you cost this week?”')].filter(Boolean);
}
/** What was on the screen, as words. */
function screens() {
  const v = S.seenAt || {}, pc = !phone(), n = el('textarea', { value: S.seenNot, rows: 2, dir: 'auto', ariaLabel: 'Never keep', placeholder: 'Salary, WhatsApp, doctor', onchange: () => set('seenNot', n.value) }), forget = (t, m) => el('button', { className: 'btn', onclick: e => e.target.dataset.sure ? busy(e.target, 'Erasing…', () => call('forgetSeen', m)) : (e.target.dataset.sure = 1, e.target.textContent = 'Erase on all devices? Press again') }, t);
  return [group('', `Ask “where did I see that invoice?” or “what was I doing on Tuesday?”. ${pc ? 'It reads the words on your screen every 20 seconds while you are here' : 'It reads the words on your screen while you use the phone'}. Reading happens on this ${pc ? 'computer' : 'phone'}, without any AI. When you ask, the parts that match go to the AI you chose.${S.seenUse ? ' You also let it look here by itself, under Looking ahead.' : ''}`,
      !pc && !S.perms.screen ? el('button', { className: 'row', role: 'switch', ariaChecked: false, onclick: async () => { if (!S.seen) await call('set', 'seen', true); call('permission', 'screen'); } }, el('div', {}, el('b', {}, 'Remember my screen'), el('small', {}, S.seen ? 'Not saving anything: Android has Krys’s screen access switched off. Press to turn it on' : 'Needs screen access. Press, then choose Krys in the list that opens')), el('span', { className: 'sw' })) : toggle('seen', 'Remember my screen', S.seen ? S.seenWhy || (v.last ? `On. Last kept ${when(v.last)}` : 'On. Nothing kept yet') : 'Off'), S.seen && pc && toggle('seenPics', 'Keep pictures too', 'For 14 days, only on this computer', { sub: true }),
      S.seen && (pc || S.perms.screen) && el('div', { className: 'btns' }, /^Paused/.test(S.seenWhy) ? button('Go on now', async () => { S = await call('pauseSeen', 0); render(); }, true) : button('Pause for an hour', async () => { S = await call('pauseSeen', 60); render(); }))),
    group('Never kept', `Passwords, card numbers, codes and keys, and any window that looks like a bank, a password manager or a private tab.${pc && S.portal ? ' Your desktop doesn’t tell Krys which window is open, so it judges by the top of the screen, and can miss some.' : ''} It is not perfect, so add whatever else should stay out: words from ${pc ? 'a window’s title, or an app’s name' : 'an app’s name'}, with commas between.`, el('div', { className: 'field' }, n)),
    group('What it holds', v.days ? `${v.days} day${v.days === 1 ? '' : 's'}${v.devices > 1 ? ` from ${v.devices} devices` : ''}, ${v.mb ? v.mb + ' MB' : 'under 0.1 MB'}, encrypted.${S.mind.on && S.mind.where === 'Google' ? ' The words are shared with your other devices through your Google Drive, locked with a key Google never sees.' : ' Only on this device.'}` : 'Nothing yet.', lab('Keep for'), picks([[7, 'A week'], [30, 'A month'], [90, '3 months'], [365, 'A year']], S.seenDays, x => set('seenDays', x)),
      v.days > 0 && el('div', { className: 'btns' }, forget('Erase the last hour', 60), forget('Erase everything', 0)))].filter(Boolean);
}
function did() { return group('', 'This list, with the way back, is kept on this ' + (phone() ? 'phone' : 'computer') + ' only. History shows what was done on all your devices. Sent messages can’t be taken back.', !phone() && toggle('proof', 'Keep proof', 'The screen before and after, for its last 60 jobs. Encrypted, and only here'), ...(S.receipts.length ? S.receipts.map(r => row(r.what, [when(r.t), r.asked, r.undone && 'Undone'].filter(Boolean).join('. '), r.proof ? el('button', { className: 'btn', ariaLabel: 'Proof: ' + r.what, onclick: () => call('proof', r.run) }, 'Proof') : r.can && el('button', { className: 'btn', ariaLabel: 'Undo: ' + r.what, onclick: async () => { const v = await call('undo', r.id); if (v) { S = v.state; toast(v.text); } render(); } }, 'Undo'))) : [el('p', { className: 'none' }, 'Nothing yet.')])); }

const HOME = 'https://github.com/Ofear/krys-code', since = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} minute${m === 1 ? '' : 's'} ago` : when(t); };
const older = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }) < 0;
function version() {
  const u = S.updates || {}, link = (t, n, url) => el('button', { className: 'row', onclick: () => call('openSource', url) }, el('div', {}, el('b', {}, t), n && el('small', {}, n))), busyNow = u.state === 'checking' || u.state === 'loading', best = u.next && older(S.version, u.next) ? u.next : S.version;
  const said = u.own === false ? 'This copy runs from its source code, so it doesn’t update itself.' : { checking: 'Looking for a newer version…', loading: `Downloading ${u.next}, ${u.percent}%`, ready: `${u.next} is ready.${u.why ? ' ' + u.why + '.' : ''}`, newest: `This is the newest version. Checked ${since(u.at)}.`, failed: `${u.why}.${u.at ? ` Last checked ${since(u.at)}.` : ''}` }[u.state] || 'Not checked yet.';
  const go = u.state === 'ready' ? button(phone() || u.self ? `Update to ${u.next}` : `Download ${u.next}`, e => busy(e.target, phone() ? 'Downloading…' : u.self ? 'Restarting…' : 'Opening…', () => call('update')), true) : u.own !== false && el('button', { className: 'btn', disabled: busyNow, onclick: () => call('checkUpdate').then(v => { if (v) S = v; render(); }, () => render()) }, u.state === 'checking' ? 'Checking…' : u.state === 'loading' ? 'Downloading…' : u.state === 'failed' ? 'Try again' : 'Check for updates');
  const how = phone() ? 'Krys looks for a new version twice a day and tells you. You press Update, and Android may ask you to confirm.' : !u.self && u.own !== false ? 'Krys looks twice a day. On a Mac it can’t replace itself yet, so you download the new version and drag it to Applications.' : /^Windows/.test(S.system) ? 'Krys looks twice a day and downloads by itself. It installs when you press Update, or when you quit.' : 'Krys looks twice a day and downloads by itself. It installs when you press Update.';
  return [el('section', { className: 'ver' }, el('div', { className: 'num' }, S.version), el('p', { role: 'status' }, said), u.state === 'loading' && el('div', { className: 'load', role: 'progressbar', ariaValuenow: u.percent, ariaValuemin: 0, ariaValuemax: 100, ariaLabel: 'Download' }, el('i', { style: `width:${u.percent}%` })), el('div', { className: 'btns' }, go), el('p', {}, how + ' Your memory and settings stay. Only the newest version gets fixes; there is no separate long-term (LTS) version.')),
    group('Your devices', S.versions?.length ? '' : S.mind.on ? 'Your other devices appear here once they run 4.8.0 or later.' : 'Link your devices to see their versions here.', ...(S.versions?.length ? [row(`This ${phone() ? 'phone' : 'computer'}`, S.version + (older(S.version, best) ? `, ${best} is available` : '')), ...S.versions.map(d => row(cap(d.name || 'Another device'), d.v + (older(d.v, best) ? `, ${best} is available. Update it there` : '')))] : [])),
    group('What’s new', '', ...S.changes.map(([v, d, l]) => el('div', { className: 'news' }, el('h3', {}, v), el('small', {}, d), el('ul', {}, ...l.map(x => el('li', {}, x)))))),
    group('More', '', link('All versions', 'Every release, on GitHub', HOME + '/releases'), link('Report a problem', 'Opens a public page on GitHub, so leave out anything private', HOME + '/issues/new?body=' + encodeURIComponent('\n\n' + details())), link('Privacy', 'What Krys keeps, and where', 'https://ofear.github.io/krys/privacy.html'), link('Source code', '', HOME), link('Licenses', 'The open source work Krys is built on', HOME + '/tree/main/pc/licenses')),
    group('Details', 'Useful when something goes wrong.', el('p', { className: 'long' }, details()), el('div', { className: 'btns' }, button('Copy', async e => { const b = e.target; await call('copyText', details()); b.textContent = 'Copied'; }))),
    el('p', { className: 'none' }, 'Krys is made by Ofir.')];
}
const details = () => { const p = S.providers.find(x => x.id === S.provider); return `Krys ${S.version}\n${S.system}\n${[p.name, p.model].filter(Boolean).join(', ')}`; };

const PAGES = {
  think: { title: 'Thinking', view: who, now: () => { const p = S.providers.find(x => x.id === S.provider); return p.ready ? `${p.name}, ${p.model}` : 'Not set up'; }, icon: 'M12 3.5l7 5.5-7 11.5L5 9zM5 9h14M9.5 9L12 20.5 14.500 9' },
  voice: { title: 'Voice and character', view: voice, now: () => [['Neutral', 'Female', 'Male'][S.gender], /^(phone|system)$/.test(S.voice) ? (phone() ? "phone's voice" : "computer's voice") : cap(S.voice)].join(', '), icon: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10.500v3' },
  look: { title: 'Appearance', view: look, now: () => 'Size, text window' + (phone() ? ', videos' : ''), icon: 'M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6' },
  reach: { title: 'Abilities', view: () => [reach(), S.actions && allowed()], now: () => !S.actions ? 'Answers only' : (phone() ? S.perms.screen : S.hands && S.control) ? 'Can see and use the screen' : 'Media, apps and timers', icon: 'M6 3.5l12.500 8-5.500 1.500 3.500 6-2.500 1.500-3.500-6-4.500 3.500z' },
  services: { title: 'Services', view: services, now: () => S.servers.filter(s => s.service && s.on).map(s => s.name).join(', ') || 'Gmail, Notion, GitHub and more', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.500 13v7M13 16.500h7' },
  links: { title: 'Connections', view: links, now: () => { const n = S.servers.length, a = S.agents.length; return n || a ? [n && `${n} service${n === 1 ? '' : 's'}`, a && `${a} agent${a === 1 ? '' : 's'}`].filter(Boolean).join(', ') : phone() ? 'Services and agents' : 'Services, commands and agents'; }, icon: 'M9 7V3M15 7V3M6.500 7h11v4.500a5.500 5.500 0 0 1-11 0zM12 17v4' },
  tasks: { title: 'Tasks', view: tasks, now: () => { const n = s => (S.tasks || []).filter(t => t.state === s).length, w = n('waiting'), q = n('queued'), g = n('working'), x = n('stopped') + n('failed'); return [w && `${w} need${w === 1 ? 's' : ''} your yes`, g && 'One being done', q && `${q} in the queue`, !w && !g && !q && x && `${x} not finished`].filter(Boolean).join(', ') || 'What it does, and what comes next'; }, icon: 'M4 6.500l1.500 1.500L8 5M4 13l1.500 1.500L8 11.500M4 19.500L5.500 21 8 18M11.500 7H20M11.500 13H20M11.500 19.500H20' },
  history: { title: 'History', view: history_, now: () => S.mind.history ? `${S.mind.history} conversation${S.mind.history === 1 ? '' : 's'}, from ${S.mind.on ? 'all your devices' : 'this device'}` : 'What you said, and what it did', icon: 'M4 12a8 8 0 1 0 2.500-5.800M4 4v4h4M12 8v4.500l3 2' },
  news: { title: 'Messages', view: messages, now: () => { const n = (S.news || []).filter(n => n.fresh).length; return n ? `${n} new message${n === 1 ? '' : 's'}` : 'What Krys told you'; }, icon: 'M4 5h16v11H9l-5 4z' },
  self: { title: 'Second self', view: self, now: () => { const l = S.life, n = [[l.promise.length, 'promise'], [l.watch.length, 'watch', 'watching'], [l.night.filter(x => !x.ready).length, 'tonight', 'for tonight']].filter(x => x[0]).map(([n, a, b]) => `${n} ${b || a + (n === 1 ? '' : 's')}`); return n.join(', ') || 'Promises, night work, routines'; }, icon: 'M9 4l5 4-5 9-5-9zM15 7l5 4-5 9-3-5.500' },
  ahead: { title: 'Looking ahead', view: ahead, now: () => { const g = S.life.goal, q = g.filter(x => x.state === 'waiting').length, n = [...S.life.hint, ...S.life.risk].filter(x => x.state === 'new').length, a = g.filter(x => x.state === 'active').length; return q ? `${q} question${q === 1 ? '' : 's'} for you` : n ? `${n} new` : a ? `Working on ${a} goal${a === 1 ? '' : 's'}` : 'Goals, and what is coming'; }, icon: 'M3 19l6-8 4 4 8-11M15 4h6v6M3 21h18' },
  usage: { title: 'Usage', view: usage, now: () => { if (!S.usage) return 'Tokens, context and cost'; const t = useSum(1).all; return t.in ? `${many(t.in + t.out)} tokens today${t.cost ? ', ' + roughly(t.cost) : ''}` : 'Tokens, context and cost'; }, icon: 'M4 20V10M10 20V4M16 20v-8M21 20H3' },
  better: { title: 'Getting better', view: better, now: () => { const n = S.life.idea.filter(i => i.state === 'new').length, w = S.life.idea.filter(i => i.state === 'on').length; return n ? `${n} idea${n === 1 ? '' : 's'} for you` : w ? `${w} new way${w === 1 ? '' : 's'} of working` : 'Learns from its mistakes'; }, icon: 'M4 18l5-6 4 3 7-9M15 6h5v5' },
  did: { title: 'What Krys did', view: did, now: () => { const n = S.receipts.filter(r => Date.now() - r.t < 864e5).length; return n ? `${n} today` : 'And how to undo it'; }, icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
  screens: { title: 'Screen memory', view: screens, now: () => !S.seen ? 'Off' : S.seenWhy ? S.seenWhy.split('. ')[0] : S.seenAt?.today ? `On, ${S.seenAt.today} moment${S.seenAt.today === 1 ? '' : 's'} today` : 'On', icon: 'M3 5h18v11H3zM9 20h6M12 16v4M7 9h7M7 12h10' },
  memory: { title: 'Memory', view: () => [about(), memory()], now: () => S.mind.memories.length ? `${S.mind.memories.length} thing${S.mind.memories.length === 1 ? '' : 's'} remembered` : 'About you, and what Krys remembers', icon: 'M6 4h12v16l-6-4-6 4z' },
  devices: { title: 'Your devices', view: together, now: () => S.mind.on ? (S.mind.error ? 'Not in sync' : 'In sync') : 'Only this one', icon: 'M3 5h12v9H3zM7 18h4M16 9h5v10h-5z' },
  keys: { title: 'Shortcut and startup', view: shortcut, now: () => S.shortcutOk ? keyName(S.shortcut) : 'Not active', icon: 'M3 7h18v10H3zM7 14h10M7 10.500h.01M12 10.500h.01M17 10.500h.01', pc: true },
  about: { title: 'About Krys', view: version, now: () => S.version + (S.update ? `, ${S.update} is ready` : { newest: ', newest version', checking: ', checking…', loading: ', downloading' }[S.updates?.state] || ''), icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01' },
};
const icon = d => { const t = document.createElement('template'); t.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };

function goto(p) {
  if (page === 'news' && p !== 'news' && (S.news || []).some(n => n.fresh)) call('readNotes').then(v => { if (v) { S = v; render(); } }, () => {});
  document.activeElement?.blur(); page = p; render(); (wide.matches ? app : window).scrollTo(0, 0);
  if (!wide.matches) (p ? document.getElementById('back') : document.querySelector('#nav button'))?.focus({ preventScroll: true });
}
window.__page = () => { if (phone()) call('page', page).catch(() => {}); }; // the crystal on the phone's screen steps aside while a page is read
window.__open = p => { if (S && PAGES[p]) goto(p); else page = p; };
window.__back = () => { const d = document.querySelector('dialog[open]'); if (d) { d.close(); return true; } if (page && !wide.matches) { goto(''); return true; } return false; };
document.getElementById('back').onclick = () => goto('');
wide.onchange = () => render();

/** What still stands between the user and a working Krys, in the order it matters. */
function steps() {
  const p = S.providers.find(x => x.id === S.provider), ask = n => () => call('permission', n);
  return [...(!p.ready && !S.mind.on ? [[false, 'Continue with Google', 'Brings your Krys from another device, or starts a new one', () => { goto('devices'); google(); }]] : []), [p.ready, 'Give it a mind', 'Choose the AI that thinks for it', () => goto('think')],
    ...(phone() ? [[S.perms.mic, 'Let it hear you', 'Only after you tap it', ask('mic')], [S.perms.overlay, 'Let it float', 'On top of your other apps', ask('overlay')]] : [])];
}

const nameOf = d => (d.closest('.item')?.querySelector('b')?.textContent || '') + d.querySelector('summary')?.textContent;
function render() {
  if (!S || drag !== null) return;
  if (page && !PAGES[page]) page = '';
  if (wide.matches && !page) page = 'think';
  const $ = id => document.getElementById(id), keep = [...document.querySelectorAll('button,input,textarea')].indexOf(document.activeElement), y = [scrollY, app.scrollTop];
  document.body.dataset.page = page || 'home';
  const todo = steps().filter(s => !s[0]), ready = !todo.length, go = $('go');
  $('status').textContent = !ready ? 'Nearly there' : S.running ? 'Krys is up' : phone() ? 'Ready when you are' : 'Krys is hidden';
  $('hint').textContent = !ready ? '' : S.running ? (phone() ? 'Tap to ask. Hold to type. Drag to move.' : 'Click to ask. Hold to type. Drag to move.') : phone() ? 'It will float over whatever you are doing.' : 'Bring it back here, or with the shortcut.';
  $('hint').hidden = !$('hint').textContent;
  go.hidden = !ready;
  go.textContent = !S.running ? 'Bring it up' : phone() ? 'Put it away' : 'Ask something';
  go.onclick = () => S.running && !phone() ? call('tryIt') : call('toggle').then(v => { if (v) S = v; render(); });
  $('setup').replaceChildren(...(S.update ? [el('button', { className: 'step first cut', onclick: e => { const b = e.currentTarget; b.disabled = true; b.querySelector('small').textContent = 'Downloading…'; call('update').catch(() => render()); } }, el('b', {}, 'Update to ' + S.update), el('small', {}, 'Your memory and settings stay'))] : []), ...(ready ? [] : todo.map(([, t, n, f], i) => el('button', { className: 'step' + (i || S.update ? '' : ' first cut'), onclick: f }, el('b', {}, t), el('small', {}, n)))));
  const side = $('nav').parentElement, at = side.scrollTop;
  $('nav').replaceChildren(...Object.entries(PAGES).filter(([, p]) => !p.pc || !phone()).map(([k, p]) => el('button', { ariaCurrent: k === page ? 'page' : 'false', onclick: () => goto(k) }, icon(p.icon), el('span', {}, el('b', {}, p.title), el('small', {}, p.now())))));
  side.scrollTop = at;
  if (wide.matches && render.page !== page) $('nav').querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  size(S.size);
  if (render.page !== page) window.__page();
  const opened = render.page === page ? [...app.querySelectorAll('details[open]')].map(nameOf) : []; render.page = page; // what is open to read stays open while the list changes
  if (page) { $('title').textContent = PAGES[page].title; app.replaceChildren(...[].concat(PAGES[page].view()).filter(Boolean)); } else app.replaceChildren();
  for (const d of app.querySelectorAll('details')) if (opened.includes(nameOf(d))) d.open = true;
  scrollTo(0, y[0]); app.scrollTop = y[1];
  if (keep >= 0) document.querySelectorAll('button,input,textarea')[keep]?.focus({ preventScroll: true });
}
host.on((n, v) => { if (n === 'state') { const a = document.activeElement; if (a && /INPUT|TEXTAREA/.test(a.tagName) && a.value && a.id !== 'find') return; S = v; render(); } else if (n === 'sample') stone.set(v); else if (n === 'level') stone.voice = v; else if (n === 'toast') toast(v); });
call('state').then(v => { S = v; render(); });

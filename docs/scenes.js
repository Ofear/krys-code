// Two short stories for the README. The crystal and the card are the app's own files; the windows around them are drawn, and the words are written for the picture.
const FPS = 20, LENGTH = { message: 12.4, away: 10.4 }, $ = s => document.querySelector(s);
const part = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from))), ease = x => x * x * (3 - 2 * x), typed = (text, t, from, to) => text.slice(0, Math.ceil(text.length * part(t, from, to)));
let scene, name, gems = [];

async function start(which) {
  name = which; scene = $('#' + which); scene.classList.add('on');
  const card = new DOMParser().parseFromString(await (await fetch('../pc/ui/caption.html')).text(), 'text/html');
  $('#card-style').textContent = card.querySelector('style').textContent.replace('html,body{background:transparent;overflow:hidden}', '');
  scene.querySelector('.card').append(card.querySelector('main')); $('#who').textContent = 'OpenAI, gpt-6.1-terra';
  gems = [...scene.querySelectorAll('canvas.gem')].map((to, i) => { const crystal = new Crystal($('#c' + (i + 1))); cancelAnimationFrame(crystal.raf); crystal.last = 0; to.width = to.height = 540; return { crystal, to: to.getContext('2d') }; });
  await document.fonts.ready;
}
function gem(i, state, t) {
  const { crystal, to } = gems[i];
  crystal.state = state; crystal.level = state === 'listening' ? .35 + .35 * Math.abs(Math.sin(t * 9) * Math.sin(t * 3.7)) : 0; crystal.voice = state === 'speaking' ? .3 + .6 * Math.abs(Math.sin(t * 11) * Math.cos(t * 4.3)) : -1;
  crystal.draw(t * 1000 + 50); to.clearRect(0, 0, 540, 540); to.drawImage(crystal.canvas, 0, 0, 540, 540);
}
function say(text, seen) { $('#text').textContent = text; scene.querySelector('.card').style.opacity = seen; }

const STORIES = {
  /** One sentence: it reads the open chat, writes the answer, sends it, and keeps the promise in mind. */
  message(t) {
    const asked = 'Tell her she’ll have them tomorrow by noon.', reply = 'Hi Dana, you’ll have them tomorrow by noon.', done = 'Sent. I’ll remind you tomorrow morning, with a draft ready.';
    const state = t < .6 ? 'idle' : t < 3 ? 'listening' : t < 7.1 ? 'thinking' : t < 10.4 ? 'speaking' : 'idle'; gem(0, state, t);
    say(t < 3.4 ? typed(asked, t, .8, 2.7) || 'Listening…' : t < 4.1 ? 'Looking at the screen…' : t < 6.1 ? 'Typing…' : t < 7.1 ? 'Clicking Send…' : typed(done, t, 7.1, 9.6), ease(part(t, .5, .8)) * (1 - ease(part(t, 11.8, 12.2))));
    const gone = t > 6.7, back = 1 - ease(part(t, 11.9, 12.3)), text = gone ? '' : typed(reply, t, 4.2, 6);
    $('#write').innerHTML = text ? '' : '<em>Write a message</em>'; if (text) $('#write').textContent = text; $('#write').classList.toggle('now', t > 3.9 && !gone);
    $('#sent').textContent = reply; $('#sent').style.opacity = ease(part(t, 6.7, 7)) * back; $('#sent').style.translate = `0 ${(1 - ease(part(t, 6.7, 7))) * 16}px`; $('#send').classList.toggle('down', t > 6.55 && t < 6.8);
    const a = ease(part(t, 3.2, 3.9)), b = ease(part(t, 6, 6.5)), home = [760, 420], box = [250, 455], send = [590, 458], at = k => home[k] + (box[k] - home[k]) * a + (send[k] - box[k]) * b;
    $('#mouse').style.left = at(0) + 'px'; $('#mouse').style.top = at(1) + 'px'; $('#mouse').style.opacity = part(t, 3, 3.2) * (1 - part(t, 7.6, 7.9));
  },
  /** On the phone, about the computer: the Krys there looks, and this one answers. */
  away(t) {
    const asked = 'Did the export on my computer finish?', done = 'Yes, it’s done: summer-trip.mp4, 3.2 GB.', far = t > 3.2 && t < 5.4;
    gem(0, t < .6 ? 'idle' : t < 2.9 ? 'listening' : t < 5.6 ? 'thinking' : t < 8.4 ? 'speaking' : 'idle', t); gem(1, far ? 'thinking' : 'idle', t);
    say(t < 3.3 ? typed(asked, t, .8, 2.6) || 'Listening…' : t < 5.6 ? 'Asking your Windows PC…' : typed(done, t, 5.6, 7.8), ease(part(t, .5, .8)) * (1 - ease(part(t, 9.8, 10.2))));
    $('#watch').hidden = !(t > 3.4 && t < 9.9); $('#watch').textContent = 'Watch it on Windows PC';
    $('#beam').style.opacity = t > 2.9 && t < 5.8 ? 1 : 0; $('#beam').style.backgroundPosition = `${(t < 4.6 ? 1 : -1) * t * 160}px 0`; $('#there').style.opacity = .55 + .45 * (ease(part(t, 3, 3.4)) - ease(part(t, 5.4, 5.9)));
  },
};
/** Draws the moment t, in seconds. Moments have to come in order, because the crystal turns. */
const moment = t => STORIES[name](t);

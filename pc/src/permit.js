'use strict';
/** What the user said may be done without asking again. A permission covers one kind of action in one place, on this device only.
 *  The rules sit in code: no model can grant one, and it counts only while doing what the user just asked for. The same rules as Permits.java. */
const guard = require('./guard'), cli = require('./cli');
const W = s => new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`, 'iu');
/** Costly, public or hard to undo. These always ask. */
const NEVER = new RegExp(W('pay|payments?|money|cash|invoice|buy|purchase|order|check ?out|transfer|withdraw|donate|book|reserve|subscribe|delete|remove|erase|clear|discard|trash|install|uninstall|reset|format|password|passcode|accept|agree|allow|authori[sz]e|approve|grant|enable|disable|sign out|log ?out|shut ?down|restart|block|report|confirm|post|publish|tweet|deploy|merge|push|run|execute|overwrite|replace|call|dial|invite|share').source + '|תשלום|כסף|שלם|לשלם|קנה|לקנות|קנייה|רכיש|הזמנ|הזמן|מחק|מחיק|הסר|העבר|אישור|אשר|התק|פרסמ|פרסם|פרסום|סיסמ|שתף|התקשר', 'iu');
const KINDS = {
  send: { is: new RegExp(W('send|reply|respond').source + '|שלח|שליח|השב', 'iu'), asked: new RegExp(W('send|text|message|reply|respond|answer|write|tell|say|ask|email|mail|dm|let (?:him|her|them) know').source + '|שלח|תכתב|תכתוב|כתוב|תגיד|תענה|תשיב|הודע|תודיע|תשאל|מייל', 'iu'), label: a => `sending in ${a}` },
  save: { is: new RegExp(W('save').source + '|שמור|שמירה', 'iu'), asked: new RegExp(W('save|write|edit|change|fill|update|keep').source + '|שמור|תשמור|תכתוב|תערוך|תשנה|תמלא|תעדכן', 'iu'), label: a => `saving in ${a}` },
};
const tidy = s => String(s || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40), same = s => tidy(s).toLowerCase();
const ALIAS = { whatsapp: ['whatsapp', 'whats app', 'וואטסאפ', 'ווטסאפ', 'ווטצאפ', 'וואצאפ'], telegram: ['telegram', 'טלגרם'], slack: ['slack', 'סלאק'], gmail: ['gmail', "ג'ימייל", 'mail', 'מייל'], messages: ['messages', 'sms', 'הודעות'], signal: ['signal', 'סיגנל'], discord: ['discord', 'דיסקורד'] };
const names = (text, app) => (ALIAS[same(app)] || [same(app)]).some(n => text.toLowerCase().includes(n));

/** What pressing this would be, or null when it must always be asked. app: what the AI calls the app. title: what the system says is in front, '' when the desktop won't tell. enter: it is the Enter key in a text box. */
function step({ what, app, title, enter }) {
  app = tidy(app); if (!app || /^(browser|chrome|firefox|edge|window|desktop|app|web ?site)$/i.test(app)) return null;
  if (title && !names(title, app)) return null; // the system names another app
  if (guard.guarded(title) || guard.guarded(app) || guard.terminal(title) || guard.terminal(app) || NEVER.test(what)) return null;
  for (const [k, d] of Object.entries(KINDS)) if (d.is.test(what) || (k === 'send' && enter)) return { key: `${k}@${same(app)}`, label: d.label(app), kind: k, app, sure: !!title };
  return null;
}
/** What a yes to this command covers, or null when it must always be asked. again: one yes counts until the request is done. Project work counts only inside its folder; any other command only word for word, in the same place. */
function command(all, in_) { const { c, folder } = cli.within(all, in_); return cli.calm(all) && !cli.programs(all) ? { key: 'run:calm', label: 'commands that only look, open or arrange things', kind: 'run', again: true }
  : cli.work(c) && cli.project(folder) ? { key: 'run:work@' + cli.project(folder), label: `ordinary project work in ${cli.project(folder).split(/[\\/]/).at(-1)}: its own programs, builds and tests`, kind: 'run', again: true }
  : c.length < 200 && !cli.weighty(c) ? { key: `run:${folder ? folder + ': ' : ''}${c}`, label: `running exactly “${c.length > 60 ? c.slice(0, 60) + '…' : c}”`, kind: 'run' } : null; }
/** Does a permission for one thing cover another? The same thing, or project work deeper in the same folder. */
const covers = (key, wanted) => key === wanted || key.startsWith('run:work@') && (wanted.startsWith(key + '/') || wanted.startsWith(key + '\\'));
const service = (server, tool) => tool.annotations?.destructiveHint === true || NEVER.test(tool.name.replace(/[_-]/g, ' ')) || NEVER.test(tool.title || '') ? null
  : { key: `tool:${server.name}/${tool.name}`, label: `${server.name}: ${tool.title || tool.name.replace(/[_-]/g, ' ')}`, kind: 'tool', words: (server.name + ' ' + tool.name + ' ' + (tool.title || '')).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [] };
const CONTROL = { key: 'control', label: 'using the mouse and keyboard for what you ask', kind: 'control' };

/** Is this what the user just asked for, in their own words? Otherwise something on a screen could spend the permission. */
function asked(scope, words) {
  const t = String(words || '');
  if (scope.kind === 'control' || scope.kind === 'run') return !!t.trim();
  if (scope.kind === 'tool') return scope.words.some(w => t.toLowerCase().includes(w));
  return scope.sure ? KINDS[scope.kind].asked.test(t) || names(t, scope.app) : names(t, scope.app); // where the desktop doesn't name the app, the user has to
}

class Permits {
  /** get and set keep a plain list on this device. */
  constructor({ get, set }) { this.get = get; this.set = set; }
  list() { return this.get() || []; }
  ok(scope, words) { const p = scope && this.list().find(p => covers(p.key, scope.key)); if (!p || !asked(scope, words)) return false; p.used = Date.now(); p.n = (p.n || 0) + 1; this.set(this.list()); return true; }
  add(scope) { if (scope && !this.list().some(p => p.key === scope.key)) this.set([...this.list(), { key: scope.key, label: scope.label, t: Date.now(), n: 0 }].slice(-100)); }
  drop(key) { this.set(this.list().filter(p => p.key !== key)); }
}
/** Did the user themselves ask for a standing permission? */
const standing = t => /\balways\b|without asking|(?:don'?t|stop|no need to|never) (?:ask|check)/i.test(t) || /תמיד|בלי לשאול|אל תשאל|תפסיק לשאול|תפסיקי לשאול/.test(t);
/** Did the user hand over the decisions, in their own words? "It's OK, just do it", "don't ask me". A question or a refusal never counts. */
const GRANT = /\bjust do it\b|\bdo (?:it|this|that|them|everything|things|all of it)(?: all)? (?:by yourself|on your own|yourself|without (?:me|asking))|\b(?:work|continue|go on|act|handle it|manage) (?:by yourself|on your own|without (?:me|asking))|\b(?:don'?t|do not|never|no need to|stop|without) ask(?:ing)?\b(?! (?:him|her|them|dana))|\bi trust you\b|\byou have my (?:permission|approval|ok|okay)\b|\bi (?:approve|allow it|give you permission)\b|(?:^|[,.!] *|\band |\byes,? )(?:it'?s|that'?s|all) (?:is )?(?:ok|okay|fine|approved)(?=$|[,.!]| (?:to|do|go|just|with me|you can))|\byou (?:can|may) (?:just )?(?:do it|go ahead|run (?:it|them|commands)|continue)\b/i,
  GRANT_HE = /(?<!(?:אל|לא|האם)\s)תעבו?ד[יו]?\s+(?:מעכשיו\s+)?(?:בעצמך|לבד)|תעש[הי] (?:את זה |הכל |הכול )?(?:לבד|בעצמך|בלי לשאול)|(?:בלי|אל|לא צריך|אין צורך) (?:לשאול|תשאל|תשאלי)|תפסיק(?:י)? לשאול|אני (?:מאשר|מאשרת|סומך|סומכת)|יש לך (?:אישור|רשות)|(?:^|[,.!] *)זה בסדר(?=$|[,.!]| ל| ת)|מאושר/, REFUSE = /(?<!\b(?:i|we|it|he|she|they|that|this) )\b(?:don'?t|do not|never)(?: just)? (?:do|work|continue|go on|act|handle|manage|decide)\b|\b(?:don'?t|do not|didn'?t|never) (?:want|like) you to\b|\byou (?:shouldn'?t|can'?t|mustn'?t|(?:should|can|must|may) not)(?: just)? (?:do|work|continue|go on|act|handle|manage|decide)\b|(?:לא|אל)\s+(?:(?:רוצה|צריכה?|כדאי|מסכימ?ה?)\s+)?ש?תע(?:בו?ד|ש)|\b(?:don'?t|do not|never|mustn'?t|shouldn'?t|nothing|no one)\b(?:(?!,\s*(?:just |and |please )*(?:do|fix|go|continue|work|finish|handle|make|run)\b)[^.!?\n])*\bwithout (?:asking|my|telling)|(?:^|[\s,])(?:אל|לא|אסור|אף פעם|שום דבר)\s(?:(?!,\s*(?:פשוט )?ת(?:עש|עבו?ד|משי|תקן|סיי))[^.!?\n])*בלי (?:לשאול|לבקש|אישור|רשות)|\b(?:not|isn'?t|wasn'?t|never) (?:ok|okay|fine|approved|allowed)\b|\bi (?:don'?t|do not|didn'?t) (?:approve|allow|trust)|\bis (?:it|that|this) (?:ok|okay|fine)\b|לא (?:בסדר|מאשר|מאשרת|מאושר)/i;
const grant = t => { t = String(t || '').replace(/[’‘]/g, "'"); return !REFUSE.test(t) && !/\?\s*$/.test(t) && (GRANT.test(t) || GRANT_HE.test(t)); };
/** "From now on", "always", "stop asking": handed over for good, not only for the work at hand. */
const ALONE = '(?:work|act|continue|decide|go on|do (?:it|this|everything|things)(?: all)?) (?:by yourself|on your own|yourself|without asking(?: me)?)', LASTING = new RegExp(`\\b${ALONE},? (?:from now on|always)\\b|\\bfrom now on,? (?:please )?(?:just )?${ALONE}\\b|\\balways ${ALONE}\\b|(?:\\bnever ask(?: me)?(?: again| any ?more)?|\\bstop asking(?: me)?|\\b(?:don'?t|do not) ask(?: me)? (?:again|any ?more))\\s*(?:$|[.!,;])|תעבו?ד[יו]? (?:מעכשיו|תמיד|מהיום)(?: והלאה)? (?:בעצמך|לבד)|תעבו?ד[יו]? (?:בעצמך|לבד) (?:מעכשיו|תמיד|מהיום)|(?:מעכשיו|מהיום|תמיד)(?: והלאה)?,? תעבו?ד[יו]? (?:בעצמך|לבד)|(?:אל תשאלי?(?: אותי)?(?: יותר| שוב)|תפסיקי? לשאול(?: אותי)?(?: יותר)?)\\s*(?:$|[.!,;])|(?:מעכשיו|מהיום),? אל תשאלי?|תעש[הי] (?:הכל |הכול |את זה )?(?:לבד|בעצמך) (?:מעכשיו|תמיד|מהיום)|(?:מעכשיו|מהיום|תמיד),? תעש[הי] (?:הכל |הכול |את זה )?(?:לבד|בעצמך)`, 'i');
const lasting = t => grant(t) && LASTING.test(String(t).replace(/[’‘]/g, "'"));
/** Tools that reach other people. These go only when the user asked for a message, even when Krys works on its own. */
const SENDISH = W('send|reply|respond|post|message|email|mail|comment|forward|notify|dm').source, reaches = tool => new RegExp(SENDISH, 'iu').test(tool.name.replace(/[_-]/g, ' ') + ' ' + (tool.title || ''));
/** What a request from another device may lean on here. Its task was written by that device's AI, so it can neither use nor change a standing permission, nor hand over decisions; only this device's own setting does that.
 *  words: what the user really said there, never the task itself. */
const forwarded = (far, ask) => ({ permits: null, own: ask === 'own', words: String(far.said || '') });
module.exports = { covers, forwarded, grant, lasting, reaches, Permits, step, command, service, CONTROL, standing, asked, KINDS };

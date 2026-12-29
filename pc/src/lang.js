'use strict';
/** Which language to answer in, and Krys' own fixed sentences in Hebrew. The same as Lang.java. */
/** 'he' for Hebrew, 'other' for anything else, '' when there is too little to tell. English names inside a Hebrew sentence don't change it. */
function langOf(text) {
  const words = String(text || '').match(/\p{L}+/gu) || [], hebrew = words.filter(w => /[\u05d0-\u05ea]/.test(w)).length;
  if (hebrew && hebrew / words.length >= .3) return 'he';
  return words.length > 1 ? 'other' : '';
}
/** Added after everything else the AI is told, because old talk and memories in another language pull it away. */
function answerIn(text) {
  const l = langOf(text), rest = ' Earlier talk, memories, tasks and what is on the screen may be in another language; that never decides the language of your answer.';
  return l === 'he' ? '\n\nThe user\'s newest message is in Hebrew. Answer in Hebrew.' + rest : l ? '\n\nThe user\'s newest message is not in Hebrew. Answer in the language it is written in, which is English unless it clearly is another one.' + rest : '';
}
/** What to tell the voice of a live conversation when the user changes language. */
const switchTo = l => l === 'he' ? 'The user is speaking Hebrew now. Speak Hebrew until they change.' : 'The user is not speaking Hebrew now. Speak the language they are speaking, which is English unless it clearly is another one, until they change.';

/** What it says in English, the Hebrew for it, and the Hebrew for when the last part in brackets is missing. Only the sentence itself is replaced: a command or a text below it is shown as it is. */
const FIXED = [
  [/^Listening…$/, 'אני בהקשבה…'], [/^One moment…$/, 'רגע אחד…'], [/^Stopped\.$/, 'עצרתי.'], [/^Talk to you later\.$/, 'נדבר אחר כך.'], [/^Looking that up…$/, 'בודקים את זה…'], [/^Looking at the screen…$/, 'מסתכלים על המסך…'],
  [/^I'm here\. Just talk, any time\. (?:Click|Tap) me to hang up\.$/, 'אני כאן. אפשר פשוט לדבר. לחיצה עליי מסיימת את השיחה.'], [/^I hung up, because it was quiet\. (?:Click|Tap) me to talk\.$/, 'ניתקתי, כי היה שקט. לחיצה עליי מחזירה אותי.'],
  [/^I didn't catch that\. (?:Click|Tap) me to try again\.$/, 'לא הצלחתי להבין. לחיצה עליי, וננסה שוב.'],
  [/^Added to the queue\. It comes next\.$/, 'הוספתי לתור. זה הבא בתור.'], [/^Added to the queue, after (\d+) others?\.$/, 'הוספתי לתור. לפניו: $1.'],
  [/^For this request I work on my own\..*$/s, 'בבקשה הזאת אני בעבודה עצמאית. כדי שזה יישאר, אפשר להפעיל את זה תחת Abilities.'],
  [/^From now on I work on my own.*$/s, 'מעכשיו אני בעבודה עצמאית, ובשאלות רק על מה שחשוב. אפשר לשנות את זה תחת Abilities.'],
  [/^Done: /, 'הסתיים: '], [/^Did not work: /, 'לא הצליח: '], [/^Needs your OK: /, 'מחכה לאישור שלך: '], [/^Time's up: (.*)\.$/, 'הזמן נגמר: $1.'], [/^Time's up\.$/, 'הזמן נגמר.'],
  [/^Today on: /, 'התקדמות היום: '], [/^About your goal: /, 'שאלה על המטרה: '], [/^Reached: /, 'המטרה הושגה: '], [/^You promised(?: ([^:]+))?: /, 'הבטחת ל$1: ', 'הבטחת: '], [/^Good morning$/, 'בוקר טוב'], [/^It happened$/, 'זה קרה'],
  [/^I stopped watching$/, 'הפסקתי לעקוב'], [/^I can't watch this from here$/, 'אי אפשר לעקוב אחרי זה מכאן'], [/^Something to catch early: /, 'כדאי לטפל בזה מוקדם: '], [/^This is getting close: /, 'זה מתקרב: '], [/^I found a way to get better$/, 'מצאתי דרך להשתפר'], [/^While it was quiet$/, 'בזמן השקט'],
  [/^Run this(?: in ([^\n]+))?\?(?=\n|$)/, 'להריץ את זה בתיקייה $1?', 'להריץ את זה?'], [/^Click ("[^\n]*")(?: \(in ([^\n]*)\))?\?$/, 'ללחוץ על $1 ב־$2?', 'ללחוץ על $1?'], [/^Type ("[^\n]*")(?: \(in ([^\n]*)\))?\?$/, 'להקליד $1 ב־$2?', 'להקליד $1?'], [/^Press ([^\n:]+): ([^\n]*?)(?: \(in ([^\n]*)\))?\?$/, 'ללחוץ על $1 ב־$3: $2?', 'ללחוץ על $1: $2?'], [/^Drag: ([^\n]*?)(?: \(in ([^\n]*)\))?\?$/, 'לגרור ב־$2: $1?', 'לגרור: $1?'],
  [/^Can I use your mouse and keyboard for this\? Move the mouse at any time to stop me\.$/, 'אפשר להשתמש בעכבר ובמקלדת בשביל זה? הזזת העכבר עוצרת אותי.'], [/^Remember this\?/, 'לזכור את זה?'], [/^Open ([^\n]+)\?$/, 'לפתוח את $1?'], [/^Show ([^\n]+)\?$/, 'להציג את $1?'], [/^Use ([^\n?]+)\?/, 'להשתמש ב־$1?'],
  [/^Tap ("[^\n]*")\? \(([^\n]*)\)$/, 'ללחוץ על $1 ב־$2?'], [/^Type into ([^\n]+)\?$/, 'להקליד ב־$1?'], [/^Press Enter in ([^\n]+)\? It may send this\.$/, 'ללחוץ Enter ב־$1? אולי זה ישלח.'], [/^Attached: /, 'צורפו: '], [/^Okay, I'll keep asking\.$/, 'בסדר, אמשיך לשאול.'],
  [/^Always allow ([^\n]+), without asking\?[\s\S]*$/, 'לאשר תמיד, בלי לשאול: $1?\nרק כשביקשת, ורק במכשיר הזה. אפשר לבטל תחת Abilities.'], [/^Ask your ([^\n]+) to do this\?/, 'לבקש את זה מהמכשיר $1?'], [/^Send this to ([^\n]+)\?/, 'לשלוח את זה אל $1?'], [/^On your ([^\n:]+): /, 'במכשיר $1: '],
];
/** One of Krys' own sentences in the user's language. Anything it has no Hebrew for stays as it is. */
function inLang(text, l) {
  if (l !== 'he') return text;
  const on = /^(On your [^\n:]+: )([\s\S]*)$/.exec(text); if (on) return inLang_(on[1]) + inLang_(on[2]);
  return inLang_(text);
}
const inLang_ = text => {
  for (const [re, to, without] of FIXED) { const m = re.exec(text); if (m) return text.slice(0, m.index) + (without !== undefined && m.at(-1) === undefined ? without : to).replace(/\$(\d)/g, (_, n) => m[n] ?? '') + text.slice(m.index + m[0].length); }
  return text;
};
module.exports = { langOf, answerIn, switchTo, inLang };

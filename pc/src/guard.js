'use strict';
/** Decides which actions need the user's yes. Kept in code so that no model, and no text on a screen, can talk it round. */
const RISKY = /(?<![\p{L}\p{N}])(send|post|publish|tweet|pay|buy|purchase|order|check ?out|delete|remove|erase|clear|discard|trash|transfer|withdraw|confirm|submit|subscribe|install|uninstall|call|dial|book|reserve|donate|block|report|sign out|log ?out|reset|format|accept|agree|allow|authori[sz]e|approve|grant|enable|disable|overwrite|replace|shut ?down|restart|merge|deploy|push|run|execute|save|password)(?![\p{L}\p{N}])|שלח|שליח|פרסמ|פרסם|פרסום|תשלום|שלם|קנה|קנייה|לקנות|רכיש|הזמנ|הזמן|מחק|מחיק|הסר|העבר|אישור|אשר|התקן|התקש|חייג|הירש|התנתק|אפס|חסום|מסכים|שמור|כיבוי|סיסמ/iu;
const GUARDED = /bank|wallet|paypal|payment|checkout|leumi|hapoalim|discount bank|mizrahi|isracard|revolut|crypto|coinbase|binance|authenticator|password|bitwarden|1password|keepass|בנק|תשלום|סיסמ|regedit|registry editor|task manager|windows security/i;
const TERMINAL = /terminal|powershell|command prompt|cmd\.exe|konsole|xterm|alacritty|kitty|wezterm|tilix|warp|bash|zsh|administrator:/i;
const SEARCH = /search|find|url|address bar|web address|חיפוש|חפש/i;
const KEYS = [/^(win|super|meta)\+r$/, /^alt\+f4$/, /^(shift\+)?delete$/, /^ctrl\+alt\+/, /^(win|super|meta)$/, /^ctrl\+(shift\+)?(w|q|s|enter)$/, /^alt\+f2$/];
const risky = s => RISKY.test(String(s).length <= 80 ? s : String(s).slice(0, 60));
module.exports = {
  risky, guarded: s => GUARDED.test(s), terminal: s => TERMINAL.test(s), searchBox: s => SEARCH.test(s),
  riskyKeys: k => KEYS.some(r => r.test(k)), link: u => /^(https?|mailto):\S+$/i.test(u),
};

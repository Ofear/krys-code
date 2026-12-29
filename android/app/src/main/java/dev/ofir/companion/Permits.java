package dev.ofir.companion;

import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** What the user said may be done without asking again. A permission covers one kind of action in one app, on this device only.
 *  No model can grant one, and it counts only while doing what the user just asked for. The same rules as permit.js. */
public final class Permits {
    public interface Store { String get(); void set(String s); }
    public static final class Scope { public String key, label, kind, app; public List<String> words = new ArrayList<>(); }

    private static Pattern w(String s, String he) { return Pattern.compile("(?iu)(?<![\\p{L}\\p{N}])(?:" + s + ")(?![\\p{L}\\p{N}])" + (he.isEmpty() ? "" : "|" + he)); }
    /** Costly, public or hard to undo. These always ask. */
    private static final Pattern NEVER = w("pay|payments?|money|cash|invoice|buy|purchase|order|check ?out|transfer|withdraw|donate|book|reserve|subscribe|delete|remove|erase|clear|discard|trash|install|uninstall|reset|format|password|passcode|accept|agree|allow|authori[sz]e|approve|grant|enable|disable|sign out|log ?out|shut ?down|restart|block|report|confirm|post|publish|tweet|deploy|merge|push|run|execute|overwrite|replace|call|dial|invite|share",
            "תשלום|כסף|שלם|לשלם|קנה|לקנות|קנייה|רכיש|הזמנ|הזמן|מחק|מחיק|הסר|העבר|אישור|אשר|התק|פרסמ|פרסם|פרסום|סיסמ|שתף|התקשר");
    private static final Pattern SEND = w("send|reply|respond", "שלח|שליח|השב"), SAVE = w("save", "שמור|שמירה"),
            SEND_ASKED = w("send|text|message|reply|respond|answer|write|tell|say|ask|email|mail|dm|let (?:him|her|them) know", "שלח|תכתב|תכתוב|כתוב|תגיד|תענה|תשיב|הודע|תודיע|תשאל|מייל"),
            SAVE_ASKED = w("save|write|edit|change|fill|update|keep", "שמור|תשמור|תכתוב|תערוך|תשנה|תמלא|תעדכן"),
            STANDING = Pattern.compile("(?iu)\\balways\\b|without asking|(?:don'?t|stop|no need to|never) (?:ask|check)|תמיד|בלי לשאול|אל תשאל|תפסיק לשאול|תפסיקי לשאול");
    private static final String[][] ALIAS = {{"whatsapp", "whats app", "וואטסאפ", "ווטסאפ", "ווטצאפ", "וואצאפ"}, {"telegram", "טלגרם"}, {"slack", "סלאק"}, {"gmail", "ג'ימייל", "mail", "מייל"}, {"messages", "sms", "הודעות"}, {"signal", "סיגנל"}, {"discord", "דיסקורד"}};

    private static boolean names(String text, String app) {
        text = text.toLowerCase(Locale.ROOT); app = app.toLowerCase(Locale.ROOT);
        for (String[] a : ALIAS) if (app.equals(a[0])) { for (String n : a) if (text.contains(n)) return true; return false; }
        return !app.isEmpty() && text.contains(app);
    }

    private static Scope scope(String kind, String app, String pkg, String label) { Scope s = new Scope(); s.kind = kind; s.app = app; s.key = kind + "@" + pkg; s.label = label; return s; }
    /** What this tap would be, or null when it must always be asked. app is its name, pkg what Android says it is. enter: the Enter key in a text box. */
    public static Scope step(String what, String app, String pkg, boolean enter) {
        if (app.isEmpty() || Guard.guarded(pkg) || Guard.guarded(app) || NEVER.matcher(what).find()) return null;
        if (enter || SEND.matcher(what).find()) return scope("send", app, pkg, "sending in " + app);
        if (SAVE.matcher(what).find()) return scope("save", app, pkg, "saving in " + app);
        return null;
    }
    public static Scope service(String server, String tool, String title, boolean destructive) {
        String t = tool.replaceAll("[_-]", " ");
        if (destructive || NEVER.matcher(t).find() || NEVER.matcher(title).find()) return null;
        Scope s = new Scope(); s.kind = "tool"; s.key = "tool:" + server + "/" + tool; s.label = server + ": " + (title.isEmpty() ? t : title);
        for (String x : (server + " " + t + " " + title).toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) if (x.length() > 2) s.words.add(x);
        return s;
    }

    /** Is this what the user just asked for, in their own words? Otherwise something on a screen could spend the permission. */
    static boolean asked(Scope s, String words) {
        if (s.kind.equals("tool")) { String t = words.toLowerCase(Locale.ROOT); for (String x : s.words) if (t.contains(x)) return true; return false; }
        return (s.kind.equals("send") ? SEND_ASKED : SAVE_ASKED).matcher(words).find() || names(words, s.app);
    }
    private static final Pattern GRANT = Pattern.compile("(?iu)" + "\\bjust do it\\b|\\bdo (?:it|this|that|them|everything|things|all of it)(?: all)? (?:by yourself|on your own|yourself|without (?:me|asking))|\\b(?:work|continue|go on|act|handle it|manage) (?:by yourself|on your own|without (?:me|asking))|\\b(?:don'?t|do not|never|no need to|stop|without) ask(?:ing)?\\b(?! (?:him|her|them|dana))|\\bi trust you\\b|\\byou have my (?:permission|approval|ok|okay)\\b|\\bi (?:approve|allow it|give you permission)\\b|(?:^|[,.!] *|\\band |\\byes,? )(?:it'?s|that'?s|all) (?:is )?(?:ok|okay|fine|approved)(?=$|[,.!]| (?:to|do|go|just|with me|you can))|\\byou (?:can|may) (?:just )?(?:do it|go ahead|run (?:it|them|commands)|continue)\\b"), GRANT_HE = Pattern.compile("(?<!(?:אל|לא|האם)\\s)תעבו?ד[יו]?\\s+(?:מעכשיו\\s+)?(?:בעצמך|לבד)|תעש[הי] (?:את זה |הכל |הכול )?(?:לבד|בעצמך|בלי לשאול)|(?:בלי|אל|לא צריך|אין צורך) (?:לשאול|תשאל|תשאלי)|תפסיק(?:י)? לשאול|אני (?:מאשר|מאשרת|סומך|סומכת)|יש לך (?:אישור|רשות)|(?:^|[,.!] *)זה בסדר(?=$|[,.!]| ל| ת)|מאושר"),
            REFUSE = Pattern.compile("(?iu)" + "(?<!\\b(?:i|we|it|he|she|they|that|this) )\\b(?:don'?t|do not|never)(?: just)? (?:do|work|continue|go on|act|handle|manage|decide)\\b|\\b(?:don'?t|do not|didn'?t|never) (?:want|like) you to\\b|\\byou (?:shouldn'?t|can'?t|mustn'?t|(?:should|can|must|may) not)(?: just)? (?:do|work|continue|go on|act|handle|manage|decide)\\b|(?:לא|אל)\\s+(?:(?:רוצה|צריכה?|כדאי|מסכימ?ה?)\\s+)?ש?תע(?:בו?ד|ש)|\\b(?:don'?t|do not|never|mustn'?t|shouldn'?t|nothing|no one)\\b(?:(?!,\\s*(?:just |and |please )*(?:do|fix|go|continue|work|finish|handle|make|run)\\b)[^.!?\\n])*\\bwithout (?:asking|my|telling)|(?:^|[\\s,])(?:אל|לא|אסור|אף פעם|שום דבר)\\s(?:(?!,\\s*(?:פשוט )?ת(?:עש|עבו?ד|משי|תקן|סיי))[^.!?\\n])*בלי (?:לשאול|לבקש|אישור|רשות)|\\b(?:not|isn'?t|wasn'?t|never) (?:ok|okay|fine|approved|allowed)\\b|\\bi (?:don'?t|do not|didn'?t) (?:approve|allow|trust)|\\bis (?:it|that|this) (?:ok|okay|fine)\\b|לא (?:בסדר|מאשר|מאשרת|מאושר)"), REACHES = w("send|reply|respond|post|message|email|mail|comment|forward|notify|dm", "");
    /** Did the user hand over the decisions, in their own words? "It's OK, just do it", "don't ask me". A question or a refusal never counts. */
    public static boolean grant(String t) { t = t == null ? "" : t.replace('\u2019', '\''); return !REFUSE.matcher(t).find() && !t.trim().endsWith("?") && (GRANT.matcher(t).find() || GRANT_HE.matcher(t).find()); }
    /** "From now on", "always", "stop asking": handed over for good, not only for the work at hand. */
    private static final String ALONE = "(?:work|act|continue|decide|go on|do (?:it|this|everything|things)(?: all)?) (?:by yourself|on your own|yourself|without asking(?: me)?)";
    private static final Pattern LASTING = Pattern.compile("(?iu)\\b" + ALONE + ",? (?:from now on|always)\\b|\\bfrom now on,? (?:please )?(?:just )?" + ALONE + "\\b|\\balways " + ALONE + "\\b|(?:\\bnever ask(?: me)?(?: again| any ?more)?|\\bstop asking(?: me)?|\\b(?:don'?t|do not) ask(?: me)? (?:again|any ?more))\\s*(?:$|[.!,;])"
            + "|תעבו?ד[יו]? (?:מעכשיו|תמיד|מהיום)(?: והלאה)? (?:בעצמך|לבד)|תעבו?ד[יו]? (?:בעצמך|לבד) (?:מעכשיו|תמיד|מהיום)|(?:מעכשיו|מהיום|תמיד)(?: והלאה)?,? תעבו?ד[יו]? (?:בעצמך|לבד)|(?:אל תשאלי?(?: אותי)?(?: יותר| שוב)|תפסיקי? לשאול(?: אותי)?(?: יותר)?)\\s*(?:$|[.!,;])|(?:מעכשיו|מהיום),? אל תשאלי?|תעש[הי] (?:הכל |הכול |את זה )?(?:לבד|בעצמך) (?:מעכשיו|תמיד|מהיום)|(?:מעכשיו|מהיום|תמיד),? תעש[הי] (?:הכל |הכול |את זה )?(?:לבד|בעצמך)");
    public static boolean lasting(String t) { return grant(t) && LASTING.matcher(t.replace('\u2019', '\'')).find(); }
    /** Tools that reach other people. Where the app asks, these go without a question only when the user asked for a message. */
    static boolean reaches(String tool, String title, String words) { return REACHES.matcher(tool.replaceAll("[_-]", " ") + " " + title).find() && !SEND_ASKED.matcher(words).find(); }
    /** Did the user themselves ask for a standing permission? */
    public static boolean standing(String t) { return STANDING.matcher(t).find(); }

    private final Store store;
    public Permits(Store s) { store = s; }
    public synchronized JSONArray list() { try { String s = store.get(); return s == null || s.isEmpty() ? new JSONArray() : new JSONArray(s); } catch (JSONException e) { return new JSONArray(); } }
    private int at(JSONArray l, String key) { for (int i = 0; i < l.length(); i++) if (l.optJSONObject(i).optString("key").equals(key)) return i; return -1; }
    public synchronized boolean ok(Scope s, String words) {
        JSONArray l = list(); int i = s == null ? -1 : at(l, s.key);
        if (i < 0 || !asked(s, words)) return false;
        try { l.getJSONObject(i).put("n", l.getJSONObject(i).optInt("n") + 1); } catch (JSONException e) { /* never */ }
        store.set(l.toString()); return true;
    }
    public synchronized void add(Scope s) { JSONArray l = list(); if (s == null || at(l, s.key) >= 0) return; try { l.put(new JSONObject().put("key", s.key).put("label", s.label).put("t", System.currentTimeMillis()).put("n", 0)); } catch (JSONException e) { return; } store.set(l.toString()); }
    public synchronized void drop(String key) { JSONArray l = list(), o = new JSONArray(); for (int i = 0; i < l.length(); i++) if (!l.optJSONObject(i).optString("key").equals(key)) o.put(l.optJSONObject(i)); store.set(o.toString()); }
    /** How much the user wants to be asked: own (only what matters), risky (every risky step), task (once per request) or every (before every step). The same four as on the computer. */
    static String asks(boolean own, String chosen) { return own ? "own" : "task".equals(chosen) || "every".equals(chosen) ? chosen : "risky"; }
    /** Before a tap, a press or typing: "" to go on, "once" to ask once for this request, "step" to ask about this very step. allowed: the user already said yes in this request. */
    static String before(String asks, boolean allowed) { return "every".equals(asks) ? "step" : "task".equals(asks) && !allowed ? "once" : ""; }
    /** The list of what the newer rules would have changed, with one more line: the last 200, as JSON. */
    static String noted(String list, String rule, String what, long now) {
        try {
            org.json.JSONArray a = new org.json.JSONArray(list), out = new org.json.JSONArray();
            a.put(new org.json.JSONObject().put("t", now).put("rule", rule).put("what", what == null ? "" : what.substring(0, Math.min(120, what.length()))));
            for (int i = Math.max(0, a.length() - 200); i < a.length(); i++) out.put(a.get(i));
            return out.toString();
        } catch (org.json.JSONException e) { return "[]"; }
    }
    /** How many of them are from the last seven days. */
    static int notedLately(String list, long now) {
        try { org.json.JSONArray a = new org.json.JSONArray(list); int n = 0; for (int i = 0; i < a.length(); i++) if (now - a.getJSONObject(i).optLong("t") < 7 * 86400000L) n++; return n; } catch (org.json.JSONException e) { return 0; }
    }
}

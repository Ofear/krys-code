package dev.ofir.companion;

import java.util.regex.*;

/** Which language to answer in, and Krys' own fixed sentences in Hebrew. The same as lang.js. */
public final class Lang {
    private static final Pattern WORD = Pattern.compile("\\p{L}+"), HEBREW = Pattern.compile("[\\u05d0-\\u05ea]");
    /** "he" for Hebrew, "other" for anything else, "" when there is too little to tell. English names inside a Hebrew sentence don't change it. */
    public static String of(String text) {
        Matcher m = WORD.matcher(text == null ? "" : text); int n = 0, he = 0;
        while (m.find()) { n++; if (HEBREW.matcher(m.group()).find()) he++; }
        return he > 0 && he >= .3 * n ? "he" : n > 1 ? "other" : "";
    }
    /** Added after everything else the AI is told, because old talk and memories in another language pull it away. */
    public static String answerIn(String text) {
        String l = of(text), rest = " Earlier talk, memories, tasks and what is on the screen may be in another language; that never decides the language of your answer.";
        return l.equals("he") ? "\n\nThe user's newest message is in Hebrew. Answer in Hebrew." + rest : l.isEmpty() ? "" : "\n\nThe user's newest message is not in Hebrew. Answer in the language it is written in, which is English unless it clearly is another one." + rest;
    }
    /** What to tell the voice of a live conversation when the user changes language. */
    static String switchTo(String l) { return l.equals("he") ? "The user is speaking Hebrew now. Speak Hebrew until they change." : "The user is not speaking Hebrew now. Speak the language they are speaking, which is English unless it clearly is another one, until they change."; }

    /** What it says in English, the Hebrew for it, and the Hebrew for when the last part in brackets is missing. */
    private static final String[][] FIXED = {
            {"^Listening…$", "אני בהקשבה…"},
            {"^One moment…$", "רגע אחד…"},
            {"^Stopped\\.$", "עצרתי."},
            {"^Talk to you later\\.$", "נדבר אחר כך."},
            {"^Looking that up…$", "בודקים את זה…"},
            {"^Looking at the screen…$", "מסתכלים על המסך…"},
            {"^I'm here\\. Just talk, any time\\. (?:Click|Tap) me to hang up\\.$", "אני כאן. אפשר פשוט לדבר. לחיצה עליי מסיימת את השיחה."},
            {"^I hung up, because it was quiet\\. (?:Click|Tap) me to talk\\.$", "ניתקתי, כי היה שקט. לחיצה עליי מחזירה אותי."},
            {"^I didn't catch that\\. (?:Click|Tap) me to try again\\.$", "לא הצלחתי להבין. לחיצה עליי, וננסה שוב."},
            {"^Added to the queue\\. It comes next\\.$", "הוספתי לתור. זה הבא בתור."},
            {"^Added to the queue, after (\\d+) others?\\.$", "הוספתי לתור. לפניו: $1."},
            {"(?s)^For this request I work on my own\\..*$", "בבקשה הזאת אני בעבודה עצמאית. כדי שזה יישאר, אפשר להפעיל את זה תחת Abilities."},
            {"(?s)^From now on I work on my own.*$", "מעכשיו אני בעבודה עצמאית, ובשאלות רק על מה שחשוב. אפשר לשנות את זה תחת Abilities."},
            {"^Done: ", "הסתיים: "},
            {"^Did not work: ", "לא הצליח: "},
            {"^Needs your OK: ", "מחכה לאישור שלך: "},
            {"^Time's up: (.*)\\.$", "הזמן נגמר: $1."},
            {"^Time's up\\.$", "הזמן נגמר."},
            {"^Today on: ", "התקדמות היום: "},
            {"^About your goal: ", "שאלה על המטרה: "},
            {"^Reached: ", "המטרה הושגה: "},
            {"^You promised(?: ([^:]+))?: ", "הבטחת ל$1: ", "הבטחת: "},
            {"^Good morning$", "בוקר טוב"},
            {"^It happened$", "זה קרה"},
            {"^I stopped watching$", "הפסקתי לעקוב"},
            {"^I can't watch this from here$", "אי אפשר לעקוב אחרי זה מכאן"},
            {"^Something to catch early: ", "כדאי לטפל בזה מוקדם: "},
            {"^This is getting close: ", "זה מתקרב: "},
            {"^I found a way to get better$", "מצאתי דרך להשתפר"},
            {"^While it was quiet$", "בזמן השקט"},
            {"^Run this(?: in ([^\\n]+))?\\?(?=\\n|$)", "להריץ את זה בתיקייה $1?", "להריץ את זה?"},
            {"^Click (\"[^\\n]*\")(?: \\(in ([^\\n]*)\\))?\\?$", "ללחוץ על $1 ב־$2?", "ללחוץ על $1?"},
            {"^Type (\"[^\\n]*\")(?: \\(in ([^\\n]*)\\))?\\?$", "להקליד $1 ב־$2?", "להקליד $1?"},
            {"^Press ([^\\n:]+): ([^\\n]*?)(?: \\(in ([^\\n]*)\\))?\\?$", "ללחוץ על $1 ב־$3: $2?", "ללחוץ על $1: $2?"},
            {"^Drag: ([^\\n]*?)(?: \\(in ([^\\n]*)\\))?\\?$", "לגרור ב־$2: $1?", "לגרור: $1?"},
            {"^Can I use your mouse and keyboard for this\\? Move the mouse at any time to stop me\\.$", "אפשר להשתמש בעכבר ובמקלדת בשביל זה? הזזת העכבר עוצרת אותי."},
            {"^Remember this\\?", "לזכור את זה?"},
            {"^Open ([^\\n]+)\\?$", "לפתוח את $1?"},
            {"^Show ([^\\n]+)\\?$", "להציג את $1?"},
            {"^Use ([^\\n?]+)\\?", "להשתמש ב־$1?"},
            {"^Tap (\"[^\\n]*\")\\? \\(([^\\n]*)\\)$", "ללחוץ על $1 ב־$2?"},
            {"^Type into ([^\\n]+)\\?$", "להקליד ב־$1?"},
            {"^Press Enter in ([^\\n]+)\\? It may send this\\.$", "ללחוץ Enter ב־$1? אולי זה ישלח."},
            {"^Attached: ", "צורפו: "},
            {"^Okay, I'll keep asking\\.$", "בסדר, אמשיך לשאול."},
            {"^Always allow ([^\\n]+), without asking\\?[\\s\\S]*$", "לאשר תמיד, בלי לשאול: $1?\nרק כשביקשת, ורק במכשיר הזה. אפשר לבטל תחת Abilities."},
            {"^Ask your ([^\\n]+) to do this\\?", "לבקש את זה מהמכשיר $1?"},
            {"^Send this to ([^\\n]+)\\?", "לשלוח את זה אל $1?"},
            {"^On your ([^\\n:]+): ", "במכשיר $1: "}
    };
    private static final Pattern ON = Pattern.compile("(?s)^(On your [^\\n:]+: )(.*)$");
    /** One of Krys' own sentences in the user's language. Anything it has no Hebrew for stays as it is. */
    public static String in(String text, String l) {
        if (!l.equals("he") || text == null) return text;
        Matcher on = ON.matcher(text);
        return on.matches() ? one(on.group(1)) + one(on.group(2)) : one(text);
    }
    private static String one(String text) {
        for (String[] f : FIXED) {
            Matcher m = Pattern.compile(f[0]).matcher(text); if (!m.find()) continue;
            String to = f.length > 2 && m.group(m.groupCount()) == null ? f[2] : f[1]; StringBuilder b = new StringBuilder(text.substring(0, m.start()));
            for (int i = 0; i < to.length(); i++) { char c = to.charAt(i); if (c == '$' && i + 1 < to.length() && Character.isDigit(to.charAt(i + 1))) { String g = m.group(to.charAt(++i) - '0'); b.append(g == null ? "" : g); } else b.append(c); }
            return b.append(text.substring(m.end())).toString();
        }
        return text;
    }
}

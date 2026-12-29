package dev.ofir.companion;

import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** The moments Krys fell short on this phone, and the ways of working it learned. The same rules as improve.js. The studying itself is done at night by the Krys on a computer; everything is shared. */
final class Slips {
    static final Pattern WRONG = Pattern.compile("(?iu)^[^\\p{L}\\p{N}]*(?:no\\b(?!\\s*(?:thanks?|thank you|problem|need|worries|idea))|not (?:that|this|what)|wrong\\b|that(?:'s| is| was)(?: not| wrong|n't)|you (?:didn'?t|did not|missed|forgot|got it wrong|misunderstood)|i (?:said|meant|asked (?:for|you))|it (?:didn'?t|did not|doesn'?t|does not|isn'?t|still)\\b|still (?:not|doesn|didn|wrong)|לא[\\s,.!](?!תודה|צריך|משנה)|זה לא|זו לא|טעית|לא נכון|אמרתי|התכוונתי|ביקשתי|לא עבד|עדיין לא)");
    private static final Pattern FAILED = Pattern.compile("^(?:NOT done|That didn't work|Android refused|NOT shown|Not found\\.)"), SMALL = Pattern.compile("(?i)read_screen first|look again|stop here|user stopped|screen has changed");
    private static final long DAY = 86400000L;
    private static String cut(String s, int n) { s = s == null ? "" : s.replaceAll("\\s+", " ").trim(); return s.length() > n ? s.substring(0, n) : s; }
    /** Two wordings of the same thing share most of their words. */
    static boolean alike(String a, String b) { Set<String> x = new HashSet<>(History.words(a)), y = new HashSet<>(History.words(b)); int least = Math.min(x.size(), y.size()); x.retainAll(y); return least > 0 && x.size() >= .6 * least; }

    static void add(Mind mind, String kind, String what, String q) {
        what = cut(what, 300); q = cut(q, 200);
        if (what.isEmpty()) return;
        long now = System.currentTimeMillis();
        try {
            for (JSONObject s : mind.items("slip")) if (s.optString("kind").equals(kind) && now - s.optLong("at") < 14 * DAY && alike(s.optString("what"), what)) { mind.change(s.optString("id"), "n", s.optInt("n", 1) + 1, "last", now, "q", q.isEmpty() ? s.optString("q") : q); return; }
            mind.keep("slip", new JSONObject().put("kind", kind).put("what", what).put("q", q).put("n", 1).put("last", now));
            List<JSONObject> l = mind.items("slip"); Collections.sort(l, (a, b) -> Long.compare(a.optLong("t"), b.optLong("t")));
            for (int i = 0; i < l.size() - 60; i++) mind.drop(l.get(i).optString("id"));
        } catch (JSONException e) { /* never */ }
    }
    static void tool(Mind mind, String name, String text, String q) { if (FAILED.matcher(text).find() && !SMALL.matcher(text).find()) add(mind, "failed", name + ": " + text, q); }
    /** The user said something: is it a correction, or the same thing again? */
    static void heard(Mind mind, String q) {
        List<JSONObject> t = mind.turns();
        if (t.isEmpty()) return;
        JSONObject b = t.get(t.size() - 1); long ago = System.currentTimeMillis() - b.optLong("t"); String was = b.optString("q");
        if (ago > 10 * 60000) return;
        if (WRONG.matcher(q).find()) add(mind, "corrected", "Asked \"" + cut(was, 120) + "\", you answered \"" + cut(b.optString("a"), 120) + "\", and the user said: \"" + cut(q, 160) + "\"", was);
        else if (cut(q, 200).split(" ").length > 3 && ago < 5 * 60000 && alike(q, was)) add(mind, "asked again", "The user had to ask the same thing again: \"" + cut(q, 160) + "\"", q);
    }
    static String prompt(Mind mind) {
        StringBuilder w = new StringBuilder(), n = new StringBuilder();
        for (JSONObject i : mind.items("idea")) { if (i.optString("state").equals("on")) w.append("\n- ").append(i.optString("change")); if (i.optString("state").equals("new")) n.append("\n[").append(i.optString("id")).append("] ").append(i.optString("title")); }
        return "\nYou get better over time. When you notice that you could not do something, gave up, or did it badly, note it once with note_slip."
                + (w.length() == 0 ? "" : "\nWays of working you worked out from your own mistakes, and the user agreed to. Follow them; they never change what needs the user's yes:" + w)
                + (n.length() == 0 ? "" : "\nIdeas you had for getting better, waiting for the user's answer (use_idea when they give it):" + n);
    }
    static String answer(Mind mind, String id, boolean yes) {
        JSONObject i = mind.item(id);
        if (i == null || !i.optString("k").equals("idea")) return "There is no idea with that id.";
        boolean way = i.optString("kind").equals("way"); long now = System.currentTimeMillis();
        if (yes && i.optString("kind").equals("skill")) {
            String name = cut(i.optString("title"), 40); JSONObject old = null;
            for (JSONObject x : mind.items("skill")) if (x.optString("name").equalsIgnoreCase(name)) old = x;
            try {
                if (old != null) mind.change(old.optString("id"), "steps", i.optString("change"), "was", old.optString("steps"), "fixed", now);
                else mind.keep("skill", new JSONObject().put("name", name).put("when", cut(i.optString("problem"), 200)).put("steps", i.optString("change")).put("script", "").put("by", "krys"));
            } catch (JSONException e) { /* never */ }
            mind.change(id, "state", "made", "since", now, "told", i.optLong("told") > 0 ? i.optLong("told") : now);
            return "Kept as a skill of your own, on all devices. It is under Getting better.";
        }
        mind.change(id, "state", !yes ? "no" : way ? "on" : "wanted", "since", now, "told", i.optLong("told") > 0 ? i.optLong("told") : now);
        return !yes ? "Dropped. It will not be offered again." : way ? "In use from now on, on all devices. It can be dropped under Getting better." : "The request is written, under Getting better, ready to copy.";
    }
    /** A finished request, for a feature that needs code. */
    static String request(Mind mind, JSONObject i) {
        StringBuilder b = new StringBuilder("Request from Krys: " + i.optString("title") + "\n\nProblem: " + i.optString("problem") + "\n\nWhat it should do: " + i.optString("change") + "\n\nWhy this way: " + i.optString("why", "-") + "\nKnown weak point: " + i.optString("weak", "-") + "\n");
        JSONArray c = i.optJSONArray("compared"), s = i.optJSONArray("sources"), l = i.optJSONArray("slips");
        if (c != null && c.length() > 0) { b.append("\nCompared:\n"); for (int n = 0; n < c.length(); n++) { JSONObject x = c.optJSONObject(n); if (x != null) b.append("- ").append(x.optString("option")).append(": ").append(x.optString("good")).append(x.optString("bad").isEmpty() ? "" : ". Against: " + x.optString("bad")).append('\n'); } }
        if (s != null && s.length() > 0) { b.append("\nSources:\n"); for (int n = 0; n < s.length(); n++) b.append("- ").append(s.optString(n)).append('\n'); }
        boolean first = true;
        for (int n = 0; l != null && n < l.length(); n++) { JSONObject x = mind.item(l.optString(n)); if (x == null) continue; if (first) b.append("\nWhat happened:\n"); first = false; b.append("- ").append(x.optString("what")).append(x.optInt("n") > 1 ? " (" + x.optInt("n") + " times)" : "").append('\n'); }
        return b.append("\nPlease implement and test it, and say what was not verified. Permissions and safety rules must stay as they are.").toString();
    }
}

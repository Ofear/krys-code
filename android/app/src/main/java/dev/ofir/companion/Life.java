package dev.ofir.companion;

import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** The tools and rules behind promises, decisions, routines and standing tasks. The same as life.js. Everything is kept in the shared mind, so it is the same on every device. */
public final class Life {
    static final Set<String> WRITES = new HashSet<>(Arrays.asList("note_promise", "note_decision", "decision_outcome", "watch_for", "do_tonight", "done_with", "change_routine", "use_idea", "note_slip", "start_goal", "answer_goal", "note_aim", "answer_hint"));
    static final Set<String> NAMES = new HashSet<>(Arrays.asList("note_promise", "note_decision", "decision_outcome", "watch_for", "do_tonight", "done_with", "use_routine", "ask_future_me", "brief_me", "change_routine", "use_idea", "note_slip", "start_goal", "answer_goal", "note_aim", "answer_hint"));
    static final String[] KINDS = {"promise", "watch", "night", "routine", "skill", "decision", "idea", "slip", "goal", "aim", "hint", "risk"};
    public interface Future { String ask(String question) throws Exception; }

    static long when(String s, long other) {
        s = s == null ? "" : s.trim();
        if (s.isEmpty()) return other;
        try { return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US).parse(s.contains("T") ? s : s + "T09:00").getTime(); } catch (java.text.ParseException e) { return other; }
    }
    static String day(long t) { return new SimpleDateFormat("EEE, MMM d, HH:mm", Locale.US).format(new Date(t)); }
    private static String cut(String s, int n) { s = s.trim(); return s.length() > n ? s.substring(0, n) : s; }
    private static String if_(String before, String v) { return v.isEmpty() ? "" : before + v; }

    public static String line(JSONObject x) {
        String w = x.optString("what");
        switch (x.optString("k")) {
            case "promise": return "promised" + if_(" ", x.optString("to")) + ": " + w + (x.optLong("due") > 0 ? ", due " + day(x.optLong("due")) : "") + (x.optString("draft").isEmpty() ? "" : " (a draft is ready)");
            case "decision": return "decided: " + w + ". Why: " + x.optString("why") + if_(". Instead of: ", x.optString("instead")) + if_(". How it went: ", x.optString("outcome")) + (x.optBoolean("regret") ? " (regrets it)" : "");
            case "watch": return "watching for: " + w + if_(". Last look: ", x.optString("last"));
            case "night": return "for tonight: " + w;
            case "routine": return "routine \"" + x.optString("name") + "\"" + if_(": ", x.optString("about"));
            case "goal": {
                String s = x.optString("state"), r = x.optString("result"); JSONArray l = x.optJSONArray("log"); JSONObject z = l == null || l.length() == 0 ? null : l.optJSONObject(l.length() - 1);
                return "goal: " + w + " (" + (s.equals("active") ? "working on it" : s.equals("waiting") ? "waiting for the user: " + x.optString("ask") : s.equals("finished") ? "reached" : "paused") + ")" + (z == null ? "" : ". Last step: " + z.optString("did")) + (r.isEmpty() ? "" : ". Result: " + cut(r, 1500));
            }
            case "aim": return "matters now: " + w;
            case "hint": return "noticed: " + x.optString("title") + ". " + x.optString("why") + " " + x.optString("offer");
            case "risk": return "early warning: " + x.optString("title") + ", " + day(x.optLong("date")) + ". " + x.optString("why") + " To prevent it: " + x.optString("step");
            case "task": return Tasks.line(x);
            default: return "";
        }
    }
    /** Something that takes days. The device it was given to does the work; another one takes over when that one is off. */
    static JSONObject goal(Mind mind, String what, String done, long by, String me) throws JSONException { return mind.keep("goal", new JSONObject().put("what", cut(what, 1200)).put("done", cut(done, 400)).put("by", by).put("state", "active").put("next", System.currentTimeMillis()).put("dev", me)); }
    static int openGoals(Mind mind) { int n = 0; for (JSONObject g : mind.items("goal")) if (!g.optString("state").equals("finished")) n++; return n; }

    public static String run(String name, JSONObject a, Mind mind, String me, String device, Future future) throws Exception {
        String what = a.optString("what").trim();
        switch (name) {
            case "note_promise": {
                if (what.isEmpty()) return "Say what was promised.";
                String to = cut(a.optString("to"), 60);
                for (JSONObject p : mind.items("promise")) if (p.optString("what").equalsIgnoreCase(what)) { mind.change(p.optString("id"), "due", when(a.optString("due"), p.optLong("due")), "to", to.isEmpty() ? p.optString("to") : to); return "Already kept, brought up to date [" + p.optString("id") + "]."; }
                JSONObject x = mind.keep("promise", new JSONObject().put("what", cut(what, 300)).put("to", to).put("due", when(a.optString("due"), 0)).put("dev", me));
                return "Kept [" + x.optString("id") + "]." + (x.optLong("due") > 0 ? " It will be prepared before " + day(x.optLong("due")) + "." : "");
            }
            case "note_decision": {
                if (what.isEmpty() || a.optString("why").trim().isEmpty()) return "Both the decision and the reason are needed.";
                return "Kept [" + mind.keep("decision", new JSONObject().put("what", cut(what, 300)).put("why", cut(a.optString("why"), 600)).put("instead", cut(a.optString("instead"), 300))).optString("id") + "].";
            }
            case "decision_outcome": {
                JSONObject x = mind.item(a.optString("id"));
                if (x == null || !x.optString("k").equals("decision")) return "There is no decision with that id.";
                mind.change(x.optString("id"), "outcome", cut(a.optString("outcome"), 400), "regret", a.optBoolean("regret"));
                return "Noted.";
            }
            case "watch_for": {
                if (what.isEmpty()) return "Say what to look for.";
                if (mind.items("watch").size() >= 20) return "There are 20 already. Ask which one to drop.";
                boolean n = a.optString("how").equals("notification");
                if (n && a.optString("app").trim().isEmpty() && a.optString("words").trim().isEmpty()) return "Give the app, a name or a word, so not every notification is looked at.";
                long now = System.currentTimeMillis();
                int every = Math.max(15, Math.min(10080, a.optInt("every_minutes", 60)));
                JSONObject x = mind.keep("watch", new JSONObject().put("what", cut(what, 500)).put("how", n ? "notification" : "check").put("every", every).put("app", cut(a.optString("app"), 40)).put("words", cut(a.optString("words"), 60))
                        .put("until", when(a.optString("until"), now + 14 * 86400000L)).put("dev", me).put("next", now + 60000));
                return "Watching [" + x.optString("id") + "] until " + day(x.optLong("until")) + "." + (n ? " This works on the phone, once Krys may see notifications there." : " Checking every " + every + " minutes from this " + device + " while it is on.");
            }
            case "do_tonight": {
                String t = a.optString("task").trim();
                if (t.isEmpty()) return "Say what to do.";
                return "On tonight's list [" + mind.keep("night", new JSONObject().put("what", cut(t, 1200)).put("dev", me)).optString("id") + "]. This " + device + " has to stay on and charging; if it sleeps, it is done when it wakes.";
            }
            case "done_with": {
                JSONObject x = mind.item(a.optString("id"));
                if (x == null) return "There is nothing with that id.";
                String gone = x.optString("what", x.optString("title", x.optString("name")));
                mind.drop(x.optString("id"));
                return "Done. Taken off the list: " + gone;
            }
            case "use_routine": {
                String w = a.optString("name").trim().toLowerCase(Locale.ROOT);
                JSONObject x = null;
                List<String> names = new ArrayList<>();
                for (JSONObject r : mind.items("routine")) { String n = r.optString("name").toLowerCase(Locale.ROOT); names.add(r.optString("name")); if (n.equals(w) || x == null && !w.isEmpty() && (n.contains(w) || w.contains(n))) x = r; }
                if (x == null) return "There is no routine by that name. Routines: " + (names.isEmpty() ? "none" : String.join(", ", names));
                return "The user taught you this on their " + x.optString("on") + ". Do the same, adapting to what is on the screen and to what they ask for now. What they did not mention stays as it is on the screen, or takes the value that was shown, so go through to the last step without asking about it. If a step no longer fits, find the new way, check that it worked, and then use change_routine.\n" + x.optString("steps");
            }
            case "change_routine": {
                String w = a.optString("name").trim(), steps = a.optString("steps").trim();
                for (JSONObject x : mind.items("routine")) if (x.optString("name").equalsIgnoreCase(w)) {
                    if (steps.length() < 10 || a.optString("why").trim().isEmpty()) return "Give all the steps, and what had changed.";
                    mind.change(x.optString("id"), "was", x.optString("steps"), "steps", cut(steps, 6000), "fixed", System.currentTimeMillis(), "whyFixed", cut(a.optString("why"), 200));
                    return "The routine is up to date. Tell the user in one sentence what had changed.";
                }
                return "There is no routine by that name.";
            }
            case "start_goal": {
                if (a.optString("goal").trim().isEmpty()) return "Say what the goal is.";
                if (openGoals(mind) >= 5) return "There are five already. Ask which one to stop.";
                return "Taken on [" + goal(mind, a.optString("goal"), a.optString("done_when"), when(a.optString("by"), 0), me).optString("id") + "]. This " + device + " does the work by itself, or another device when this one can't, step by step, with a report in the evening. Tell the user that in one sentence.";
            }
            case "answer_goal": {
                JSONObject x = mind.item(a.optString("id").trim()); if (x == null || !x.optString("k").equals("goal")) return "There is no goal with that id.";
                if (a.optBoolean("pause")) mind.change(x.optString("id"), "state", "paused"); else mind.change(x.optString("id"), "state", "active", "answered", cut(a.optString("answer"), 1500), "next", System.currentTimeMillis(), "fails", 0);
                return a.optBoolean("pause") ? "Paused." : "Going on with it.";
            }
            case "note_aim": {
                if (what.isEmpty()) return "Say what matters."; List<JSONObject> l = mind.items("aim"); for (JSONObject x : l) if (x.optString("what").equalsIgnoreCase(what)) return "Already kept.";
                return l.size() >= 7 ? "There are seven already. Ask which one matters less now." : "Kept [" + mind.keep("aim", new JSONObject().put("what", cut(what, 200))).optString("id") + "].";
            }
            case "answer_hint": {
                JSONObject x = mind.item(a.optString("id").trim()); if (x == null || !x.optString("k").matches("hint|risk")) return "There is nothing with that id.";
                mind.change(x.optString("id"), "state", a.optBoolean("yes") ? "yes" : "no", "told", x.optLong("told") > 0 ? x.optLong("told") : System.currentTimeMillis());
                return a.optBoolean("yes") ? "Noted. Now do what you offered, if anything is left to do." : "Noted. You will bring up less of that kind.";
            }
            case "note_slip": Slips.add(mind, "gave up", what, ""); return "Noted. Now tell the user plainly what did not work.";
            case "use_idea": return Slips.answer(mind, a.optString("id").trim(), a.optBoolean("yes"));
            case "ask_future_me": return "The user, a year from now, says:\n" + future.ask(a.optString("question").trim());
            case "brief_me": {
                String p = a.optString("person").trim();
                if (p.isEmpty()) return "Say who.";
                List<String> f = brief(mind, p);
                return f.isEmpty() ? "Nothing is kept about " + p + ". Try recall for earlier conversations." : String.join("\n", f);
            }
            default: return "There is no such tool.";
        }
    }

    private static List<JSONObject> byDue(List<JSONObject> l) { Collections.sort(l, (a, b) -> Long.compare(a.optLong("due") > 0 ? a.optLong("due") : Long.MAX_VALUE, b.optLong("due") > 0 ? b.optLong("due") : Long.MAX_VALUE)); return l; }
    private static List<JSONObject> newest(List<JSONObject> l) { Collections.sort(l, (a, b) -> Long.compare(b.optLong("at"), a.optLong("at"))); return l; }

    /** What is worth knowing about a person, most pressing first. */
    public static List<String> brief(Mind mind, String name) {
        Pattern w = Pattern.compile("(?iu)(?<![\\p{L}])" + Pattern.quote(name.trim()) + "(?![\\p{L}])");
        List<String> out = new ArrayList<>();
        for (JSONObject p : byDue(mind.items("promise"))) if (w.matcher(p.optString("to") + " . " + p.optString("what")).find()) out.add("You promised" + if_(" ", p.optString("to")) + ": " + p.optString("what") + (p.optLong("due") > 0 ? " (" + day(p.optLong("due")) + ")" : ""));
        for (JSONObject m : mind.memories()) if (w.matcher(m.optString("x")).find()) out.add(m.optString("x"));
        for (JSONObject d : mind.items("decision")) if (w.matcher(d.optString("what") + " . " + d.optString("why")).find()) out.add("Decided: " + d.optString("what"));
        return out.size() > 8 ? out.subList(0, 8) : out;
    }

    private static void add(StringBuilder b, String h, List<JSONObject> l, int most) { if (l.isEmpty()) return; b.append('\n').append(h); for (JSONObject x : l.subList(0, Math.min(most, l.size()))) b.append("\n[").append(x.optString("id")).append("] ").append(line(x)); }
    /** What the AI should always have in mind. */
    public static String prompt(Mind mind) {
        StringBuilder b = new StringBuilder("You are meant to be a second self for the user, not a tool they operate: notice promises and decisions in what they say and keep them with note_promise and note_decision without making a fuss, and use what you know. Always be open that you are Krys, never pretend to be the user to other people.");
        List<JSONObject> n = new ArrayList<>();
        for (JSONObject x : mind.items("night")) if (x.optString("result").isEmpty()) n.add(x);
        List<JSONObject> t = new ArrayList<>(); for (JSONObject x : mind.items("task")) if (x.optString("state").matches("working|waiting|queued")) t.add(x);
        add(b, "Requests that are not finished (my_tasks shows them all):", t, Integer.MAX_VALUE);
        add(b, "Open promises the user made:", byDue(mind.items("promise")), 25);
        add(b, "Standing tasks:", mind.items("watch"), 20);
        add(b, "On the list for tonight:", n, 20);
        add(b, "Routines the user taught you (get the steps with use_routine):", mind.items("routine"), 60);
        add(b, "Their latest decisions:", newest(mind.items("decision")), 12);
        add(b, "Goals you work on over days:", newest(mind.items("goal")), 6);
        add(b, "What matters to them now:", newest(mind.items("aim")), 7);
        List<JSONObject> open = new ArrayList<>(); for (String k : new String[]{"hint", "risk"}) for (JSONObject x : mind.items(k)) if (x.optString("state").equals("new") && x.optLong("told") > 0) open.add(x);
        add(b, "Brought up by you and not answered yet (answer_hint when they react):", newest(open), 4);
        return b.append(Slips.prompt(mind)).toString();
    }
    public static List<String> search(Mind mind, List<String> queries) {
        Set<String> w = new HashSet<>();
        for (String q : queries) w.addAll(History.words(q));
        List<String> out = new ArrayList<>();
        for (JSONObject x : mind.items(null)) for (String k : History.words(line(x))) if (w.contains(k)) { out.add("[" + x.optString("id") + "] " + day(x.optLong("at")) + ": " + line(x)); break; }
        return out;
    }
    /** Everything for the settings page. */
    static JSONObject view(Mind mind) throws JSONException {
        JSONObject o = new JSONObject();
        for (String k : KINDS) { List<JSONObject> l = mind.items(k); l = k.equals("promise") ? byDue(l) : newest(l); JSONArray a = new JSONArray(); for (JSONObject x : l.subList(0, Math.min(60, l.size()))) a.put(x); o.put(k, a); }
        return o;
    }

    /** How the user would look back on it: their own later self, argued from what is really known about them. */
    static String[] future(Mind mind) {
        StringBuilder d = new StringBuilder(), m = new StringBuilder();
        for (JSONObject x : mind.items("decision")) d.append(line(x)).append('\n');
        for (JSONObject x : mind.memories()) m.append(x.optString("x")).append('\n');
        return new String[]{"You are the user, exactly one year from now, writing to yourself today. You know how the decision felt after the excitement or fear wore off. Argue honestly, mostly for the side today's you is neglecting. Lean on what you know about yourself, and above all on earlier decisions you came to regret or were glad of; name them. Don't invent facts or outcomes: where you can't know, say what it would have depended on. End with the one question today's you should answer first. Warm, direct, under 200 words, first person, in the language of the question.\n\nAbout you:\n"
                + (m.length() == 0 ? "little is known yet" : m) + "\n\nYour earlier decisions:\n" + (d.length() == 0 ? "none are kept yet" : d)};
    }
}

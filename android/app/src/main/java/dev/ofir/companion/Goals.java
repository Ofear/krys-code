package dev.ofir.companion;

import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** Works on goals that take days, a step at a time, on the phone itself. The same rules as the goals in ahead.js: it only looks things up and writes; sending, buying and changing stay with the user. */
public final class Goals {
    private static final long HOUR = 3600000L, GAP = 2 * HOUR, LATE = 15 * 60000L;
    private static final int STEPS_A_DAY = 6;
    private final Mind mind; private final Set<String> me; private final Keeper.Host h;
    /** @param me the names this phone goes by as the owner of a goal */
    public Goals(Mind mind, Collection<String> me, Keeper.Host h) { this.mind = mind; this.me = new HashSet<>(me); this.h = h; }

    private static String cut(String s, int n) { s = s == null ? "" : s.replaceAll("[ \\t]+", " ").trim(); return s.length() > n ? s.substring(0, n) : s; }
    private static String one(String s, int n) { return cut(cut(s, n * 2).replaceAll("\\s+", " "), n); }
    static JSONObject json(String t) {
        int a = t.indexOf('{'), b = t.lastIndexOf('}');
        try { return a < 0 || b < a ? null : new JSONObject(t.substring(a, b + 1)); } catch (JSONException e) { return null; }
    }
    private static JSONArray list(JSONObject o, String k) { JSONArray a = o.optJSONArray(k); return a == null ? new JSONArray() : a; }
    private static JSONArray last(JSONArray a, int n) { JSONArray o = new JSONArray(); for (int i = Math.max(0, a.length() - n); i < a.length(); i++) o.put(a.opt(i)); return o; }
    private static boolean sameDay(long a, long b) { Calendar x = Calendar.getInstance(), y = Calendar.getInstance(); x.setTimeInMillis(a); y.setTimeInMillis(b); return x.get(Calendar.YEAR) == y.get(Calendar.YEAR) && x.get(Calendar.DAY_OF_YEAR) == y.get(Calendar.DAY_OF_YEAR); }
    /** Two wordings of the same thing share most of their words. */
    static boolean alike(String a, String b) { Set<String> x = new HashSet<>(History.words(a)), y = new HashSet<>(History.words(b)); int most = Math.min(x.size(), y.size()); x.retainAll(y); return most > 0 && x.size() >= .6 * most; }
    /** Another device's goal is taken over only when it has been left lying for a while. */
    private boolean mine(JSONObject g, long due) { return me.contains(g.optString("dev")) || h.now() - due > LATE + Integer.parseInt(g.optString("id", "0"), 16) % 5 * 60000L; }

    /** One round. work: whether the phone can afford the steps now, such as with enough battery. */
    public void tick(boolean work) { if (!h.ready()) return; if (work) for (JSONObject g : mind.items("goal")) try { step(g); } catch (JSONException e) { throw new IllegalStateException(e); } report(); }

    private void step(JSONObject g) throws JSONException {
        String id = g.optString("id"); long next = g.optLong("next") > 0 ? g.optLong("next") : g.optLong("at");
        if (!g.optString("state").equals("active") || h.now() < next || !mine(g, next)) return;
        int today = sameDay(g.optLong("day"), h.now()) ? g.optInt("today") : 0; if (today >= STEPS_A_DAY) return;
        mind.change(id, "next", h.now() + GAP, "day", h.now(), "today", today + 1, "runs", g.optInt("runs") + 1); h.changed();
        JSONObject r = null; String why = "";
        try { r = json(h.quiet(work(g))); } catch (Exception e) { why = String.valueOf(e.getMessage()); }
        JSONObject x = mind.item(id); if (x == null || !x.optString("state").equals("active")) return; // stopped meanwhile
        if (r == null || r.optString("did").trim().isEmpty()) {
            int fails = x.optInt("fails") + 1; mind.change(id, "fails", fails);
            if (fails > 2) mind.change(id, "state", "waiting", "ask", "I tried three times and got nowhere" + (why.isEmpty() ? "" : ": " + one(why, 160)) + ". Should I go on, or do it differently?", "asked", 0);
            h.changed(); return;
        }
        JSONArray plan = new JSONArray(), yours = new JSONArray(), said = list(r, "plan"), left = list(r, "yours"), log = list(x, "log");
        for (int i = 0; i < Math.min(14, said.length()); i++) { JSONObject p = said.optJSONObject(i); if (p != null && !one(p.optString("what"), 160).isEmpty()) plan.put(new JSONObject().put("what", one(p.optString("what"), 160)).put("state", p.optString("state").matches("done|doing|user") ? p.optString("state") : "todo")); }
        for (int i = 0; i < list(x, "yours").length(); i++) yours.put(list(x, "yours").opt(i));
        for (int i = 0; i < left.length(); i++) {
            JSONObject y = left.optJSONObject(i); String w = y == null ? "" : one(y.optString("what"), 200); boolean known = w.isEmpty();
            for (int k = 0; k < yours.length() && !known; k++) known = alike(yours.optJSONObject(k).optString("what"), w);
            if (!known) yours.put(new JSONObject().put("what", w).put("draft", cut(y.optString("draft"), 4000)));
        }
        log.put(new JSONObject().put("t", h.now()).put("did", one(r.optString("did"), 300)));
        String notes = cut(r.optString("notes").isEmpty() ? x.optString("notes") : r.optString("notes"), 9000), result = cut(r.optString("result"), 12000);
        mind.change(id, "fails", 0, "log", last(log, 40), "yours", last(yours, 8), "answered", ""); if (plan.length() > 0) mind.change(id, "plan", plan);
        if (r.optBoolean("finished") && result.length() > 10) { // it has to show that it is done, not just say so
            JSONObject c = null;
            try { c = json(h.quiet("Someone says this goal is reached. Check it, strictly.\n\nThe goal: " + x.optString("what") + "\nIt is reached when: " + or(x.optString("done"), "the user would agree that it is") + "\n\nThe result:\n" + cut(result, 9000) + "\n\nCheck the facts that matter by looking them up yourself where you can. Answer with JSON only: {\"reached\":true or false,\"missing\":\"what is missing or wrong, or empty\"}")); } catch (Exception e) { /* not confirmed */ }
            if (c != null && c.optBoolean("reached")) {
                mind.change(id, "notes", notes, "state", "finished", "result", result, "ended", h.now()); h.changed();
                StringBuilder t = new StringBuilder(cut(result, 3000)); if (yours.length() > 0) t.append("\n\nLeft for you:"); for (int i = 0; i < yours.length(); i++) t.append("\n• ").append(yours.optJSONObject(i).optString("what"));
                h.tell("Reached: " + one(x.optString("what"), 90), t.toString(), cut(result, 4000), false); return;
            }
            notes = cut("Not finished yet; the check found: " + one(c == null ? "it could not be confirmed" : or(c.optString("missing"), "it could not be confirmed"), 400) + "\n\n" + notes, 9000);
        }
        String q = one(r.optString("question"), 300); mind.change(id, "notes", notes, "next", h.now() + Math.min(72, Math.max(2, r.optInt("next_hours", 2))) * HOUR);
        if (!q.isEmpty()) mind.change(id, "state", "waiting", "ask", q, "asked", 0);
        h.changed();
    }
    private static String or(String a, String b) { return a.trim().isEmpty() ? b : a; }
    private static String lines(JSONArray a, String none, java.util.function.Function<JSONObject, String> f) { StringBuilder b = new StringBuilder(); for (int i = 0; i < a.length(); i++) b.append(i > 0 ? "\n" : "").append(f.apply(a.optJSONObject(i))); return b.length() == 0 ? none : b.toString(); }
    private String work(JSONObject g) {
        return "You are working on a goal of the user over several days, a step at a time, while they do other things.\n\nThe goal: " + g.optString("what") + "\nIt is reached when: " + or(g.optString("done"), "the user would agree that it is; settle on something you can check") + (g.optLong("by") > 0 ? "\nBy: " + Life.day(g.optLong("by")) : "")
                + "\nToday: " + Life.day(h.now()) + ". This is step " + (g.optInt("runs") + 1) + ".\n\nThe plan so far:\n" + lines(list(g, "plan"), "none yet; make one", p -> "- " + p.optString("state") + ": " + p.optString("what"))
                + "\n\nWhat you did before:\n" + lines(last(list(g, "log"), 12), "nothing yet", l -> "- " + Life.day(l.optLong("t")) + ": " + l.optString("did")) + "\n\nYour notes:\n" + or(g.optString("notes"), "none")
                + (g.optString("answered").isEmpty() ? "" : "\n\nThe user has just answered your question \"" + g.optString("ask") + "\": " + g.optString("answered"))
                + "\n\nTake the next useful step now, properly: look things up, compare, write. You can only look and write; whatever has to be sent, bought, booked or changed belongs to the user, so prepare it completely and put it under \"yours\". Ask only if you can't go on without the answer. Never claim something you did not do or find; keep web addresses in your notes. Answer with JSON only: {\"did\":\"what you did in this step and what came of it, one or two sentences\",\"plan\":[{\"what\":\"\",\"state\":\"done, doing, todo or user\"}],\"notes\":\"everything you need to go on without remembering this, complete, with sources\",\"yours\":[{\"what\":\"something only the user can do\",\"draft\":\"the finished text for it, if any\"}],\"question\":\"one question, or empty\",\"finished\":false,\"result\":\"if finished: the whole result, ready to use\",\"next_hours\":2 to 72}";
    }
    /** One message a day for each goal at most, in the evening; a question comes at once. */
    private void report() {
        Calendar c = Calendar.getInstance(); c.setTimeInMillis(h.now()); int hour = c.get(Calendar.HOUR_OF_DAY); if (hour < 7) return;
        for (JSONObject g : mind.items("goal")) {
            String id = g.optString("id"), what = one(g.optString("what"), 80); if (!me.contains(g.optString("dev"))) continue; // the device it belongs to reports
            if (g.optString("state").equals("waiting") && g.optLong("asked") == 0) { mind.change(id, "asked", h.now()); h.changed(); h.tell("About your goal: " + what, g.optString("ask"), "", false); return; }
            JSONArray log = list(g, "log"), fresh = new JSONArray(), plan = list(g, "plan"), yours = list(g, "yours"); for (int i = 0; i < log.length(); i++) if (log.optJSONObject(i).optLong("t") > g.optLong("told")) fresh.put(log.opt(i));
            if (!g.optString("state").equals("active") || hour < 17 || fresh.length() == 0 || sameDay(g.optLong("told"), h.now())) continue;
            mind.change(id, "told", h.now()); h.changed(); int done = 0; for (int i = 0; i < plan.length(); i++) if (plan.optJSONObject(i).optString("state").equals("done")) done++;
            h.tell("Today on: " + what, lines(last(fresh, 4), "", l -> "• " + l.optString("did")) + (plan.length() > 0 ? "\n\n" + done + " of " + plan.length() + " steps done." : "") + (yours.length() > 0 ? "\nWaiting for you: " + lines(yours, "", y -> y.optString("what")).replace("\n", "; ") : ""), "", false); return;
        }
    }
}

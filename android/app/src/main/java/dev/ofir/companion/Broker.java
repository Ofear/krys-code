package dev.ofir.companion;

import java.util.*;
import org.json.*;

/** One way to describe anything Krys does, and one place each such action passes: what kind it is, how much it can change, whether something leaves this phone, and on whose word it is done.
 *  It keeps a record of every one, and counts them, so a request that runs in circles is seen. The rules that decide are still where they were; this is where they meet. The same as broker.js. */
public final class Broker {
    public interface Rules { boolean strict(); void noted(String rule, String what); }
    private static final Map<String, String> KIND = new HashMap<>();
    private static final Map<String, Integer> LEVEL = new HashMap<>();
    private static void kind(String kind, int level, String names) { LEVEL.put(kind, level); for (String n : names.split(" ")) KIND.put(n, kind); }
    static {
        kind("look", 0, "recall my_usage search_screen_memory show_screen_memory see_screen read_screen find_tools read_attachment read_clipboard what_i_did my_tasks phone_status held_notifications scroll find_time");
        kind("hands", 2, "click drag type_text press_keys tap tap_at press");
        kind("command", 2, "run_command"); kind("service", 2, "use_tool"); kind("device", 3, "use_device"); kind("agent", 3, "ask_agent");
        kind("memory", 1, "remember forget forget_screens teach_me queue_task note_promise note_decision note_aim note_slip watch_for do_tonight done_with change_routine start_goal answer_goal use_idea");
        kind("setting", 1, "volume brightness media flashlight hide_crystal set_timer set_alarm hold_notifications calendar_event");
        kind("open", 1, "open_app open_link show_user copy_text read_aloud");
        kind("permission", 4, "always_allow undo");
    }
    /** origin: user, device, agent, queue (the AI put it there) or self. seen: something from outside was read in this request. reads: a connected tool that only reads. sends: a command that can send data out. */
    public static JSONObject describe(String name, String origin, boolean seen, String task, boolean reads, boolean sends) {
        String kind = KIND.containsKey(name) ? KIND.get(name) : "service";
        boolean out = kind.equals("device") || kind.equals("agent") || kind.equals("service") && !reads || name.equals("open_link") || kind.equals("command") && sends;
        int level = out ? Math.max(3, LEVEL.get(kind)) : kind.equals("service") && reads ? 0 : LEVEL.get(kind);
        try { return new JSONObject().put("tool", name).put("kind", kind).put("level", level).put("out", out).put("origin", origin).put("seen", seen).put("task", task); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    /** How it ended, from what the AI was told. */
    public static String ended(String text) {
        return text.startsWith("The user said no") ? "no" : text.matches("(?s)^(?:NOT |That didn't work|It FAILED|That is Krys|Passwords are|Nobody is there|That is switched off|Only looking|Android refused|The Krys app).*") ? "stopped" : "done";
    }

    private final Permits.Store store; private final Rules rules; private final int most, same; private final Map<String, Integer> n = new HashMap<>(); private JSONArray l;
    public Broker(Permits.Store store, Rules rules, int most, int same) {
        this.store = store; this.rules = rules; this.most = most; this.same = same;
        try { String x = store == null ? null : store.get(); l = x == null || x.isEmpty() ? new JSONArray() : new JSONArray(x); } catch (JSONException e) { l = new JSONArray(); }
    }
    private int up(String k) { Integer v = n.get(k); int x = v == null ? 1 : v + 1; n.put(k, x); return x; }
    /** Before an action: null to go on, or what to tell the AI when this request has run in circles. */
    public synchronized String over(JSONObject action, JSONObject a) {
        String task = action.optString("task"), tool = action.optString("tool"); if (task.isEmpty()) return null;
        String args = a == null ? "{}" : a.toString(); if (n.size() > 4000) n.clear();
        int total = up(task + ":"), again = up(task + ":" + tool + args.substring(0, Math.min(400, args.length())));
        if (total <= most && again <= same) return null;
        if (total == most + 1 || again == same + 1) rules.noted("limit", tool);
        return rules.strict() ? "NOT done: this request has already taken " + (total > most ? (total - 1) + " steps" : "the same step " + (again - 1) + " times") + ". Stop, and tell the user where it stands." : null;
    }
    /** After it: one line in the record. */
    public synchronized void see(JSONObject action, String text, String how) {
        try {
            JSONObject o = new JSONObject(action.toString()).put("t", System.currentTimeMillis()).put("how", how == null ? "" : how).put("end", ended(text == null ? "" : text)); l.put(o);
            if (l.length() > 600) { JSONArray k = new JSONArray(); for (int i = l.length() - 500; i < l.length(); i++) k.put(l.get(i)); l = k; }
            if (store != null) store.set(l.toString());
        } catch (JSONException e) { /* the next one */ }
    }
    public synchronized JSONObject last() { return l.length() == 0 ? null : l.optJSONObject(l.length() - 1); }
}

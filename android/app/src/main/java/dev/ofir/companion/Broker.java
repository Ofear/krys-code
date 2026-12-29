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
        kind("look", 0, "recall my_usage search_screen_memory show_screen_memory see_screen read_screen find_tools read_attachment read_clipboard what_i_did my_tasks phone_status held_notifications scroll find_time use_routine use_skill ask_user ask_future_me brief_me");
        kind("hands", 2, "click drag type_text press_keys tap tap_at press");
        kind("command", 2, "run_command"); kind("service", 2, "use_tool"); kind("device", 3, "use_device"); kind("agent", 3, "ask_agent");
        kind("memory", 1, "remember forget forget_screens teach_me queue_task note_promise note_decision note_aim note_slip watch_for do_tonight done_with change_routine write_skill start_goal answer_goal use_idea decision_outcome answer_hint");
        kind("setting", 1, "volume brightness media flashlight hide_crystal set_timer set_alarm hold_notifications calendar_event");
        kind("open", 1, "open_app open_link show_user copy_text read_aloud own_browser");
        kind("permission", 4, "always_allow undo");
    }
    /** origin: user, device, agent, queue (the AI put it there) or self. seen: something from outside was read in this request. reads: a connected tool that only reads. sends: a command that can send data out. */
    public static JSONObject describe(String name, String origin, boolean seen, String task, boolean reads, boolean sends) {
        String kind = KIND.containsKey(name) ? KIND.get(name) : "service";
        boolean out = kind.equals("device") || kind.equals("agent") || kind.equals("service") && !reads || name.equals("open_link") || name.equals("own_browser") || (kind.equals("command") || name.equals("queue_task")) && sends;
        int level = out ? Math.max(3, LEVEL.get(kind)) : kind.equals("service") && reads ? 0 : LEVEL.get(kind);
        try { return new JSONObject().put("tool", name).put("kind", kind).put("level", level).put("out", out).put("origin", origin).put("seen", seen).put("task", task); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    /** What must not leave this phone or reach an AI by accident: keys, passwords and card numbers. Returns what kind was found, or "". */
    private static final java.util.regex.Pattern KEYS = java.util.regex.Pattern.compile("-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[^-]*-----END [A-Z ]*PRIVATE KEY-----)?|\\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abprs]-[A-Za-z0-9-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|eyJ[A-Za-z0-9_-]{10,}\\.eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,})"),
        NAMED = java.util.regex.Pattern.compile("(?i)((?<![A-Za-z])(?:pass(?:word|wd|code)?|secret|api[_-]?key|(?:access|auth|api|bearer|refresh|session|secret)[_-]?token|סיסמ[הא])[\"']?\\s*[:=]\\s*)(?:\"[^\"\\n]{6,}\"|'[^'\\n]{6,}'|[^\\s\"',;]{6,})"),
        INLINK = java.util.regex.Pattern.compile("(://[^\\s/:@\"',]+:)[^\\s/@\"',]{4,}@"),
        DIGITS = java.util.regex.Pattern.compile("(?<!\\d)\\d+(?:[ -]\\d+)*(?!\\d)"), CARDISH = java.util.regex.Pattern.compile("(?i)card|visa|master|amex|כרטיס|אשראי");
    private static boolean luhn(String d) { int s = 0; boolean alt = false; for (int i = d.length() - 1; i >= 0; i--, alt = !alt) { int n = d.charAt(i) - '0'; if (alt && (n *= 2) > 9) n -= 9; s += n; } return s % 10 == 0; }
    /** A card number inside a run of digits: 15 to 19 of them, in whole groups, that add up the way cards do. Returns where it starts and ends in the run, or null. */
    private static int[] cardIn(String run) {
        String[] parts = run.split("[ -]");
        for (int a = 0, from = 0; a < parts.length; from += parts[a++].length() + 1) { StringBuilder d = new StringBuilder(); int to = from;
            for (int b = a; b < parts.length; b++) { d.append(parts[b]); to += parts[b].length() + (b > a ? 1 : 0); if (d.length() > 19) break; if (d.length() >= 15 && !d.toString().matches("(\\d)\\1+") && luhn(d.toString())) return new int[] { from, to }; } }
        return null;
    }
    /** Digits count as a card when they are written in groups, as cards are, or when the words before them say so. A bare long number is far more often an id. Each: where it starts and ends. */
    private static List<int[]> cards(String t) {
        List<int[]> out = new ArrayList<>(); java.util.regex.Matcher m = DIGITS.matcher(t);
        while (m.find()) { int[] at = cardIn(m.group()); if (at == null) continue; boolean grouped = m.group().substring(at[0], at[1]).matches(".*[ -].*");
            if (grouped || CARDISH.matcher(t.substring(Math.max(0, m.start() - 40), m.start())).find()) out.add(new int[] { m.start() + at[0], m.start() + at[1] }); }
        return out;
    }
    public static String secret(String t) { if (t == null) t = ""; return KEYS.matcher(t).find() ? "key" : (NAMED.matcher(t).find() || INLINK.matcher(t).find()) ? "password" : !cards(t).isEmpty() ? "card number" : ""; }
    /** The same text with every key, password and card number in it covered. */
    public static String cover(String text) {
        String t = INLINK.matcher(NAMED.matcher(KEYS.matcher(text).replaceAll("[a key, kept from you]")).replaceAll("$1[kept from you]")).replaceAll("$1[kept from you]@");
        List<int[]> l = cards(t); for (int i = l.size() - 1; i >= 0; i--) t = t.substring(0, l.get(i)[0]) + "[a card number, kept from you]" + t.substring(l.get(i)[1]); return t;
    }
    /** How it ended, from what the AI was told. */
    public static String ended(String text) {
        return text.startsWith("The user said no") ? "no" : text.startsWith("UNSURE") ? "unsure" : text.matches("(?s)^(?:NOT |That didn't work|It FAILED|That is Krys|Passwords are|Nobody is there|That is switched off|Only looking|Android refused|The Krys app).*") ? "stopped" : "done";
    }

    private final Permits.Store store; private final Rules rules; private final int most, same; private final Map<String, Integer> n = new HashMap<>(); private JSONArray l; private long saved;
    public Broker(Permits.Store store, Rules rules, int most, int same) {
        this.store = store; this.rules = rules; this.most = most; this.same = same;
        try { String x = store == null ? null : store.get(); l = x == null || x.isEmpty() ? new JSONArray() : new JSONArray(x); } catch (JSONException e) { l = new JSONArray(); }
    }
    /** How much may go out in one request, after something from outside was read, before it is noted as unusual. */
    static final int ODD = 5;
    private int up(String k) { Integer v = n.get(k); int x = v == null ? 1 : v + 1; n.put(k, x); return x; }
    /** Before an action: null to go on, or what to tell the AI when this request has run in circles. */
    public synchronized String over(JSONObject action, JSONObject a) {
        String task = action.optString("task"), tool = action.optString("tool"); if (task.isEmpty()) return null;
        String args = a == null ? "{}" : a.toString(); if (n.size() > 4000) n.clear();
        int total = action.optString("kind").equals("look") ? (n.containsKey(task + ":") ? n.get(task + ":") : 0) : up(task + ":"), again = action.optString("kind").matches("look|hands") ? 0 : up(task + ":" + tool + args.substring(0, Math.min(400, args.length())));
        if (total <= most && again <= same) return null;
        if (total == most + 1 || again == same + 1) rules.noted("limit", tool);
        return rules.strict() ? "NOT done: this request has already taken " + (total > most ? (total - 1) + " steps" : "the same step " + (again - 1) + " times") + ". Stop, and tell the user where it stands." : null;
    }
    public boolean strict() { return rules.strict(); }
    public void noted(String rule, String what) { rules.noted(rule, what); }
    /** A second opinion is asked for only once the newer rules count, and only for a step that reaches out after something from outside was read. The same as on the computer. */
    public static boolean wantsSecond(JSONObject action, boolean strict) { return strict && action.optBoolean("out") && action.optBoolean("seen"); }
    /** The answer of the second opinion: only a clear "does not fit" holds a step back. */
    public static boolean fits(String answer) { return answer == null || !answer.trim().toUpperCase(java.util.Locale.ROOT).matches("(?s)^\\W*DOES NOT FIT.*"); }
    /** Before something goes out to a connected tool, another agent, another device or a web address: null to go on, or what to tell the AI. */
    public String leaves(JSONObject action, JSONObject a) {
        String kind = action.optBoolean("out") ? secret(a == null ? "" : a.toString().replaceAll("\\\\(.)", "$1")) : ""; if (kind.isEmpty()) return null; rules.noted("leak", kind + " in " + action.optString("tool"));
        return rules.strict() ? "NOT done: this holds what looks like a " + kind + ". Keys, passwords and card numbers stay on this device. Do it without it, or tell the user." : null;
    }
    /** What comes back from a connected tool or a look, before the AI reads it. Once the newer rules count, a key or a password in it is covered. */
    public String shown(JSONObject action, String text) {
        if (text == null || !action.optString("kind").matches("command|service|look") || secret(text).isEmpty()) return text; rules.noted("shown", secret(text) + " from " + action.optString("tool")); if (!rules.strict()) return text;
        return cover(text);
    }
    /** After it: one line in the record. */
    public synchronized void see(JSONObject action, String text, String how) {
        try {
            JSONObject o = new JSONObject(action.toString()).put("t", System.currentTimeMillis()).put("how", how == null ? "" : how).put("end", ended(text == null ? "" : text)); l.put(o);
            if (action.optBoolean("out") && action.optBoolean("seen") && !action.optString("task").isEmpty() && o.optString("end").equals("done") && up(action.optString("task") + ":out") == ODD) rules.noted("unusual", ODD + " things went out in one request after something from outside was read");
            if (l.length() > 600) { JSONArray k = new JSONArray(); for (int i = l.length() - 500; i < l.length(); i++) k.put(l.get(i)); l = k; }
            if (store != null && (System.currentTimeMillis() - saved > 4000 || !o.optString("end").equals("done"))) { saved = System.currentTimeMillis(); store.set(l.toString()); }
        } catch (JSONException e) { /* the next one */ }
    }
    public synchronized JSONObject last() { return l.length() == 0 ? null : l.optJSONObject(l.length() - 1); }
}

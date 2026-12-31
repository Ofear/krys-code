package dev.ofir.companion;

import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** What Krys does for one request, step by step, so the user can see how far it is. The same as progress.js. */
public final class Progress {
    public static final class Step { public final String x; final long t; long ms; public String s = "now"; Step(String x, long t) { this.x = x; this.t = t; } }
    private static final Pattern BAD = Pattern.compile("^(?:NOT (?:done|kept|shown)|That didn't work|It FAILED|The user said no|YOU CANNOT|Android refused|The phone is locked)");
    private final List<Step> steps = new ArrayList<>();
    private final Runnable changed;
    private final long started;
    private long ended; private String how = "";
    public Progress(Runnable changed, long now) { this.changed = changed; started = now; }

    private static String words(String v, int n) { v = v == null ? "" : v.replaceAll("\\s+", " ").trim(); return v.length() > n ? v.substring(0, n) : v; }
    /** A step in words that are right before, while and after it is done. service: the name of the connected service it belongs to, or "". */
    public static String label(String name, JSONObject a, String service) {
        String on = a.optString("app").isEmpty() ? "" : " in " + words(a.optString("app"), 40);
        switch (name) {
            case "see_screen": case "read_screen": return "Look at the screen";
            case "click": case "tap": return a.optString("what").isEmpty() ? "Tap something on the screen" : "Click “" + words(a.optString("what"), 80) + "”" + on;
            case "type_text": return "Type “" + words(a.optString("text"), 80) + "”" + on;
            case "scroll": return "Scroll " + (a.optString("direction").isEmpty() ? "the page" : words(a.optString("direction"), 10));
            case "open_app": return "Open " + words(a.optString("name"), 120);
            case "open_link": return "Open " + words(a.optString("url"), 120);
            case "recall": return "Search what we said before";
            case "search_screen_memory": return "Search what was on your screens";
            case "read_attachment": return "Read " + (a.optString("file").isEmpty() ? "the file" : words(a.optString("file"), 60));
            case "read_clipboard": return "Read what you copied";
            case "ask_user": return "Ask you: " + words(a.optString("question"), 120);
            case "use_device": return "Ask your " + words(a.optString("device"), 40) + ": " + words(a.optString("task"), 120);
            case "use_skill": return "Use my skill " + words(a.optString("name"), 60);
            case "write_skill": return "Write a skill for myself: " + words(a.optString("name"), 60);
            case "queue_task": return "Put in the queue: " + words(a.optString("task"), 120);
            case "show_user": return "Show you " + words(a.optString("title").isEmpty() ? a.optString("source") : a.optString("title"), 120);
            case "remember": return "Remember: " + words(a.optString("fact"), 120);
            case "find_tools": return "Look for a tool: " + words(a.optString("query"), 120);
            default: String plain = words(name.equals("use_tool") ? a.optString("name") : name, 120).replace('_', ' ');
                return !service.isEmpty() ? "Use " + service + ": " + plain : plain.isEmpty() ? "Work" : Character.toUpperCase(plain.charAt(0)) + plain.substring(1);
        }
    }

    public Step begin(String x, long now) { Step s = new Step(x, now); synchronized (this) { steps.add(s); } changed.run(); return s; }
    /** out: what came of it, or null when it was cut off. */
    public void over(Step s, String out, long now) { synchronized (this) { if (!s.s.equals("now")) return; s.ms = now - s.t; s.s = out == null ? "stopped" : BAD.matcher(out).find() ? "failed" : "done"; } changed.run(); }
    /** how: done, failed, stopped or waiting, as in the list of tasks. */
    public void end(String how, long now) {
        synchronized (this) { if (ended != 0) return; ended = now; this.how = how; for (Step s : steps) if (s.s.equals("now")) { s.ms = now - s.t; s.s = "stopped"; } }
        changed.run();
    }
    /** Kept with the task. */
    public synchronized JSONArray log() { JSONArray o = new JSONArray(); for (Step s : steps) o.put(Tasks.o("x", s.x, "ms", s.ms, "s", s.s)); return o; }

    static String time(long ms) { long s = ms / 1000; return s < 60 ? s + " s" : String.format(Locale.ROOT, "%d:%02d min", s / 60, s % 60); }
    private Step at() { for (int i = steps.size() - 1; i >= 0; i--) if (steps.get(i).s.equals("now")) return steps.get(i); return null; }
    /** One line: the step it is at and the time; "" when there is nothing to tell. */
    public synchronized String line(long now) {
        int n = steps.size(); String all = n + " step" + (n == 1 ? "" : "s"), t = "  ·  " + time((ended == 0 ? now : ended) - started); Step at = at();
        if (ended != 0) return n == 0 ? "" : (how.equals("failed") ? "Did not work" : how.equals("stopped") ? "Stopped" : how.equals("waiting") ? "Needs your yes" : "Done") + ", " + all + t;
        return (at != null ? "Step " + (steps.indexOf(at) + 1) + ": " + at.x : n > 0 ? all + " done, thinking" : "Thinking") + t;
    }
    /** All steps, a line each. next: what comes after this in the queue, or "". */
    public synchronized String all(long now, String next) {
        StringBuilder b = new StringBuilder(); Step at = at();
        for (Step s : steps) b.append(s.s.equals("now") ? "●  " : s.s.equals("done") ? "✓  " : s.s.equals("failed") ? "✕  " : "–  ").append(s.x).append("  ·  ").append(time(s.s.equals("now") ? now - s.t : s.ms)).append('\n');
        if (ended == 0 && at == null) b.append("●  Thinking\n");
        if (!next.isEmpty()) b.append("→  Next in the queue: ").append(next).append('\n');
        return b.toString().trim();
    }
    public synchronized boolean ended() { return ended != 0; }
}

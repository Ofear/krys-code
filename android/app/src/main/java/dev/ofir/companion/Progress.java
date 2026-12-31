package dev.ofir.companion;

import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** What Krys does for one request, step by step, so the user can see how far it is. The same as progress.js. */
public final class Progress {
    public static final class Step { public final String x; final long t; long ms; public String s = "now"; Step(String x, long t) { this.x = x; this.t = t; } }
    private static final Pattern BAD = Pattern.compile("^(?:NOT |The user (?:said no|has to)|That (?:didn't|kind|is|can't|isn't|number)|There (?:is|was|are) no|Say |Look before|It (?:FAILED|can't)|YOU CANNOT|Passwords|No app|Not (?:allowed|found)|The (?:field|tap) didn't|The phone is locked|Android refused)");
    private final List<Step> steps = new ArrayList<>();
    private final Runnable changed;
    private final long started;
    private long ended; private String how = "";
    public Progress(Runnable changed, long now) { this.changed = changed; started = now; }

    private static String words(String v) { return v == null ? "" : v.replaceAll("\\s+", " ").trim(); }
    /** A step in words that are right before, while and after it is done. service: the name of the connected service it belongs to, or "". */
    public static String label(String name, JSONObject a, String service) {
        String on = a.optString("app").isEmpty() ? "" : " in " + words(a.optString("app"));
        switch (name) {
            case "see_screen": case "read_screen": return "Look at the screen";
            case "click": case "tap": return a.optString("what").isEmpty() ? "Tap something on the screen" : "Click “" + words(a.optString("what")) + "”" + on;
            case "type_text": return "Type “" + words(a.optString("text")) + "”" + on;
            case "scroll": return "Scroll " + (a.optString("direction").isEmpty() ? "the page" : words(a.optString("direction")));
            case "open_app": return "Open " + words(a.optString("name"));
            case "volume": return a.has("level") ? "Set the volume to " + a.optInt("level") + "%" : "Change the volume";
            case "brightness": return "Set the brightness to " + a.optInt("level") + "%";
            case "media": return "Press " + words(a.optString("action")) + " on what is playing";
            case "set_timer": return "Start a timer" + (a.optString("label").isEmpty() ? "" : ": " + words(a.optString("label")));
            case "copy_text": return "Copy “" + words(a.optString("text")) + "”";
            case "my_tasks": return "Look at the list of tasks";
            case "what_i_did": return "Look at what I did before";
            case "phone_status": return "Check the phone’s state";
            case "press": return "Press " + words(a.optString("button")).replace('_', ' ');
            case "open_link": return "Open " + words(a.optString("url"));
            case "recall": return "Search what we said before";
            case "search_screen_memory": return "Search what was on your screens";
            case "read_attachment": return "Read " + (a.optString("file").isEmpty() ? "the file" : words(a.optString("file")));
            case "read_clipboard": return "Read what you copied";
            case "ask_user": return "Ask you: " + words(a.optString("question"));
            case "use_device": return "Ask your " + words(a.optString("device")) + ": " + words(a.optString("task"));
            case "use_skill": return "Use my skill " + words(a.optString("name"));
            case "write_skill": return "Write a skill for myself: " + words(a.optString("name"));
            case "queue_task": return "Put in the queue: " + words(a.optString("task"));
            case "show_user": return "Show you " + words(a.optString("title").isEmpty() ? a.optString("source") : a.optString("title"));
            case "remember": return "Remember: " + words(a.optString("fact"));
            case "forget": return "Forget something I remember";
            case "find_tools": return "Look for a tool: " + words(a.optString("query"));
            default: String plain = words(name.equals("use_tool") ? a.optString("name") : name).replace('_', ' ');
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

    /** Steps that were kept by an app that was closed in the middle: what was open did not end. */
    static JSONArray closed(JSONArray l) {
        JSONArray o = new JSONArray(); for (int i = 0; l != null && i < l.length(); i++) { JSONObject s = l.optJSONObject(i); o.put(Tasks.o("x", s.optString("x"), "ms", s.optLong("ms"), "s", s.optString("s").equals("now") ? "stopped" : s.optString("s"))); }
        return o;
    }
    static String time(long ms) { long s = ms / 1000; return s < 60 ? s + " s" : String.format(Locale.ROOT, "%d:%02d min", s / 60, s % 60); }
    private Step at() { for (int i = steps.size() - 1; i >= 0; i--) if (steps.get(i).s.equals("now")) return steps.get(i); return null; }
    /** One line: the step it is at and the time; "" when there is nothing to tell. */
    public synchronized String line(long now) {
        int n = steps.size(); String all = n + " step" + (n == 1 ? "" : "s"), t = "  ·  " + time((ended == 0 ? now : ended) - started); Step at = at();
        if (ended != 0) return n == 0 ? "" : (how.equals("failed") ? "Did not work" : how.equals("stopped") ? "Stopped" : how.equals("waiting") ? "Needs your yes" : how.equals("queued") ? "Waits for the screen" : "Done") + ", " + all + t;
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

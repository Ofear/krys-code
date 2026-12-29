package dev.ofir.companion;

import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** Every request that is more than talk, so that none gets lost: the one at work, the ones waiting their turn, the ones that need the user, and how the rest ended.
 *  They live in the shared mind as "task", so every device shows the same list. The same as tasks.js. */
public final class Tasks {
    public interface Host { Mind mind(); String me(); String name(); /** What is at work right now, on this device alone: whatever is still in it at a start was cut off. */ Permits.Store doing(); void changed(); boolean trusts(); long now(); }
    private static final int KEPT = 60;
    private static final long STEP = 5000;
    private static final List<String> ORDER = Arrays.asList("working", "waiting", "queued", "stopped", "failed", "done");
    /** Looking something up is not yet a task. */
    static final Set<String> LOOKS = new HashSet<>(Arrays.asList("recall", "my_usage", "search_screen_memory", "show_screen_memory", "see_screen", "read_screen", "find_tools", "read_attachment", "read_clipboard", "what_i_did", "my_tasks", "brief_me", "phone_status", "use_routine", "use_skill", "write_skill", "ask_future_me", "media", "volume", "brightness", "flashlight", "remember", "forget", "copy_text", "show_user", "queue_task",
            "open_app", "open_link", "set_timer", "set_alarm", "calendar_event", "hide_crystal", "always_allow", "undo", "teach_me", "find_time", "note_promise", "note_decision", "decision_outcome", "watch_for", "do_tonight", "done_with", "change_routine", "note_slip", "use_idea", "start_goal", "answer_goal", "note_aim", "answer_hint", "hold_notifications"));
    private static final Pattern OVER = Pattern.compile("done|failed|stopped");
    private final Host h;
    public Tasks(Host h) { this.h = h; }

    private static String cut(String s, int n) { s = s == null ? "" : s.trim(); return s.length() > n ? s.substring(0, n) : s; }
    private static long ended(JSONObject t) { return t.optLong("ended") > 0 ? t.optLong("ended") : t.optLong("at"); }
    static JSONObject o(Object... kv) { try { JSONObject x = new JSONObject(); for (int i = 0; i < kv.length; i += 2) x.put((String) kv[i], kv[i + 1]); return x; } catch (JSONException e) { throw new IllegalStateException(e); } }

    public List<JSONObject> list() {
        List<JSONObject> l = h.mind().items("task");
        Collections.sort(l, (a, b) -> { int x = ORDER.indexOf(a.optString("state")), y = ORDER.indexOf(b.optString("state")); return x != y ? x - y : a.optString("state").equals("queued") ? Long.compare(a.optLong("at"), b.optLong("at")) : Long.compare(ended(b), ended(a)); });
        return l;
    }
    public JSONObject add(String q, String dev, String name, String said, String from) { return add(q, dev, name, said, from, false); }
    /** @param dev where it is to be done; "" for here. said: what the user really said. from: the device that asked, or "". ai: the AI put it here, so its text is not the user's */
    public JSONObject add(String q, String dev, String name, String said, String from, boolean ai) {
        JSONObject x = o("q", cut(q, 4000), "said", cut(said, 2000), "state", "queued", "dev", dev.isEmpty() ? h.me() : dev, "name", dev.isEmpty() ? h.name() : name, "by", h.me());
        try { if (!from.isEmpty()) x.put("from", from); if (ai) x.put("ai", 1); } catch (JSONException e) { throw new IllegalStateException(e); }
        x = h.mind().keep("task", x); tidy(); h.changed(); return x;
    }
    /** How many come before this one on the same device. */
    public int before(JSONObject x) { int n = 0; for (JSONObject t : list()) if (t.optString("dev").equals(x.optString("dev")) && !t.optString("id").equals(x.optString("id")) && (t.optString("state").equals("working") || t.optString("state").equals("queued") && t.optLong("at") <= x.optLong("at"))) n++; return n; }
    /** The next one this device should do. Work put here by another device counts only where the user has allowed that. locked: what needs the screen waits. */
    public JSONObject next(boolean locked) {
        for (JSONObject t : list()) {
            if (!t.optString("state").equals("queued") || !t.optString("dev").equals(h.me()) || locked && t.optInt("screen") != 0) continue;
            if (own(t) || t.optString("okBy").equals(h.me()) || h.trusts()) return t;
        }
        return null;
    }
    /** Asked for on this device, and not touched from another one. */
    public boolean own(JSONObject t) { return t != null && t.optString("by").equals(h.me()) && t.optString("from").isEmpty() && t.optString("okBy").isEmpty(); }

    /** One request, from its start to its end. */
    public final class Job {
        /** The user said no in the middle of a live conversation, so nothing carries it on. */
        volatile boolean halted;
        private final String q, said, from, key = Long.toHexString(new java.security.SecureRandom().nextLong());
        private final long t = h.now();
        private String id; private long told; private boolean over;
        private Job(String q, JSONObject item, String said, String from) {
            this.q = cut(q, 4000); this.said = cut(said, 2000); this.from = from; id = item == null ? "" : item.optString("id"); note(false);
            if (!id.isEmpty()) { h.mind().change(id, "state", "working", "started", t, "step", ""); h.changed(); }
        }
        private void note(boolean gone) { synchronized (Tasks.this) { try { JSONObject d = doing(); if (gone) d.remove(key); else d.put(key, o("q", q, "t", t, "id", id, "said", said, "from", from)); h.doing().set(d.toString()); } catch (JSONException e) { throw new IllegalStateException(e); } } }
        private void make() { if (!id.isEmpty()) return; id = h.mind().keep("task", o("q", q, "said", said, "from", from, "state", "working", "started", t, "dev", h.me(), "name", h.name(), "by", h.me())).optString("id"); note(false); tidy(); }
        public synchronized String id() { return id; }
        public synchronized void step(String tool, String what) {
            if (over || LOOKS.contains(tool)) return;
            boolean fresh = id.isEmpty(); make();
            if (fresh || h.now() - told > STEP) { told = h.now(); h.mind().change(id, "step", cut(what, 160)); h.changed(); }
        }
        /** state: done, failed, stopped, waiting, queued when it has to wait for the screen, or joined when a later request took it over. */
        public void end(String state, String a, String why, String ask) { end(state, a, why, ask, new ArrayList<>()); }
        /** did: what was already done, so that a second start doesn't repeat it */
        public synchronized void end(String state, String a, String why, String ask, List<String> did) {
            if (over) return;
            over = true; if (state.equals("failed") || state.equals("waiting")) make();
            note(true);
            if (state.equals("joined")) { if (!id.isEmpty()) { h.mind().drop(id); h.changed(); } return; }
            if (id.isEmpty()) return;
            h.mind().change(id, "state", state, "ended", h.now(), "step", "", "a", cut(a, 3000), "why", cut(why, 300), "ask", cut(ask, 1200), "core", cut(ask, 4000), "did", state.equals("done") ? new JSONArray() : Mind.did(did.subList(Math.max(0, did.size() - 12), did.size())), "okay", "", "okBy", ""); tidy(); h.changed();
        }
    }
    public Job begin(String q, JSONObject item) { return new Job(q, item, q, ""); }
    public Job begin(String q, JSONObject item, String said, String from) { return new Job(q, item, said, from); }
    private JSONObject doing() { try { String s = h.doing().get(); return s == null || s.isEmpty() ? new JSONObject() : new JSONObject(s); } catch (JSONException e) { return new JSONObject(); } }

    /** After a start: what was cut off by the last end of the app. */
    public synchronized List<String> recover() {
        List<String> out = new ArrayList<>(); JSONObject d = doing(); String why = "Krys was closed before this was finished.";
        for (Iterator<String> i = d.keys(); i.hasNext(); ) {
            JSONObject x = d.optJSONObject(i.next()); if (x == null) continue; String id = x.optString("id"), q = x.optString("q");
            if (!id.isEmpty()) { if (h.mind().item(id) == null) continue; h.mind().change(id, "state", "stopped", "ended", h.now(), "step", "", "why", why); }
            else if (!q.isEmpty()) h.mind().keep("task", o("q", q, "said", x.optString("said", q), "from", x.optString("from"), "state", "stopped", "started", x.optLong("t"), "ended", h.now(), "why", why, "dev", h.me(), "name", h.name(), "by", h.me()));
            out.add(q);
        }
        for (JSONObject x : h.mind().items("task")) if (x.optString("state").equals("working") && x.optString("dev").equals(h.me())) { h.mind().change(x.optString("id"), "state", "stopped", "ended", h.now(), "step", "", "why", why); out.add(x.optString("q")); }
        h.doing().set("{}"); if (!out.isEmpty()) h.changed();
        return out;
    }
    /** again: once more from the start. yes: what it asked for is allowed, exactly that and once. drop: away with it. False when it can't be. */
    public boolean act(String id, String what) {
        JSONObject x = h.mind().item(id); if (x == null || !x.optString("k").equals("task")) return false;
        String s = x.optString("state");
        if (what.equals("drop")) h.mind().drop(id);
        else if (what.equals("again") && !s.equals("working")) h.mind().change(id, "state", "queued", "why", "", "ask", "", "okay", "", "okBy", h.me());
        else if (what.equals("yes") && s.equals("waiting")) h.mind().change(id, "state", "queued", "okay", x.optString("core").isEmpty() ? x.optString("ask") : x.optString("core"), "ask", "", "okBy", h.me());
        else return false;
        h.changed(); return true;
    }
    private void tidy() {
        List<JSONObject> l = new ArrayList<>(); for (JSONObject t : h.mind().items("task")) if (OVER.matcher(t.optString("state")).matches()) l.add(t);
        Collections.sort(l, (a, b) -> Long.compare(ended(b), ended(a)));
        for (int i = KEPT; i < l.size(); i++) h.mind().drop(l.get(i).optString("id"));
    }
    /** For the AI. */
    public String words() {
        StringBuilder b = new StringBuilder(); List<JSONObject> l = list();
        for (JSONObject t : l.subList(0, Math.min(25, l.size()))) {
            b.append(b.length() > 0 ? "\n[" : "[").append(t.optString("id")).append("] ").append(t.optString("state")).append(t.optString("dev").equals(h.me()) ? "" : " on the " + t.optString("name")).append(": ").append(cut(t.optString("q"), 200));
            if (!t.optString("step").isEmpty()) b.append(". Now: ").append(t.optString("step"));
            if (!t.optString("ask").isEmpty()) b.append(". It needs a yes for: ").append(cut(t.optString("ask"), 300));
            if (!t.optString("why").isEmpty()) b.append(". ").append(t.optString("why"));
            if (!t.optString("a").isEmpty()) b.append(". Result: ").append(cut(t.optString("a"), 400));
        }
        return b.length() == 0 ? "The list is empty." : b.toString();
    }
    static String line(JSONObject t) {
        String s = t.optString("state");
        return (s.equals("working") ? "being done" : s.equals("waiting") ? "waiting for the user\u2019s yes" : s.equals("queued") ? "in the queue" : s.equals("stopped") ? "stopped before the end" : s.equals("failed") ? "did not work" : s) + ": " + cut(t.optString("q"), 200);
    }
}

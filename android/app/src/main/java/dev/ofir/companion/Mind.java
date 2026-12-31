package dev.ofir.companion;

import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/** What makes Krys one being: conversation, memories and character. The same rules as mind.js on the PC, so any two copies merge alike. */
public final class Mind {
    static final String[] SHARED = {"about", "gender", "voice", "style"};
    private static final int KEEP = 40, SEND = 16, MEMORIES = 200;
    private static final Pattern SECRET = Pattern.compile("(?iu)(?:\\d[ -]?){13,19}|password|passcode|\\bcvv\\b|סיסמ");
    private static final java.security.SecureRandom RANDOM = new java.security.SecureRandom();
    private JSONObject d;

    public Mind(JSONObject from) { try { d = clean(from); } catch (JSONException e) { throw new IllegalStateException(e); } }

    private static JSONObject clean(JSONObject o) throws JSONException {
        if (o == null) o = new JSONObject();
        JSONObject c = new JSONObject().put("v", 1).put("cleared", o.optLong("cleared")), s = new JSONObject(), old = o.optJSONObject("set");
        for (String k : new String[]{"turns", "mem", "life"}) {
            JSONArray a = new JSONArray(), b = o.optJSONArray(k);
            for (int i = 0; b != null && i < b.length(); i++) { JSONObject x = b.optJSONObject(i); if (x != null && !x.optString("id").isEmpty() && x.optLong("t") > 0) a.put(x); }
            c.put(k, a);
        }
        if (old != null) for (Iterator<String> i = old.keys(); i.hasNext(); ) { String k = i.next(); if (old.optJSONObject(k) != null) s.put(k, old.get(k)); }
        return c.put("set", s);
    }

    private static List<JSONObject> list(JSONArray a) { List<JSONObject> l = new ArrayList<>(); for (int i = 0; i < a.length(); i++) l.add(a.optJSONObject(i)); return l; }
    public synchronized List<JSONObject> turns() { return list(d.optJSONArray("turns")); }
    private List<JSONObject> mem() { return list(d.optJSONArray("mem")); }
    // promises, decisions, standing tasks, night work and routines; what each holds is up to Life
    private List<JSONObject> life() { return list(d.optJSONArray("life")); }
    /** @param k one kind, or null for all */
    public synchronized List<JSONObject> items(String k) { List<JSONObject> l = new ArrayList<>(); for (JSONObject x : life()) if (x.optInt("gone") == 0 && (k == null || x.optString("k").equals(k))) l.add(x); return l; }
    public synchronized JSONObject item(String id) { for (JSONObject x : life()) if (x.optInt("gone") == 0 && x.optString("id").equals(id)) return x; return null; }
    public synchronized JSONObject keep(String k, JSONObject o) {
        try {
            long now = System.currentTimeMillis();
            JSONObject x = new JSONObject(o.toString()).put("id", id(3)).put("k", k).put("at", now).put("t", now);
            d.getJSONArray("life").put(x);
            List<JSONObject> all = items(k);
            if (all.size() > 300) { JSONObject old = all.get(0); for (JSONObject y : all) if (y.optLong("t") < old.optLong("t")) old = y; drop(old.optString("id")); }
            return x;
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    /** @param kv names and values in turn */
    public synchronized void change(String id, Object... kv) {
        JSONObject x = item(id);
        if (x == null) return;
        try { for (int i = 0; i < kv.length; i += 2) x.put((String) kv[i], kv[i + 1]); x.put("t", Math.max(System.currentTimeMillis(), x.optLong("t") + 1)); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    public synchronized void drop(String id) {
        JSONObject x = item(id);
        if (x == null) return;
        try {
            long t = Math.max(System.currentTimeMillis(), x.optLong("t") + 1);
            String k = x.optString("k");
            for (String n : names(x)) x.remove(n);
            x.put("id", id).put("k", k).put("t", t).put("gone", 1);
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    private static List<String> names(JSONObject o) { List<String> l = new ArrayList<>(); for (Iterator<String> i = o.keys(); i.hasNext(); ) l.add(i.next()); return l; }
    /** Puts back what an item or a memory held before; the way undo works. */
    public synchronized void restore(JSONObject was, boolean memory) {
        try {
            JSONArray all = d.getJSONArray(memory ? "mem" : "life");
            for (int i = 0; i < all.length(); i++) {
                JSONObject x = all.getJSONObject(i);
                if (!x.optString("id").equals(was.optString("id"))) continue;
                all.put(i, new JSONObject(was.toString()).put("t", Math.max(System.currentTimeMillis(), x.optLong("t") + 1)));
                return;
            }
            all.put(new JSONObject(was.toString()).put("t", System.currentTimeMillis()));
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private void put(String k, List<JSONObject> l) throws JSONException { JSONArray a = new JSONArray(); for (JSONObject o : l) a.put(o); d.put(k, a); }
    private static String id(int bytes) { byte[] b = new byte[bytes]; RANDOM.nextBytes(b); StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); return s.toString(); }
    private static String cut(String s, int n) { return s.length() > n ? s.substring(0, n) : s; }

    /** Always later than anything known, so a device with a slow clock still gets its say. */
    private long now() { long t = Math.max(System.currentTimeMillis(), d.optLong("cleared") + 1); for (JSONObject x : turns()) t = Math.max(t, x.optLong("t") + 1); return t; }

    public synchronized String json() { return d.toString(); }

    public JSONObject add(String q, String a, String device) { return add(q, a, device, null); }
    /** @param did what was done for it, one sentence each, or null */
    public synchronized JSONObject add(String q, String a, String device, List<String> did) {
        try { JSONObject t = new JSONObject().put("id", id(6)).put("t", now()).put("d", device).put("q", cut(q, 4000)).put("a", cut(a, 4000)); if (did != null && !did.isEmpty()) t.put("did", did(did)); d.getJSONArray("turns").put(t); tidy(); return t; }
        catch (JSONException e) { throw new IllegalStateException(e); }
    }
    static JSONArray did(List<String> l) { JSONArray a = new JSONArray(); for (String x : l) a.put(x); return a; }
    public synchronized void newChat() { try { d.put("cleared", now()); tidy(); } catch (JSONException e) { throw new IllegalStateException(e); } }

    private List<JSONObject> recent() { List<JSONObject> t = turns(); return t.subList(Math.max(0, t.size() - SEND), t.size()); }
    public synchronized List<JSONObject> messages() {
        List<JSONObject> m = new ArrayList<>();
        try {
            for (JSONObject t : recent()) {
                m.add(new JSONObject().put("role", "user").put("content", t.optString("q")));
                m.add(new JSONObject().put("role", "assistant").put("content", t.optString("a")));
            }
        } catch (JSONException e) { throw new IllegalStateException(e); }
        return m;
    }

    public synchronized List<JSONObject> memories() { List<JSONObject> l = mem(); for (Iterator<JSONObject> i = l.iterator(); i.hasNext(); ) if (i.next().optInt("gone") != 0) i.remove(); return l; }
    public String remember(String text) { return remember(text, ""); }
    /** @param replaces the id of a memory this one brings up to date; what it said before is kept beside it */
    public String remember(String text, String replaces) { return remember(text, replaces, false); }
    /** @param read it came up after something from outside was read, so it is not the user's own sentence */
    public synchronized String remember(String text, String replaces, boolean read) {
        text = cut(text, 400).trim();
        if (text.isEmpty()) return "There was nothing to remember.";
        if (SECRET.matcher(text).find()) return "Passwords and card numbers aren't kept in memory.";
        for (JSONObject m : memories()) if (m.optString("x").equals(text)) return "Already remembered.";
        for (JSONObject m : memories()) if (m.optString("id").equals(replaces)) {
            try { m.put("w", m.optString("x")).put("x", text).put("t", Math.max(System.currentTimeMillis(), m.optLong("t") + 1)).remove("l"); if (read) m.put("s", 1); else m.remove("s"); } catch (JSONException e) { throw new IllegalStateException(e); }
            return "Remembered on all devices, in place of the old one.";
        }
        if (memories().size() >= MEMORIES) return "Memory is full. Ask the user what to forget.";
        try { JSONObject m = new JSONObject().put("id", id(3)).put("t", System.currentTimeMillis()).put("x", text); if (read) m.put("s", 1); d.getJSONArray("mem").put(m); }
        catch (JSONException e) { throw new IllegalStateException(e); }
        return "Remembered on all devices.";
    }
    private static final Pattern NAME = Pattern.compile("(?iu)(?:^|[.!?,]\\s*|\\b(?:hi|hey|hello)[,!]?\\s+)(?:my name is|my name's|call me|קוראים לי|שמי|השם שלי הוא|תקרא לי|תקראי לי)\\s+(\\p{L}[\\p{L}'’-]{1,24}(?:\\s+\\p{L}[\\p{L}'’-]{1,24})?)(?=$|[\\s.,!?])"),
            NOT = Pattern.compile("(?iu)(?:not|a|an|the|when|if|back|later|what|tomorrow|crazy|please|לא|מה|מחר|אחר)");
    /** "My name is…", said outright. Empty when it isn't. */
    static String nameIn(String t) {
        java.util.regex.Matcher m = NAME.matcher(t);
        if (!m.find()) return "";
        String[] w = m.group(1).trim().split("\\s+");
        if (NOT.matcher(w[0]).matches()) return "";
        return w.length > 1 && Character.isUpperCase(w[1].charAt(0)) ? w[0] + " " + w[1] : w[0];
    }
    /** Notes the user's name from their own words, at once; it is too basic to depend on an AI choosing to. True if something changed. */
    public synchronized boolean heardName(String text) {
        String n = nameIn(text), old = "", x = "The user's name is " + n + ".";
        if (n.isEmpty()) return false;
        for (JSONObject m : memories()) if (m.optString("x").startsWith("The user's name is ")) { if (m.optString("x").equals(x)) return false; old = m.optString("id"); }
        remember(x, old);
        return true;
    }
    /** Memories that share a word with any of the queries. */
    public List<JSONObject> about(List<String> queries) {
        java.util.Set<String> w = new java.util.HashSet<>();
        for (String q : queries) w.addAll(History.words(q));
        List<JSONObject> out = new ArrayList<>();
        for (JSONObject m : memories()) for (String k : History.words(m.optString("x") + " " + m.optString("w"))) if (w.contains(k)) { out.add(m); break; }
        return out;
    }
    public synchronized String forget(String which) {
        for (JSONObject m : memories()) if (m.optString("id").equals(which)) {
            try { m.remove("w"); m.put("gone", 1).put("x", "").put("t", Math.max(System.currentTimeMillis(), m.optLong("t") + 1)); } catch (JSONException e) { throw new IllegalStateException(e); }
            return "Forgotten on all devices.";
        }
        return "There is no memory with that id.";
    }

    /** @param t 0 for a change made just now */
    public synchronized void set(String k, Object v, long t) {
        try {
            JSONObject s = d.getJSONObject("set"), old = s.optJSONObject(k);
            s.put(k, new JSONObject().put("t", t > 0 ? t : Math.max(System.currentTimeMillis(), (old == null ? 0 : old.optLong("t")) + 1)).put("v", v));
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    public synchronized Object get(String k) { JSONObject s = d.optJSONObject("set").optJSONObject(k); return s == null ? null : s.opt("v"); }

    public synchronized Set<String> deletedHistory() { Set<String> ids = new HashSet<>(); for (JSONObject x : items("historyDeleted")) ids.add(x.optString("target")); return ids; }
    public synchronized void deleteHistory(String id) {
        try { if (!deletedHistory().contains(id)) d.getJSONArray("life").put(new JSONObject().put("id", "historyDeleted:" + id).put("k", "historyDeleted").put("target", id).put("t", System.currentTimeMillis())); tidy(); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    private void tidy() throws JSONException {
        long cleared = d.optLong("cleared"), old = System.currentTimeMillis() - 180L * 86400000;
        Set<String> seen = new HashSet<>(), deleted = deletedHistory();
        List<JSONObject> t = new ArrayList<>(), m = new ArrayList<>();
        for (JSONObject x : turns()) if (!deleted.contains(x.optString("id")) && x.optLong("t") > cleared && seen.add(x.optString("id"))) t.add(x);
        Collections.sort(t, new Comparator<JSONObject>() { public int compare(JSONObject a, JSONObject b) {
            int c = Long.compare(a.optLong("t"), b.optLong("t")); return c != 0 ? c : a.optString("id").compareTo(b.optString("id"));
        } });
        put("turns", t.subList(Math.max(0, t.size() - KEEP), t.size()));
        for (JSONObject x : mem()) if (x.optInt("gone") == 0 || x.optLong("t") > old) m.add(x);
        Collections.sort(m, new Comparator<JSONObject>() { public int compare(JSONObject a, JSONObject b) { return a.optString("id").compareTo(b.optString("id")); } });
        put("mem", m);
        List<JSONObject> f = new ArrayList<>();
        for (JSONObject x : life()) if (x.optInt("gone") == 0 || x.optLong("t") > old) f.add(x);
        Collections.sort(f, new Comparator<JSONObject>() { public int compare(JSONObject a, JSONObject b) { return a.optString("id").compareTo(b.optString("id")); } });
        put("life", f);
    }

    private static List<JSONObject> join(List<JSONObject> mine, List<JSONObject> theirs) {
        for (JSONObject m : theirs) {
            int at = -1;
            for (int i = 0; i < mine.size(); i++) if (mine.get(i).optString("id").equals(m.optString("id"))) at = i;
            if (at < 0) mine.add(m);
            else { JSONObject x = mine.get(at); long a = m.optLong("t"), b = x.optLong("t"); if (a > b || a == b && m.optInt("gone") != 0 && x.optInt("gone") == 0) mine.set(at, m); }
        }
        return mine;
    }

    /** Takes in another copy. True if anything here changed. */
    public synchronized boolean merge(JSONObject other) {
        try {
            JSONObject o = clean(other);
            String before = mark();
            d.put("cleared", Math.max(d.optLong("cleared"), o.optLong("cleared")));
            for (JSONObject t : list(o.getJSONArray("turns"))) d.getJSONArray("turns").put(t);
            put("mem", join(mem(), list(o.getJSONArray("mem"))));
            put("life", join(life(), list(o.getJSONArray("life"))));
            JSONObject s = d.getJSONObject("set"), n = o.getJSONObject("set");
            for (Iterator<String> i = n.keys(); i.hasNext(); ) {
                String k = i.next();
                JSONObject a = n.getJSONObject(k), b = s.optJSONObject(k);
                if (b == null || a.optLong("t") > b.optLong("t") || a.optLong("t") == b.optLong("t") && a.optString("v").compareTo(b.optString("v")) > 0) s.put(k, a);
            }
            tidy();
            return !mark().equals(before);
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    /** Equal marks mean equal content. */
    public synchronized String mark() {
        StringBuilder b = new StringBuilder().append(d.optLong("cleared"));
        for (JSONObject t : turns()) b.append('|').append(t.optString("id"));
        for (JSONObject m : mem()) b.append('/').append(m.optString("id")).append(m.optLong("t")).append(m.optInt("gone"));
        for (JSONObject m : life()) b.append('+').append(m.optString("id")).append(m.optLong("t")).append(m.optInt("gone"));
        JSONObject s = d.optJSONObject("set");
        TreeSet<String> keys = new TreeSet<>();
        for (Iterator<String> i = s.keys(); i.hasNext(); ) keys.add(i.next());
        for (String k : keys) b.append('\n').append(k).append(s.optJSONObject(k).optLong("t")).append(s.optJSONObject(k).optString("v"));
        return b.toString();
    }

    /** The part of the instructions that makes it the same Krys everywhere. */
    public String prompt(String device) { return prompt(device, true); }
    public String prompt(String device, boolean linked) { return prompt(device, linked, ""); }
    public synchronized String prompt(String device, boolean linked, String extra) {
        SimpleDateFormat f = new SimpleDateFormat("EEE, MMM d, HH:mm", Locale.US);
        StringBuilder b = new StringBuilder(!linked ? " You are on the user's " + device + ". This device is not linked to their other devices yet, so what they told you elsewhere is not here. If they expect you to know something from another device, say that, and that pressing Continue with Google under Your devices in the Krys app links them."
                : " You are one being on all of the user's devices, with one memory and one ongoing conversation, whichever AI model is doing the thinking; "
                + "carry on naturally from what was said elsewhere. Right now you are on the " + device + ".");
        List<JSONObject> r = recent(), m = memories();
        if (!r.isEmpty()) {
            b.append(" Where the exchanges so far took place, oldest first: ");
            for (int i = 0; i < r.size(); i++) b.append(i > 0 ? "; " : "").append(r.get(i).optString("d")).append(", ").append(f.format(new Date(r.get(i).optLong("t"))));
            b.append('.');
        }
        b.append(" Use the remember tool when the user asks you to remember something, or states a lasting fact or preference about themselves that will clearly help later; "
                + "when a memory has changed, call remember with its id in replaces; use forget when they ask. Only recent exchanges are shown to you, but everything ever said is kept: when they refer to something you don't see here, use recall before saying you don't know. The same goes for anything about the user themselves.");
        SimpleDateFormat day = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        if (!extra.isEmpty()) b.append("\n\n").append(extra).append("\n\n");
        if (m.isEmpty()) return b.append(" You have no memories about the user yet.").toString();
        b.append("\n\nWHAT YOU KNOW ABOUT THE PERSON YOU ARE TALKING TO. These facts are yours; use them as a friend would, without being asked, and never say you don't know something that is here (id in brackets, never say it aloud):");
        for (JSONObject x : new ArrayList<>(m)) if (x.optString("x").startsWith("The user's name is ")) { m.remove(x); m.add(0, x); }
        for (JSONObject x : m) b.append("\n[").append(x.optString("id")).append("] ").append(x.optString("x")).append(" (").append(day.format(new Date(x.optLong("t")))).append(x.optString("w").isEmpty() ? "" : "; before that: " + x.optString("w")).append(')');
        return b.append("\n\n").toString();
    }
}

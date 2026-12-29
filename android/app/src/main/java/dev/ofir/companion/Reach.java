package dev.ofir.companion;

import java.io.IOException;
import java.security.SecureRandom;
import java.util.*;
import org.json.*;

/** Lets the user's own devices do things for each other, through the same hidden Drive folder and key as everything else. The same protocol as reach.js. Blocking; call off the main thread. */
public final class Reach {
    public static final class Device { public String id, name, tag, pub = ""; public long t; }
    /** A task from another device. ask puts a question to the user there; the answer comes to the callback: 0 no, 1 yes, 2 always. */
    public interface Task { String q(); String said(); String from(); void status(String s); void ask(String text, String always, Answer a); void settled(); boolean stopped(); /** A picture that goes back with the answer. */ void pic(String jpeg); /** What was done here, for the history there. */ void did(List<String> l); }
    public interface Answer { void is(int v); }
    public interface Me { /** This device's own pair of keys, { public, secret }, or null. */ default String[] keys() { return null; } /** The devices known here, by id: { pub, name, ok }, as JSON. */ default String pins() { return "{}"; } default void pins(String json) { } /** Only a device allowed here may ask. */ default boolean strict() { return false; } default void noted(String rule, String what) { } Sync sync(); String id(); String name(); boolean allowed(); boolean firstTime(String task); String work(Task t) throws Exception; /** This screen as a small JPEG in base64, or null when it can't be shown. */ String frame() throws Exception; boolean canShow(); /** Someone started watching, or null: stopped. */ void watched(String from); }
    /** Watching the other device's screen while it works. n counts the pictures; null when it is over. */
    public interface Frames { void frame(String jpeg); }
    public interface Eye { void start(Frames f); void stop(); }
    public interface Host { void status(String s); int confirm(String text, String always); boolean stopped(); void pic(String jpeg); void did(List<String> l); /** There is something to watch, or null: not any more. */ void viewable(Eye e); }

    private static final String DEV = "krys-dev-", DO = "krys-do-";
    private static final long FRESH = 600000;
    private final Me me;
    public volatile List<Device> devices = new ArrayList<>();
    public volatile boolean busy;
    long beat = 1200, wait = 45000, pace = 2000;
    private long told;

    public Reach(Me me) { this.me = me; }
    private static String put(Sync s, JSONObject o) throws Exception { return Sync.seal(o.toString(), s.link.key, s.link.salt); }
    private static JSONObject take(Sync s, String id) throws Exception { return Sync.open(s.drive().read(id, "")[0], s.link.key); }
    private static void del(Sync s, String id) { if (id != null) try { s.drive().q("DELETE", "/drive/v3/files/" + id, null, null); } catch (Exception e) { /* it runs out by itself */ } }

    /** One look at the folder: says this device is here, learns who else is, and does a task meant for it. */
    public synchronized void look() throws Exception {
        Sync s = me.sync();
        if (s == null || !s.google()) { devices = new ArrayList<>(); return; }
        Sync.Google g = s.drive();
        JSONArray all = g.files("krys-d");
        String mine = null, my = DEV + me.id() + ".json";
        for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).getString("name").equals(my)) mine = all.getJSONObject(i).getString("id");
        boolean on = me.allowed();
        if (on && (mine == null || System.currentTimeMillis() - told > 240000)) {
            String t = put(s, new JSONObject().put("v", 1).put("id", me.id()).put("name", me.name()).put("t", System.currentTimeMillis()).putOpt("pub", me.keys() == null ? null : me.keys()[0]));
            if (mine != null) g.write(mine, t); else g.create(t, my);
            told = System.currentTimeMillis();
        } else if (!on && mine != null) { del(s, mine); told = 0; }
        List<Device> out = new ArrayList<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject f = all.getJSONObject(i);
            String n = f.getString("name");
            if (!n.startsWith(DEV) || n.equals(my)) continue;
            Device d = null;
            for (Device k : devices) if (k.tag.equals(f.optString("md5Checksum"))) d = k;
            if (d == null) try {
                JSONObject o = take(s, f.getString("id"));
                d = new Device(); d.id = o.getString("id"); d.name = cut(o.getString("name"), 40); d.t = o.optLong("t"); d.tag = f.optString("md5Checksum"); d.pub = o.optString("pub");
                if (System.currentTimeMillis() - d.t > 30L * 86400000) { del(s, f.getString("id")); d = null; }
            } catch (Exception e) { continue; /* another key, or gone */ }
            if (d != null) out.add(d);
        }
        devices = out;
        if (!on || busy) return;
        for (int i = 0; i < all.length(); i++) {
            JSONObject f = all.getJSONObject(i), j;
            String n = f.getString("name");
            if (!n.startsWith(DO) || !n.endsWith("-a.json")) continue;
            try { j = take(s, f.getString("id")); } catch (Exception e) { continue; }
            long age = System.currentTimeMillis() - j.optLong("t");
            if (age > FRESH * 6) { del(s, f.getString("id")); continue; }
            if (!j.optString("to").equals(me.id()) || Math.abs(age) > FRESH || !n.equals(DO + j.optString("id") + "-a.json") || !me.firstTime(j.optString("id"))) continue;
            String why = knows(j), who = cut(j.optString("name", "device"), 40); if (!why.isEmpty()) me.noted("device", who + ": " + why);
            if (!why.isEmpty() && me.strict()) {
                String text = "this " + me.name() + " does not take requests from your " + who + " yet, because " + why + ". " + (why.equals("it is not signed") ? "Krys there needs its newest version" : "Allow it there, in the settings under Your devices") + ".";
                final String gone = s.drive().create(put(s, signed(new JSONObject().put("v", 1).put("id", j.optString("id")).put("state", "failed").put("text", text))), DO + j.optString("id") + "-b.json");
                Thread t = new Thread(new Runnable() { public void run() { try { Thread.sleep(90000); } catch (InterruptedException e) { /* now */ } del(s, gone); } }); t.setDaemon(true); t.start();
                continue;
            }
            serve(s, f.getString("id"), j);
            return;
        }
    }
    /** Is this request really from a device the user knows here? "" when it is, otherwise why not. A device seen for the first time is remembered; it counts at once only while the newer rules just note. */
    String knows(JSONObject j) throws JSONException { synchronized (Reach.class) { JSONObject pins = new JSONObject(me.pins()); String before = pins.toString(), why = knows(j, pins, me.strict(), System.currentTimeMillis()); if (!pins.toString().equals(before)) me.pins(pins.toString()); return why; } }
    /** pins: the devices known here; a new one is added to it. */
    static String knows(JSONObject j, JSONObject pins, boolean strict, long now) throws JSONException {
        JSONObject pin = pins.optJSONObject(j.optString("from")); String pub = j.optString("pub"), sig = j.optString("sig");
        if (sig.isEmpty() || pub.isEmpty()) return "it is not signed";
        if (!Ident.verify(pin != null ? pin.optString("pub") : pub, Ident.asked(j), sig)) return pin != null ? "its key is not the one known here" : "its signature is wrong";
        if (pin == null) { pins.put(j.optString("from"), new JSONObject().put("pub", pub).put("name", cut(j.optString("name", "another device"), 40)).put("ok", !strict).put("t", now)); return strict ? "it is new here" : ""; }
        return pin.optBoolean("ok") ? "" : "it is not allowed here yet";
    }
    /** An answer with this device's name under it. */
    private JSONObject signed(JSONObject state) throws Exception { String[] k = me.keys(); return k == null ? state : state.put("sig", Ident.sign(k[1], Ident.answered(state.optString("id"), state.optString("state"), state.optString("text")))); }
    /** Did the answer come from the device that was asked? Its key is the one it showed when it was first seen here. */
    private boolean theirs(Device d, String name, String id, JSONObject b) throws JSONException {
        String pub; synchronized (Reach.class) { JSONObject pins = new JSONObject(me.pins()), pin = pins.optJSONObject(d.id); pub = pin != null ? pin.optString("pub") : d.pub;
        if (!pub.isEmpty() && pin == null) me.pins(pins.put(d.id, new JSONObject().put("pub", pub).put("name", name).put("ok", !me.strict()).put("t", System.currentTimeMillis())).toString()); }
        boolean ok = !pub.isEmpty() && !b.optString("sig").isEmpty() && Ident.verify(pub, Ident.answered(id, b.optString("state"), b.optString("text")), b.optString("sig"));
        if (!ok) me.noted("device", name + ": its answer is not signed with the key known here"); return ok || !me.strict();
    }
    private static String cut(String s, int n) { return s.length() > n ? s.substring(0, n) : s; }

    /** The working side. */
    private void serve(final Sync s, final String file, final JSONObject j) throws Exception {
        busy = true;
        final JSONObject state = new JSONObject().put("v", 1).put("id", j.getString("id")).put("state", "working").put("status", "").putOpt("view", me.canShow() ? 1 : null);
        final boolean[] stop = {false}, over = {false}, dirty = {false}, watch = {false};
        final String[] film = {null};
        final Answer[] waiting = {null};
        final int[] n = {0};
        final String mine = s.drive().create(put(s, state), DO + j.getString("id") + "-b.json");
        Thread pump = new Thread(new Runnable() { public void run() {
            while (!over[0]) try {
                Thread.sleep(beat);
                String send = null;
                synchronized (state) { if (dirty[0]) { dirty[0] = false; send = put(s, state); } }
                if (send != null) s.drive().write(mine, send);
                JSONObject a = take(s, file);
                if (a.optInt("stop") != 0) stop[0] = true;
                if (me.canShow() && (a.optInt("watch") != 0) != watch[0]) { watch[0] = !watch[0]; me.watched(watch[0] ? cut(j.optString("name", "other device"), 40) : null); }
                Answer w = null; int v = 0;
                synchronized (state) {
                    JSONObject q = state.optJSONObject("ask"), l = a.optJSONObject("answers");
                    if (q != null && l != null && l.has(q.getString("n"))) { Object x = l.get(q.getString("n")); v = "always".equals(x) ? 2 : Boolean.TRUE.equals(x) ? 1 : 0; w = waiting[0]; waiting[0] = null; state.remove("ask"); dirty[0] = true; }
                    else if (stop[0] && waiting[0] != null) { w = waiting[0]; waiting[0] = null; }
                }
                if (w != null) w.is(v);
            } catch (Sync.Failure e) { if (e.status == 404) stop[0] = true; } catch (InterruptedException e) { return; } catch (Exception e) { /* next time */ }
        } });
        pump.start();
        // Pictures only while someone watches, and only when something changed.
        Thread show = new Thread(new Runnable() { int n; String was = "";
            private void shoot() throws Exception {
                String f = me.frame(); if (f == null || f.equals(was)) return; was = f;
                String t = put(s, new JSONObject().put("v", 1).put("id", j.getString("id")).put("n", ++n).put("jpeg", f));
                if (film[0] != null) s.drive().write(film[0], t);
                else { film[0] = s.drive().create(t, DO + j.getString("id") + "-v.json"); synchronized (state) { state.put("film", film[0]); dirty[0] = true; } }
            }
            public void run() { while (!over[0]) try { if (watch[0] && !stop[0]) shoot(); Thread.sleep(pace); } catch (InterruptedException e) { return; } catch (Exception e) { try { Thread.sleep(pace); } catch (InterruptedException x) { return; } } if (watch[0]) try { shoot(); } catch (Exception e) { /* the last one stays */ } }
        });
        show.start();
        final String[] pic = {null}; final List<String> did = new ArrayList<>();
        String text; boolean ok = true;
        try {
            text = me.work(new Task() {
                public String q() { return cut(j.optString("q"), 4000); }
                public String said() { return cut(j.optString("said"), 2000); }
                public String from() { return cut(j.optString("name", "other device"), 40); }
                public void status(String t) { synchronized (state) { try { state.put("status", cut(t, 300)); } catch (JSONException e) { /* never */ } dirty[0] = true; } }
                public void ask(String t, String always, Answer a) { synchronized (state) { try { state.put("ask", new JSONObject().put("n", String.valueOf(++n[0])).put("text", cut(t, 1200)).put("always", always)); } catch (JSONException e) { /* never */ } waiting[0] = a; dirty[0] = true; } }
                public void settled() { synchronized (state) { if (state.has("ask")) { state.remove("ask"); dirty[0] = true; } waiting[0] = null; } }
                public boolean stopped() { return stop[0]; }
                public void pic(String p) { pic[0] = p; }
                public void did(List<String> l) { did.addAll(l); }
            });
        } catch (Exception e) { ok = false; text = e.getMessage() == null ? "something went wrong" : e.getMessage(); }
        over[0] = true;
        pump.join(30000); show.join(15000);
        if (watch[0]) me.watched(null);
        busy = false;
        try { s.drive().write(mine, put(s, signed(new JSONObject().put("v", 1).put("id", j.getString("id")).put("state", ok ? "done" : "failed").put("text", cut(text, 12000)).putOpt("pic", ok ? pic[0] : null).putOpt("film", film[0]).putOpt("did", ok && !did.isEmpty() ? Mind.did(did) : null)))); } catch (Exception e) { /* the asking side gives up by itself */ }
        Thread t = new Thread(new Runnable() { public void run() { try { Thread.sleep(30000); del(s, film[0]); Thread.sleep(60000); } catch (InterruptedException e) { /* now */ } del(s, mine); } });
        t.setDaemon(true); t.start();
    }

    /** Runs beside the task, so a question waiting for an answer doesn't freeze the picture. */
    private final class Watch implements Eye {
        final Sync s; final JSONObject a; final String fa; volatile String fb, film; volatile boolean over; private volatile Frames on; private int n;
        Watch(Sync s, JSONObject a, String fa) { this.s = s; this.a = a; this.fa = fa; }
        void save() throws Exception { for (int i = 0; ; i++) try { synchronized (a) { s.drive().write(fa, put(s, a)); } return; } catch (IOException e) { if (i > 2) throw e; Thread.sleep(beat); } }
        private void ask(final int v) { new Thread(new Runnable() { public void run() { try { synchronized (a) { a.put("watch", v); } if (!over) save(); } catch (Exception e) { /* asked again with the next answer */ } } }, "watch").start(); }
        private void once() throws Exception { if (film == null && fb != null) { String f = take(s, fb).optString("film"); if (!f.isEmpty()) film = f; } if (film == null) return; JSONObject v = take(s, film); Frames f = on; if (f != null && v.optInt("n") > n && v.optString("jpeg").length() < 3000000) { n = v.optInt("n"); f.frame(v.getString("jpeg")); } }
        public void start(final Frames f) {
            if (over) return; n = 0; on = f; ask(1);
            new Thread(new Runnable() { public void run() { while (on == f && !over) { try { once(); } catch (Exception e) { /* the next one */ } try { Thread.sleep(beat); } catch (InterruptedException e) { return; } } } }, "watching").start();
        }
        public void stop() { if (on == null) return; on = null; if (!over) ask(0); }
        void end() { over = true; Frames f = on; if (f == null) return; try { once(); } catch (Exception e) { /* the last one stays */ } on = null; f.frame(null); }
    }

    /** The asking side. Returns what to tell the AI. */
    public String send(String name, String q, String said, Host host) throws Exception {
        final Sync s = me.sync();
        if (s == null || !s.google()) return "NOT done: this device isn't linked to others. The user can link them in the settings, under Your devices.";
        if (!busy) try { look(); } catch (IOException e) { /* the last list will do */ }
        Device d = null;
        for (Device x : devices) if (x.name.equals(name)) d = x;
        if (d == null) return "NOT done: " + name + " isn't there. On that device, under Your devices, \"Let my other devices use this one\" must be on.";
        byte[] r = new byte[9]; new SecureRandom().nextBytes(r);
        StringBuilder id = new StringBuilder();
        for (byte b : r) id.append(String.format("%02x", b));
        JSONObject answers = new JSONObject(), a = new JSONObject().put("v", 1).put("id", id.toString()).put("to", d.id).put("from", me.id()).put("name", me.name()).put("t", System.currentTimeMillis()).put("q", q).put("said", said).put("answers", answers);
        if (me.keys() != null) a.put("pub", me.keys()[0]).put("sig", Ident.sign(me.keys()[1], Ident.asked(a)));
        String fa = s.drive().create(put(s, a), DO + id + "-a.json"), fb = null, asked = "", last = ""; boolean offered = false;
        final Watch eye = new Watch(s, a, fa);
        try {
            host.status("Asking your " + name + "…");
            long began = System.currentTimeMillis();
            while (System.currentTimeMillis() - began < 900000) {
                Thread.sleep(beat);
                if (host.stopped()) { synchronized (a) { a.put("stop", 1); eye.save(); } Thread.sleep(beat * 3); return "The user stopped it."; }
                JSONObject b = null;
                try {
                    if (fb == null) { JSONArray l = s.drive().files(DO + id + "-b"); if (l.length() > 0) eye.fb = fb = l.getJSONObject(0).getString("id"); }
                    if (fb != null) b = take(s, fb);
                } catch (Sync.Failure e) { if (e.status == 404) return "NOT done: " + name + " stopped answering."; continue; } catch (IOException e) { continue; }
                if (b == null) { if (System.currentTimeMillis() - began > wait) return "NOT done: " + name + " didn't answer. It may be off, asleep or offline."; continue; }
                String st = b.optString("state");
                if ((st.equals("done") || st.equals("failed")) && !theirs(d, name, id.toString(), b)) return "UNSURE: an answer came, but it is not signed by the " + name + " known here, so it may or may not have been done. Do not ask for it again. Tell the user, and that the devices are under Your devices in the settings.";
                if (!b.optString("film").isEmpty()) eye.film = b.optString("film");
                if (st.equals("working") && b.optInt("view") != 0 && !offered) { offered = true; host.viewable(eye); }
                if (st.equals("done") && b.optString("pic").length() > 0 && b.optString("pic").length() < 4000000) host.pic(b.optString("pic"));
                if (st.equals("done") && b.optJSONArray("did") != null) { List<String> l = new ArrayList<>(); JSONArray x = b.optJSONArray("did"); for (int i = 0; i < Math.min(20, x.length()); i++) l.add(cut(x.optString(i), 200)); host.did(l); }
                if (st.equals("done")) return "On " + name + ": " + b.optString("text");
                if (st.equals("failed")) return "NOT done. " + name + " says: " + b.optString("text");
                JSONObject k = b.optJSONObject("ask");
                if (k != null && !k.optString("n").equals(asked)) {
                    asked = k.optString("n");
                    int v = host.confirm("On your " + name + ": " + k.optString("text"), k.optString("always"));
                    synchronized (a) { answers.put(asked, v == 2 ? (Object) "always" : (Object) (v == 1)); eye.save(); }
                } else if (!b.optString("status").isEmpty() && !b.optString("status").equals(last)) host.status(name + ": " + (last = b.optString("status")));
            }
            synchronized (a) { a.put("stop", 1); eye.save(); }
            return "NOT done: it took " + name + " too long.";
        } finally { eye.end(); host.viewable(null); del(s, fa); del(s, fb); }
    }
}

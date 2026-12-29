package dev.ofir.companion;

import android.content.Context;
import android.os.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** The phone's copy of the mind: kept in the app's private storage, synced in the background when connected. One per process. */
final class Brain {
    static final String DEVICE = "phone";
    private static Brain only;
    final Mind mind;
    final History old = new History();
    private JSONObject seen = new JSONObject();
    private final File dir;
    volatile String error = "";
    volatile long at;
    private final Prefs prefs;
    private final File file;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile Sync sync;
    private Runnable watcher;

    static synchronized Brain get(Context c) { if (only == null) only = new Brain(c.getApplicationContext()); return only; }

    private Brain(Context c) {
        prefs = new Prefs(c);
        file = new File(c.getFilesDir(), "mind.json");
        JSONObject d = null;
        try {
            DataInputStream in = new DataInputStream(new FileInputStream(file));
            byte[] b = new byte[(int) file.length()];
            in.readFully(b);
            in.close();
            d = new JSONObject(new String(b, "UTF-8"));
        } catch (Exception e) { aside(file); }
        mind = new Mind(d);
        // this phone's own settings count only where nothing newer is known
        for (String k : Mind.SHARED) if (mind.get(k) == null && prefs.sp.contains(k)) mind.set(k, out(k), 1);
        dir = new File(c.getFilesDir(), "history");
        openHistory();
        openSeen(c);
        openUsage(c);
        final Context app = c;
        Sync.tokens = new GoogleAuth(app);
        link();
        tellVersion();
        main.postDelayed(new Runnable() { public void run() { meet(app); main.postDelayed(this, front != null ? 5000 : 30000); } }, 4000);
    }
    /** Every device tells the others which Krys it runs. */
    private void tellVersion() {
        try { String me = prefs.sp.getString("seenMe", "phone"), v = BuildConfig.VERSION_NAME; JSONObject x = null; for (JSONObject o : mind.items("app")) if (o.optString("dev").equals(me)) x = o; if (x != null && x.optString("v").equals(v)) return; if (x != null) mind.change(x.optString("id"), "v", v, "name", DEVICE); else mind.keep("app", new JSONObject().put("dev", me).put("name", DEVICE).put("v", v)); changed(); } catch (JSONException e) { /* next start */ }
    }
    JSONArray versions() throws JSONException { JSONArray a = new JSONArray(); for (JSONObject o : mind.items("app")) if (!o.optString("dev").equals(prefs.sp.getString("seenMe", "phone"))) a.put(new JSONObject().put("name", o.optString("name")).put("v", o.optString("v"))); return a; }
    Usage usage;
    private void openUsage(Context c) {
        usage = new Usage(new File(c.getFilesDir(), "usage.json"), new Usage.Host() {
            String me() { return prefs.sp.getString("seenMe", "phone"); }
            public long now() { return System.currentTimeMillis(); }
            public void share(JSONObject days) { try { JSONObject x = null; for (JSONObject o : mind.items("use")) if (o.optString("dev").equals(me())) x = o; if (x != null) mind.change(x.optString("id"), "days", days, "name", DEVICE); else mind.keep("use", new JSONObject().put("dev", me()).put("name", DEVICE).put("days", days)); changed(); } catch (JSONException e) { /* next time */ } }
            public JSONArray others() { JSONArray a = new JSONArray(); try { for (JSONObject o : mind.items("use")) if (!o.optString("dev").equals(me())) a.put(new JSONObject().put("name", o.optString("name")).put("days", o.optJSONObject("days") == null ? new JSONObject() : o.getJSONObject("days"))); } catch (JSONException e) { /* never */ } return a; } });
        ChatClient.meter = new ChatClient.Meter() { public void add(String w, String p, String m, long[] n, long ms, long first, boolean failed, int pics, JSONObject parts) { usage.add(w, p, m, n, ms, first, failed, pics, parts); } };
    }
    Seen screens; private long screensAt;
    private void openSeen(Context c) {
        byte[] key;
        try {
            String k = prefs.secret("seen"); // its key sits in the phone's own keystore
            if (k == null || k.isEmpty()) { key = new byte[32]; new java.security.SecureRandom().nextBytes(key); prefs.setSecret("seen", WebSocket.Base64.encode(key)); } else key = WebSocket.Base64.decode(k);
        } catch (Exception e) { return; }
        String me = prefs.sp.getString("seenMe", ""); if (me.isEmpty()) { me = "p" + UUID.randomUUID().toString().substring(0, 8); prefs.sp.edit().putString("seenMe", me).apply(); }
        screens = new Seen(new File(c.getFilesDir(), "seen"), key, me, DEVICE, new Seen.Host() {
            public long now() { return System.currentTimeMillis(); } public int days() { return prefs.sp.getInt("seenDays", 90); } public List<JSONObject> cuts() { return mind.items("cut"); }
            public List<String> list() { return Arrays.asList(prefs.sp.getString("seenNot", "").split("[,\\n]")); } });
        worker.execute(new Runnable() { public void run() { screens.tidy(); } });
    }
    boolean seeing() { return screens != null && prefs.on("seen", false) && System.currentTimeMillis() > prefs.sp.getLong("seenQuiet", 0); }
    void forgetSeen(long minutes) {
        long t = System.currentTimeMillis();
        try { mind.keep("cut", new JSONObject().put("from", minutes > 0 ? t - minutes * 60000 : 0).put("to", t)); } catch (JSONException e) { return; }
        if (screens != null) { screens.hurry = true; screens.tidy(); } changed();
    }
    static volatile android.app.Activity front; // the open settings page, if any
    private final Set<String> met = Collections.synchronizedSet(new HashSet<String>());

    /** Looks for the user's other devices asking to join, and asks once about each. */
    private void meet(final Context app) {
        final Sync s = sync;
        if (s == null || !s.google() || !((PowerManager) app.getSystemService(Context.POWER_SERVICE)).isInteractive()) return;
        final boolean over = android.provider.Settings.canDrawOverlays(app);
        if (front == null && !over) return;
        new Thread(new Runnable() { public void run() {
            try { for (final Sync.Request r : s.joins()) if (met.add(r.id)) main.post(new Runnable() { public void run() { letIn(app, s, r, over); } }); }
            catch (Exception e) { /* next time */ }
        } }).start();
    }
    private void letIn(Context app, final Sync s, final Sync.Request r, boolean over) {
        android.app.Activity a = front;
        if (a == null && !over) { met.remove(r.id); return; }
        final boolean[] yes = {false};
        android.app.AlertDialog d = new android.app.AlertDialog.Builder(a != null ? a : new android.view.ContextThemeWrapper(app, android.R.style.Theme_DeviceDefault_Dialog_Alert))
                .setTitle("Let your " + r.name + " in?")
                .setMessage("It will share this Krys: conversations, memories and AI keys.\n\nMake sure it shows the number " + r.code + ". If you didn't start this, don't allow it.")
                .setPositiveButton("Allow", new android.content.DialogInterface.OnClickListener() { public void onClick(android.content.DialogInterface x, int w) { yes[0] = true; } })
                .setNegativeButton("Don't allow", null)
                .setOnDismissListener(new android.content.DialogInterface.OnDismissListener() { public void onDismiss(android.content.DialogInterface x) {
                    worker.execute(new Runnable() { public void run() { try { s.answer(r, yes[0]); } catch (Exception e) { met.remove(r.id); } } });
                } }).create();
        if (a == null) d.getWindow().setType(Build.VERSION.SDK_INT >= 26 ? 2038 : android.view.WindowManager.LayoutParams.TYPE_SYSTEM_ALERT);
        d.show();
    }

    /** Blocking. One button: joins the user's other devices, or is the first. */
    void join(String account, boolean fresh, Sync.Waiting w) throws Exception {
        prefs.setSecret("sync", Sync.join(new JSONObject().put("account", account).toString(), DEVICE, mind, null, fresh, 3000, w).json());
        error = "";
        link();
        pull().get();
        if (!error.isEmpty()) throw new IOException(error);
    }

    /** A file that can't be read is put aside, never written over. */
    private static void aside(File f) { if (f.exists() && f.length() > 0) f.renameTo(new File(f.getPath() + ".aside-" + System.currentTimeMillis())); }
    private static JSONObject read(File f) throws Exception {
        DataInputStream in = new DataInputStream(new FileInputStream(f));
        byte[] b = new byte[(int) f.length()];
        in.readFully(b);
        in.close();
        return new JSONObject(new String(b, "UTF-8"));
    }
    private static List<JSONObject> list(JSONArray a) { List<JSONObject> l = new ArrayList<>(); for (int i = 0; i < a.length(); i++) l.add(a.optJSONObject(i)); return l; }
    private void openHistory() {
        File[] fs = dir.listFiles();
        List<String> waiting = new ArrayList<>();
        if (fs != null) for (File f : fs) try {
            JSONObject o = read(f);
            if (f.getName().equals("state")) { seen = o.getJSONObject("seen"); JSONArray d = o.getJSONArray("dirty"); for (int i = 0; i < d.length(); i++) waiting.add(d.getString(i)); }
            else if (f.getName().endsWith(".json")) old.add(list(o.getJSONArray("turns")), 0);
        } catch (Exception e) { /* a half-written file; the shared copy fills it in */ }
        old.dirty.clear();
        old.dirty.addAll(waiting);
        gather();
    }
    long wiped() { Object w = mind.get("wiped"); return w instanceof Number ? ((Number) w).longValue() : 0; }
    /** Everything in the shared conversation belongs to the history too, whichever device it came from. */
    private void gather() { old.wipe(wiped()); old.add(mind.turns(), wiped()); }
    private synchronized void saveHistory() {
        try {
            dir.mkdirs();
            for (String m : new ArrayList<>(old.months.keySet())) {
                List<JSONObject> l = old.doc(m);
                File f = new File(dir, m + ".json");
                String mark = l.size() + "/" + (l.isEmpty() ? "" : l.get(l.size() - 1).optString("id"));
                if (mark.equals(written.get(m)) && f.exists()) continue;
                JSONArray a = new JSONArray();
                for (JSONObject x : l) a.put(x);
                put(f, new JSONObject().put("turns", a).toString());
                written.put(m, mark);
            }
            JSONArray d = new JSONArray();
            synchronized (old) { for (String m : old.dirty) d.put(m); }
            put(new File(dir, "state"), new JSONObject().put("seen", seen).put("dirty", d).toString());
        } catch (Exception e) { /* tried again on the next change */ }
    }
    private final Map<String, String> written = new HashMap<>();
    private static void put(File f, String s) throws IOException {
        File t = new File(f.getPath() + ".tmp");
        FileOutputStream o = new FileOutputStream(t);
        o.write(s.getBytes("UTF-8"));
        o.close();
        t.renameTo(f);
    }
    /** Keeps an exchange. */
    void said(String q, String a) { said(q, a, null); }
    void said(String q, String a, List<String> did) { mind.heardName(q); old.add(Collections.singletonList(mind.add(q, a, DEVICE, did)), 0); changed(); }
    /** A request that never got its answer: kept for the user to find, but not part of the conversation. how: failed or stopped. */
    void unanswered(String q, String how, List<String> did) {
        try { JSONObject t = new JSONObject().put("id", UUID.randomUUID().toString().replace("-", "").substring(0, 12)).put("t", System.currentTimeMillis()).put("d", DEVICE).put("q", q.length() > 4000 ? q.substring(0, 4000) : q).put("a", "").put("s", how); if (!did.isEmpty()) t.put("did", Mind.did(did)); old.add(Collections.singletonList(t), 0); } catch (JSONException e) { throw new IllegalStateException(e); }
        changed();
    }
    private Tasks tasks;
    /** The list of tasks, one per process like everything here. */
    synchronized Tasks tasks() {
        if (tasks == null) tasks = new Tasks(new Tasks.Host() {
            public Mind mind() { return mind; } public String me() { return prefs.sp.getString("me", ""); } public String name() { return DEVICE; } public long now() { return System.currentTimeMillis(); }
            public Permits.Store doing() { return new Permits.Store() { public String get() { return prefs.sp.getString("doing", ""); } public void set(String v) { prefs.sp.edit().putString("doing", v).commit(); } }; }
            public void changed() { Brain.this.changed(); } public boolean trusts() { return prefs.sp.getBoolean("reach", false); } });
        return tasks;
    }
    void wipeHistory() { mind.set("wiped", System.currentTimeMillis(), 0); mind.newChat(); gather(); written.clear(); changed(); }

    private Object out(String k) {
        if (k.equals("gender")) return prefs.gender();
        if (k.equals("style")) return prefs.style();
        if (k.equals("about")) return prefs.about();
        String v = prefs.sp.getString("voice", Prefs.PHONE);
        return v.equals(Prefs.PHONE) ? "own" : v;
    }

    private void link() {
        sync = null;
        try { String s = prefs.secret("sync"); if (s != null && !s.isEmpty()) sync = new Sync(Sync.Link.from(s), null); } catch (JSONException e) { /* not connected */ }
    }

    Sync sync() { return sync; }
    boolean linked() { return sync != null; }
    void watch(Runnable r) { watcher = r; }
    private void tell() { main.post(new Runnable() { public void run() { if (watcher != null) watcher.run(); } }); }

    private void save() {
        try {
            File t = new File(file.getPath() + ".tmp");
            FileOutputStream o = new FileOutputStream(t);
            o.write(mind.json().getBytes("UTF-8"));
            o.close();
            t.renameTo(file);
        } catch (IOException e) { /* kept in memory; tried again on the next change */ }
    }

    /** Call after any change made here. */
    void changed() { worker.execute(new Runnable() { public void run() { save(); saveHistory(); } }); tell(); pull(); }

    void setting(String k) {
        if (!Arrays.asList(Mind.SHARED).contains(k)) return;
        mind.set(k, out(k), 0);
        if (k.equals("gender")) mind.set("voice", out("voice"), 0);
        changed();
    }

    /** Brings both sides level in the background. */
    Future<?> pull() {
        return worker.submit(new Runnable() { public void run() {
            Sync s = sync;
            if (s == null) return;
            try { if (s.run(mind)) { apply(); save(); } gather(); s.history(old, seen, wiped()); saveHistory(); if (screens != null && (screens.hurry || System.currentTimeMillis() - screensAt > 300000)) { screens.hurry = false; screensAt = System.currentTimeMillis(); s.screens(screens, prefs.on("seen", false)); } JSONObject news = s.secrets(prefs.shared()); if (news.length() > 0) prefs.takeShared(news); error = ""; at = System.currentTimeMillis(); }
            catch (Exception e) { error = String.valueOf(e.getMessage()); if (e instanceof Sync.Failure && ((Sync.Failure) e).status == 404) disconnect(); }
            tell();
        } });
    }

    private void apply() {
        android.content.SharedPreferences.Editor e = prefs.sp.edit();
        for (String k : Mind.SHARED) {
            Object v = mind.get(k);
            if (v == null) continue;
            if (v instanceof Number) e.putInt(k, ((Number) v).intValue());
            else e.putString(k, v.equals("own") ? Prefs.PHONE : v.toString());
        }
        e.apply();
    }

    /** Blocking; call off the main thread. */
    void connect(String token, String pass) throws Exception {
        prefs.setSecret("sync", Sync.connect(token, pass, mind, null).json());
        error = "";
        link();
        pull().get();
        if (!error.isEmpty()) throw new IOException(error);
    }
    void disconnect() { sync = null; if (screens != null) { screens.tags = new JSONObject(); for (String n : screens.names()) if (n.endsWith("~" + screens.me)) screens.dirty.add(n); } at = 0; seen = new JSONObject(); synchronized (old) { old.dirty.addAll(old.months.keySet()); } prefs.dropSecret("sync"); }
    void erase() throws Exception { Sync s = sync; if (s != null) s.erase(); disconnect(); }

    JSONObject view() throws JSONException {
        JSONArray m = new JSONArray();
        for (JSONObject x : mind.memories()) m.put(new JSONObject().put("id", x.optString("id")).put("text", x.optString("x")).put("learned", x.has("l")).put("read", x.has("s")).put("before", x.optString("w")));
        return new JSONObject().put("on", sync != null).put("where", sync != null && sync.google() ? "Google" : "GitHub").put("at", at).put("error", error).put("memories", m).put("turns", mind.messages().size() / 2).put("history", old.size());
    }
}

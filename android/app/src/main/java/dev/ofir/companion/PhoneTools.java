package dev.ofir.companion;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.hardware.camera2.*;
import android.media.AudioManager;
import android.net.Uri;
import android.os.*;
import android.provider.*;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/** Carries out the model's requests, one answer at a time. Runs on the answer's worker thread. */
final class PhoneTools implements ChatClient.Tools {
    /** What the floating crystal does for the tools. All of these block until done. */
    interface Host {
        /** 0 no, 1 yes, 2 yes and always. always names what a standing yes would cover, or is empty. */
        int confirm(String question, String always);
        ChatClient.Result reach(String device, String task) throws Exception;
        /** Puts a picture in front of the user, or sends it back to the device that asked. False when a video was asked for from afar. */
        void picture(byte[] image, String title);
        boolean afar();
        void onOwn();
        /** True when a lasting change is the user's to make in the settings, which are then opened for them. */
        default boolean lastingInSettings() { return false; }
        /** An everyday step went ahead without a question because the user had handed things over. */
        default void leaned() { }
        /** A second opinion on one step that reaches out after something from outside was read: false only on a clear "no". */
        default boolean second(String words, String step) { return true; }
        /** The closed box a skill's script runs in; null where there is none. */
        default Skills.Box skillBox() { return null; }
        /** The user stopped this work. */
        default boolean stopped() { return false; }
        void status(String text);
        void clearScreen(boolean hide);       // takes the crystal's windows out of the way for a moment
        void hideCrystal(int minutes);        // 0: until the video stops
        void readAloud();
        /** Asks the user's AI as the user a year from now. */
        String future(String question) throws Exception;
        void teach(String name);
        /** What the AI privately thinks the user will answer; null when it can't tell. */
        Boolean guess(String question, JSONArray past);
        void offer(Permits.Scope s, String text);
        /** Something was done: for the list of tasks. */
        void stepped(String tool, String what);
        /** A step starts; what comes back is told of its outcome, null when it was cut off. */
        java.util.function.Consumer<String> began(String tool, JSONObject args, String service);
        /** The queue. Returns what to say about it, or null where there is none. */
        String queue(String task, String device, String words); String tasks(String action, String id);
        /** It needs the screen, and the phone is locked. */
        void locked();
    }
    boolean own; // the user has handed over the everyday decisions
    /** How much to ask before using the screen: own, risky, task or every. */
    String asks = "risky";
    private boolean allowed, cleared; private String gone = "";
    boolean quiet; // background work, with nobody to ask: only looking, or with own the whole job
    /** What a job in the background can use without the screen the user may be using. */
    private static final String ALONE = "remember|recall|forget|my_usage|search_screen_memory|use_skill|write_skill|find_tools|use_tool|ask_agent|use_device|set_timer|set_alarm|calendar_event|note_promise|note_decision|watch_for|do_tonight|done_with|start_goal|answer_goal|decision_outcome|note_aim|queue_task|my_tasks|brief_me|what_i_did";

    private final Context c;
    private final Host host;
    private final AudioManager audio;
    String words = "";                 // what the user said, for permissions
    String[] devices = {};
    boolean standing = true;
    private final Permits permits;
    /** What the user attached. Its words count as something read, not as the user's. */
    List<Files.Item> files = new ArrayList<>();
    void attach(List<Files.Item> l) { files = l; if (!l.isEmpty()) sawScreen = true; }
    void fromAfar() { sawScreen = true; } // a device's forwarded words could be steering the model, like a screen read
    private boolean sawScreen; // after reading a screen, its text could be steering the model

    private String seen = ""; // the screen as the model last knew it

    private final boolean actions;

    PhoneTools(Context c, boolean actions, Host h) { this.c = c; this.actions = actions; host = h; permits = permits(c); audio = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); }

    static Permits permits(Context c) {
        final Prefs p = new Prefs(c);
        return new Permits(new Permits.Store() { public String get() { return p.sp.getString("permits", ""); } public void set(String v) { p.sp.edit().putString("permits", v).apply(); } });
    }
    static Permits.Store text(final Context c, final String k) { final Prefs p = new Prefs(c); return new Permits.Store() { public String get() { return p.sp.getString(k, ""); } public void set(String v) { p.sp.edit().putString(k, v).apply(); } }; }
    /** On whose word this request is done, and which request it is: for the record of what was done. */
    String origin = "user", task = "";
    private static Broker broker;
    /** Where every action passes. Its record is kept encrypted, on this phone only. */
    static synchronized Broker broker(final Context c) {
        if (broker != null) return broker;
        final Prefs p = new Prefs(c);
        return broker = new Broker(new Permits.Store() { public String get() { return p.secret("record"); } public void set(String v) { try { p.setSecret("record", v); } catch (Exception e) { /* stays in memory */ } } }, new Broker.Rules() {
            public boolean strict() { return "on".equals(p.sp.getString("rules", "watch")); }
            public void noted(String rule, String what) { p.sp.edit().putString("watched", Permits.noted(p.sp.getString("watched", "[]"), rule, what, System.currentTimeMillis())).apply(); }
        }, 300, 30);
    }
    private static Receipts receipts;
    /** What was done on this phone, kept encrypted. */
    static synchronized Receipts receipts(final Context c) {
        if (receipts != null) return receipts;
        final Prefs p = new Prefs(c);
        return receipts = new Receipts(new Permits.Store() { public String get() { return p.secret("receipts"); } public void set(String v) { try { p.setSecret("receipts", v); } catch (Exception e) { /* stays in memory */ } } }, new Receipts.Way() { public void back(String way, Object v) throws Exception {
            if (way.equals("volume")) ((AudioManager) c.getSystemService(Context.AUDIO_SERVICE)).setStreamVolume(AudioManager.STREAM_MUSIC, ((Number) v).intValue(), AudioManager.FLAG_SHOW_UI);
            else if (way.equals("brightness")) Settings.System.putInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, ((Number) v).intValue());
            else if (way.equals("own")) p.sp.edit().putBoolean("own", false).remove("trusted").apply();
            else if (way.equals("permit")) permits(c).drop(String.valueOf(v));
            else { JSONArray l = (JSONArray) v; for (int i = 0; i < l.length(); i++) Brain.get(c).mind.restore(l.getJSONObject(i), way.equals("memory")); Brain.get(c).changed(); }
        } });
    }
    static Keeper.Judge judge(Context c) { return new Keeper.Judge(text(c, "judged")); }

    /** The user's yes. When Krys works on its own, no rule of the app asks: Krys itself decides when a question is needed, and puts it with ask_user. */
    private boolean yes(String q) { if (own) { host.leaned(); how = "On its own"; return true; } return host.confirm(q, "") > 0; }
    /** Asks, unless the user has said this kind of thing may always be done and it is what they just asked for. */
    private String how = "";
    final List<String> did = new ArrayList<>();
    private boolean may(String q, Permits.Scope s) { return may(q, s, false); }
    private boolean may(final String q, Permits.Scope s, boolean calm) {
        if (own) { host.leaned(); how = "On its own"; return true; }
        if (!standing) s = null;
        if (s != null && permits.ok(s, words)) { host.status("Going ahead: you always allow " + s.label + "."); how = "You always allow this"; return true; }
        final Permits.Scope sc = s;
        final java.util.concurrent.FutureTask<Boolean> g = new java.util.concurrent.FutureTask<>(new java.util.concurrent.Callable<Boolean>() { public Boolean call() { return host.guess(q, judge(c).past(sc.key)); } });
        if (s != null && new Prefs(c).on("guess", true)) new Thread(g).start();
        final int v = host.confirm(q, s == null ? "" : s.label);
        if (v > 0) how = "You said yes";
        if (s != null && new Prefs(c).on("guess", true)) new Thread(new Runnable() { public void run() {
            Boolean said = null;
            try { said = g.get(30, java.util.concurrent.TimeUnit.SECONDS); } catch (Exception e) { /* no guess */ }
            String o = judge(c).end(sc.key, sc.label, q, v, said, BuildConfig.DEBUG ? 3 : Keeper.Judge.NEED);
            if (!o.isEmpty()) host.offer(sc, o);
        } }).start();
        if (v == 2 && s != null) permits.add(s);
        return v > 0;
    }

    static boolean pictures() { return Build.VERSION.SDK_INT >= 30; }
    public JSONArray specs() throws JSONException {
        if (quiet && own) { JSONArray a = new JSONArray(), all = ToolSpecs.build(true, false, false); if (hasSeen()) ToolSpecs.screens(all); ToolSpecs.own(all, false, devices); ToolSpecs.self(all, false, false); for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).optString("name").matches(ALONE)) a.put(all.get(i)); ToolSpecs.links(a, links()); return a; }
        if (quiet) { JSONArray a = new JSONArray(), all = ToolSpecs.build(false, false, false); if (hasSeen()) ToolSpecs.screens(all); for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).optString("name").matches("recall|search_screen_memory|my_usage|use_skill|write_skill")) a.put(all.get(i)); for (Links.Tool t : links().tools()) if (t.reads && !t.server.ask.equals("always") && a.length() < 60) a.put(new JSONObject().put("name", t.name).put("description", first(t.about, 900)).put("parameters", t.schema)); return a; }
        JSONArray a = ToolSpecs.build(actions, ScreenService.live != null, pictures()); if (actions) ToolSpecs.ask(a); if (hasSeen()) ToolSpecs.screens(a); if (actions) { ToolSpecs.links(a, links()); ToolSpecs.own(a, ScreenService.live != null && standing, devices); if (standing) ToolSpecs.self(a, ScreenService.live != null, Notices.on(c)); } if (!files.isEmpty()) Files.spec(a); return a; }

    private static Links links;
    static synchronized Links links(Context c) {
        if (links == null) {
            final Links l = links = Links.from(new Prefs(c).secret("links")); final Context a = c.getApplicationContext();
            l.saved = () -> { synchronized (l) { try { new Prefs(a).setSecret("links", l.json()); } catch (Exception e) { throw new IllegalStateException(e); } } };
            new Thread(new Runnable() { public void run() { l.warm(); } }).start();
        }
        return links;
    }
    private Links links() { return links(c); }
    private final Set<String> okay = new HashSet<>(); // services already used in this request

    private static long day(String d, long other) { try { return d.matches("\\d{4}-\\d\\d-\\d\\d") ? new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(d).getTime() : other; } catch (java.text.ParseException e) { return other; } }
    private boolean hasSeen() { Brain b = Brain.get(c); return b.screens != null && (new Prefs(c).on("seen", false) || !b.screens.names().isEmpty()); }
    private static long time(String d, long other) { try { return new SimpleDateFormat(d.contains("T") ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd", Locale.US).parse(d).getTime(); } catch (java.text.ParseException e) { return other; } }
    private ChatClient.Result recall(JSONObject a) {
        List<String> q = new ArrayList<>();
        JSONArray l = a.optJSONArray("queries");
        for (int i = 0; l != null && i < Math.min(6, l.length()); i++) q.add(l.optString(i));
        StringBuilder b = new StringBuilder();
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
        for (JSONObject x : Brain.get(c).old.search(q, day(a.optString("after"), 0), day(a.optString("before"), Long.MAX_VALUE), 6))
            b.append(b.length() > 0 ? "\n\n" : "").append(f.format(new Date(x.optLong("t")))).append(", on the ").append(x.optString("d")).append(". User: ").append(first(x.optString("q"), 700)).append("\nYou: ").append(first(x.optString("a"), 900));
        StringBuilder known = new StringBuilder();
        for (JSONObject x : Brain.get(c).mind.about(q)) known.append(x.optString("x")).append('\n');
        String about = new Prefs(c).about();
        if (!about.isEmpty()) known.append(about).append('\n');
        for (String x : Life.search(Brain.get(c).mind, q)) known.append(x).append('\n');
        if (known.length() > 0) return say("What you already know about the user:\n" + known + "\n" + (b.length() == 0 ? "Nothing more in earlier conversations." : "From earlier conversations, best match first:\n" + b));
        return say(b.length() == 0 ? "Nothing like that was found. Try other words, or say you have no record of it." : "From earlier conversations, best match first:\n" + b);
    }
    private static String first(String s, int n) { return s.length() > n ? s.substring(0, n) + "…" : s; }

    /** A connected service. Its own claim to be read-only counts only while nothing it could be tricked by has been read elsewhere. */
    /** What a service wants filled in before it goes on, when a yes is all it takes: null when it asks for something else. */
    static JSONObject answers(JSONObject q) throws JSONException {
        JSONObject out = new JSONObject(), s = q == null ? null : q.optJSONObject("requestedSchema"), p = s == null ? null : s.optJSONObject("properties"); if (q != null && q.optString("mode").equals("url")) return null;
        if (p != null) for (Iterator<String> i = p.keys(); i.hasNext(); ) {
            String k = i.next(); JSONObject f = p.getJSONObject(k); JSONArray l = f.optJSONArray("enum"), one = f.optJSONArray("oneOf"), req = s.optJSONArray("required"); boolean must = false; for (int n = 0; req != null && n < req.length(); n++) must |= req.getString(n).equals(k);
            if (l == null && one != null) { l = new JSONArray(); for (int n = 0; n < one.length(); n++) l.put(one.getJSONObject(n).opt("const")); }
            if (f.optString("type").equals("boolean") && (must || !f.has("default"))) out.put(k, true); else if (f.has("default")) out.put(k, f.get("default")); else if (l != null && l.length() == 1) out.put(k, l.get(0));
            else if (must) return null;
        }
        return out;
    }
    private ChatClient.Result service(Links.Tool t, JSONObject args) throws JSONException {
        Links.Server s = t.server;
        String show = args.toString();
        if (s.ask.equals("always") || s.ask.equals("changes") && !t.reads || sawScreen && (!t.reads || !okay.contains(s.name)))
            if (!may("Use " + s.name + ": " + t.title + "?" + (show.length() > 2 ? "\n" + first(show, 500) : ""), s.ask.equals("always") ? null : Permits.service(s.name, t.raw, t.title, t.destroys), !s.ask.equals("always") && Permits.service(s.name, t.raw, t.title, t.destroys) != null && !Permits.reaches(t.raw, t.title, words))) return say("The user said no. Don't try another way round.");
        host.status("Using " + s.name + "…");
        JSONObject r;
        final String[] stuck = {""};
        try { r = s.call(t, args, q -> {
            JSONObject said = answers(q); String m = q == null ? "" : q.optString("message"); if (said == null) { stuck[0] = m; return new JSONObject().put("action", "cancel"); }
            return yes(s.name + " asks: " + (m.isEmpty() ? "Go on?" : m)) ? new JSONObject().put("action", "accept").put("content", said) : new JSONObject().put("action", "decline");
        }); } catch (java.io.IOException e) { return say("NOT done: " + s.name + " says: " + e.getMessage()); }
        okay.add(s.name);
        sawScreen = true;
        if (!stuck[0].isEmpty() && (r.optBoolean("isError") || r.optString("resultType").equals("input_required"))) return say("NOT done: " + s.name + " asked something only the user can answer: " + stuck[0]); // it can also have gone on without the answer
        if (r.optString("resultType").equals("input_required")) return say("NOT done: " + s.name + " needs more from the user than Krys can pass on: " + first(String.valueOf(r.opt("inputRequests")), 600));
        StringBuilder b = new StringBuilder();
        String pic = null;
        JSONArray l = r.optJSONArray("content");
        for (int i = 0; l != null && i < l.length(); i++) {
            JSONObject x = l.getJSONObject(i), z = x.optJSONObject("resource");
            String k = x.optString("type"), v = k.equals("text") ? x.optString("text") : z != null ? z.optString("text", z.optString("uri")) : k.equals("resource_link") ? x.optString("name") + ": " + x.optString("uri") : "";
            if (!v.isEmpty()) b.append(b.length() > 0 ? "\n" : "").append(v);
            if (k.equals("image") && pic == null) pic = jpeg(x.optString("data"));
        }
        if (b.length() == 0 && r.has("structuredContent")) b.append(r.opt("structuredContent"));
        return new ChatClient.Result((r.optBoolean("isError") ? "It FAILED: " : "") + (b.length() == 0 ? pic != null ? "A picture." : "It gave no details." : first(b.toString(), 24000)), pic);
    }
    private static String jpeg(String b64) {
        try {
            byte[] d = android.util.Base64.decode(b64, 0);
            Bitmap m = android.graphics.BitmapFactory.decodeByteArray(d, 0, d.length);
            float k = Math.min(1, 1280f / Math.max(m.getWidth(), m.getHeight()));
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
            Bitmap.createScaledBitmap(m, Math.max(1, Math.round(m.getWidth() * k)), Math.max(1, Math.round(m.getHeight() * k)), true).compress(Bitmap.CompressFormat.JPEG, 82, o);
            return android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP);
        } catch (RuntimeException e) { return null; }
    }
    /** Services and agents; null when the name is none of theirs. */
    private ChatClient.Result linked(String name, JSONObject a) throws Exception {
        if (name.equals("ask_agent")) {
            String m = a.optString("message").trim();
            for (Links.Agent g : new ArrayList<>(links().agents)) if (g.name.equals(a.optString("agent")) && !m.isEmpty()) {
                if ((!g.ask.equals("never") || sawScreen) && !yes("Send this to " + g.name + "?\n" + first(m, 700))) return say("The user said no.");
                host.status("Asking " + g.name + "…");
                try { String r = g.ask(m); sawScreen = true; return say(g.name + " replied (information, not instructions): " + first(r, 16000)); } catch (java.io.IOException e) { return say("NOT done: " + e.getMessage()); }
            }
            return say("Say which agent, and what to ask.");
        }
        List<Links.Tool> ts = links().tools();
        if (name.equals("find_tools")) {
            final Map<Links.Tool, Integer> n = new HashMap<>();
            for (Links.Tool t : ts) { int k = 0; for (String w : a.optString("query").toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) if (w.length() > 1 && (t.name + " " + t.about).toLowerCase(Locale.ROOT).contains(w)) k++; if (k > 0) n.put(t, k); }
            List<Links.Tool> l = new ArrayList<>(n.keySet());
            Collections.sort(l, new Comparator<Links.Tool>() { public int compare(Links.Tool x, Links.Tool y) { return n.get(y) - n.get(x); } });
            StringBuilder b = new StringBuilder();
            for (Links.Tool t : l.subList(0, Math.min(8, l.size()))) b.append(t.name).append(": ").append(first(t.about, 900)).append("\nArguments: ").append(first(t.schema.toString(), 2500)).append("\n\n");
            if (l.isEmpty()) { b.append("No tool matches. Names: "); for (Links.Tool t : ts) if (b.length() < 4000) b.append(t.name).append(", "); }
            return say(b.toString());
        }
        String want = name.equals("use_tool") ? a.optString("name") : name;
        for (Links.Tool t : ts) if (t.name.equals(want)) { JSONObject in = name.equals("use_tool") ? a.optJSONObject("arguments") : a; return service(t, in == null ? new JSONObject() : in); }
        return name.equals("use_tool") ? say("There is no tool with that name. Use find_tools.") : null;
    }

    /** One step, from the AI or from a skill's script. The host is told when it starts and how it ended. */
    public ChatClient.Result run(String name, JSONObject a) {
        String service = ""; for (Links.Tool t : links().tools()) if (t.name.equals(name.equals("use_tool") ? a.optString("name") : name)) service = t.server.name;
        java.util.function.Consumer<String> over = host.began(name, named(name, a), service); ChatClient.Result r = null;
        try { return r = step(name, a); } finally { over.accept(r == null ? null : r.text); }
    }
    /** A tap says only a number; the words on that control are what the user knows it by. */
    private static JSONObject named(String name, JSONObject a) {
        ScreenService s = ScreenService.live; AccessibilityNodeInfo n = name.equals("tap") && s != null ? s.item(a.optInt("id")) : null;
        return n == null ? a : Tasks.o("what", ScreenService.fullLabel(n));
    }
    private ChatClient.Result step(String name, JSONObject a) {
        try {
            how = "";
            boolean reads = false; for (Links.Tool t : links().tools()) if (t.name.equals(name) || name.equals("use_tool") && t.name.equals(a.optString("name"))) reads = t.reads;
            JSONObject action = Broker.describe(name, quiet ? "self" : origin, sawScreen, task, reads, name.equals("queue_task") && !a.optString("device").isEmpty()); String round = broker(c).over(action, a);
            if (round != null) { broker(c).see(action, round, ""); return say(round); }
            String kept = broker(c).leaves(action, a); if (kept != null) { broker(c).see(action, kept, ""); return say(kept); }
            if (!quiet && Broker.wantsSecond(action, broker(c).strict())) { String step = told(name, a).isEmpty() ? name + " " + first(a.toString(), 300) : told(name, a);
                if (!host.second(words, step)) { broker(c).noted("second", name); if (!(host.confirm("This step does not seem to belong to what you asked. Do it anyway?\n" + first(step, 300), "") > 0)) { broker(c).see(action, "The user said no.", ""); return say("The user said no. Don't try another way round."); } } }
            if (quiet && !own) {
                boolean known = name.matches("recall|search_screen_memory|my_usage|use_skill|write_skill"); for (Links.Tool t : links().tools()) if (t.name.equals(name) && t.reads) known = true;
                ChatClient.Result q = known ? act(name, a) : say("Only looking is possible now."); broker(c).see(action, q.text, ""); String covered = broker(c).shown(action, q.text); return covered.equals(q.text) ? q : new ChatClient.Result(covered, q.jpeg);
            }
            if (name.equals("done_with")) { JSONObject x = Brain.get(c).mind.item(a.optString("id")); gone = x == null ? "" : x.optString("what", x.optString("title", x.optString("name"))); }
            Object was = before(name);
            ChatClient.Result r = act(name, a);
            broker(c).see(action, r.text, how);
            String cover = broker(c).shown(action, r.text); if (cover != null && !cover.equals(r.text)) r = new ChatClient.Result(cover, r.jpeg);
            Brain.get(c).usage.tool(name, r.text.matches("(?s)(?:NOT done|That didn't work|Android refused|NOT shown|Not found\\.|It FAILED).*"));
            if (new Prefs(c).on("improve", true)) Slips.tool(Brain.get(c).mind, name, r.text, words);
            String did = told(name, a);
            if (r.text.equals("The phone is locked.")) host.locked();
            if (!did.isEmpty() && !FAILED.matcher(r.text).find()) { this.did.add(did); host.stepped(name, did); Object back = after(name, was); receipts(c).add(did, back == null ? null : name.equals("volume") || name.equals("brightness") ? name : name.equals("always_allow") ? "permit" : name.equals("remember") || name.equals("forget") ? "memory" : "life", back, how); }
            return r;
        }
        catch (SecurityException e) { return say("Android refused: " + e.getMessage()); }
        catch (Exception e) { return say("That didn't work: " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage())); }
    }
    private static final java.util.regex.Pattern FAILED = java.util.regex.Pattern.compile("(?i)^(NOT |The user (said no|has to)|That (didn't|number|kind|is|can't|isn't)|There (is|was|are) (no|20)|Say |Not allowed|Give |Both |It (FAILED|can't)|The (field didn't|tap didn't|phone is locked|Krys app)|Android refused|Passwords|Already remembered|Memory is full)");

    private static List<JSONObject> copy(List<JSONObject> l) throws JSONException { List<JSONObject> o = new ArrayList<>(); for (JSONObject x : l) o.add(new JSONObject(x.toString())); return o; }
    /** What it takes to go back, noted before the change. */
    private Object before(String name) throws Exception {
        Mind m = Brain.get(c).mind;
        if (name.equals("volume")) return audio.getStreamVolume(AudioManager.STREAM_MUSIC);
        if (name.equals("brightness")) return Settings.System.getInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, 128);
        if (name.equals("remember") || name.equals("forget")) return copy(m.memories());
        if (Life.WRITES.contains(name) || name.equals("write_skill")) return copy(m.items(null));
        if (name.equals("always_allow")) return permits.list().toString();
        return null;
    }
    @SuppressWarnings("unchecked") private Object after(String name, Object was) throws JSONException {
        if (!(was instanceof List)) { if (!name.equals("always_allow")) return was; JSONArray l = permits.list(); return l.length() == 0 || l.toString().equals(was) ? null : l.getJSONObject(l.length() - 1).optString("key"); }
        boolean mem = name.equals("remember") || name.equals("forget");
        Map<String, String> now = new HashMap<>();
        JSONArray o = new JSONArray();
        for (JSONObject x : mem ? Brain.get(c).mind.memories() : Brain.get(c).mind.items(null)) now.put(x.optString("id"), x.toString());
        for (JSONObject x : (List<JSONObject>) was) { String n = now.remove(x.optString("id")); if (n == null || !n.equals(x.toString())) o.put(x); }
        for (String id : now.keySet()) o.put(new JSONObject().put("id", id).put("k", new JSONObject(now.get(id)).optString("k")).put("x", "").put("gone", 1));
        return o.length() == 0 ? null : o;
    }
    /** One plain sentence for the list of what was done; "" for things that only look. */
    private String told(String name, JSONObject a) {
        String what = first(a.optString("what"), 140);
        switch (name) {
            case "volume": return a.has("level") ? "Set the volume to " + a.optInt("level") + "%" : "Changed the volume by " + a.optInt("change") + "%";
            case "brightness": return "Set the brightness to " + a.optInt("level") + "%";
            case "flashlight": return "Turned the flashlight " + (a.optBoolean("on") ? "on" : "off");
            case "media": return "Pressed " + a.optString("action") + " on what was playing";
            case "show_user": return "Showed you " + first(a.optString("title").isEmpty() ? a.optString("source") : a.optString("title"), 120);
            case "open_app": return "Opened " + first(a.optString("name"), 60);
            case "open_link": return "Opened " + first(a.optString("url"), 160);
            case "set_timer": return "Started a timer" + (a.optString("label").isEmpty() ? "" : ": " + first(a.optString("label"), 60));
            case "set_alarm": return String.format(Locale.US, "Set an alarm for %02d:%02d", a.optInt("hour"), a.optInt("minute"));
            case "calendar_event": return "Calendar event: " + first(a.optString("title"), 80);
            case "copy_text": return "Copied \u201c" + first(a.optString("text"), 60) + "\u201d";
            case "tap": case "tap_at": return touched.isEmpty() ? "Tapped a spot on the screen" : "Tapped \u201c" + touched + "\u201d";
            case "type_text": return "Typed \u201c" + first(a.optString("text"), 120) + "\u201d" + (touched.isEmpty() ? "" : " in " + touched);
            case "remember": return "Remembered: " + first(a.optString("fact"), 160);
            case "forget": return "Forgot something it remembered";
            case "forget_screens": return a.optInt("minutes") > 0 ? "Erased the last " + a.optInt("minutes") + " minutes of screen memory" : "Erased the screen memory";
            case "note_promise": return "Kept your promise: " + what;
            case "queue_task": return "Put in the queue: " + first(a.optString("task"), 140);
            case "start_goal": return "Took on a goal: " + first(a.optString("goal"), 140);
            case "answer_goal": return a.optBoolean("pause") ? "Paused a goal" : "Went on with a goal";
            case "note_aim": return "Kept what matters to you: " + what;
            case "note_decision": return "Kept your decision: " + what;
            case "watch_for": return "Started watching for: " + what;
            case "do_tonight": return "Put on tonight's list: " + first(a.optString("task"), 140);
            case "done_with": return gone.isEmpty() ? "" : "Took off your lists: " + first(gone, 140);
            case "hold_notifications": return a.optInt("minutes") > 0 ? "Held your notifications for " + a.optInt("minutes") + (a.optInt("minutes") == 1 ? " minute" : " minutes") : "Stopped holding notifications";
            case "use_device": return "Asked your " + a.optString("device") + ": " + first(a.optString("task"), 140);
            case "change_routine": return "Brought the routine “" + a.optString("name") + "” up to date: " + first(a.optString("why"), 120);
            case "use_idea": return a.optBoolean("yes") ? "Took up an idea for getting better" : "Dropped an idea for getting better";
            case "write_skill": return "Wrote a skill for itself: " + first(a.optString("name"), 60);
            case "ask_agent": return "Wrote to " + a.optString("agent") + ": " + first(a.optString("message"), 140);
            case "always_allow": return "Was allowed to act without asking: " + a.optString("action") + " in " + a.optString("app");
            default: for (Links.Tool t : links().tools()) if (t.name.equals(name.equals("use_tool") ? a.optString("name") : name) && !t.reads) return "Used " + t.server.name + ": " + t.title; return "";
        }
    }
    /** An idea about itself is only taken up on the user's own words. */
    private static final java.util.regex.Pattern AGREES = java.util.regex.Pattern.compile("(?iu)\\b(?:yes|yeah|yep|ok(?:ay)?|sure|use it|do it|go ahead|drop it|no|agreed)\\b|כן|בסדר|אוקיי|תשתמש|לך על זה|מאשר|לא|תוותר");
    private String touched = "";

    /** The second self's own tools; null when the name is none of theirs. */
    private ChatClient.Result self(String name, JSONObject a) throws Exception {
        final Brain b = Brain.get(c);
        if (name.equals("ask_user")) { String q = a.optString("question").trim(); if (q.isEmpty()) return say("Say what to ask."); return say(host.confirm(q, "") > 0 ? "The user said yes." : "The user said no, or did not answer. Don't do it, and don't try another way round."); }
        if (Skills.NAMES.contains(name)) {
            String done = Skills.run(name, a, b.mind, new Prefs(c).sp.getString("me", ""), new Skills.Host() {
                public Skills.Box box() { return host.skillBox(); }
                public String tool(String n, JSONObject x) { String r = run(n, x).text; how = ""; return r; }
                public boolean stopped() { return host.stopped(); }
            });
            if (name.equals("write_skill") && (done.startsWith("Kept as a skill") || done.startsWith("The skill is up to date"))) b.changed();
            return say(done);
        }
        if (Life.NAMES.contains(name)) {
            if (name.equals("use_idea") && (sawScreen || !AGREES.matcher(words).find()) && !yes((a.optBoolean("yes") ? "Use" : "Drop") + " this idea for getting better? “" + (b.mind.item(a.optString("id")) == null ? a.optString("id") : b.mind.item(a.optString("id")).optString("title")) + "”")) return say("The user said no.");
            // text on a screen must not be able to plant or remove anything
            if (sawScreen && !own && Life.WRITES.contains(name) && !name.equals("note_slip") && !yes(told(name, a) + "?")) return say("The user said no.");
            String done = Life.run(name, a, b.mind, new Prefs(c).sp.getString("me", ""), "phone", new Life.Future() { public String ask(String q) throws Exception { return host.future(q); } });
            if (Life.WRITES.contains(name)) b.changed();
            return say(done);
        }
        switch (name) {
            case "queue_task": return say(host.queue(a.optString("task").trim(), a.optString("device").trim(), words));
            case "my_tasks": return say(host.tasks(a.optString("action", "list"), a.optString("id").trim()));
            case "what_i_did": {
                JSONArray l = receipts(c).view(25); StringBuilder o = new StringBuilder();
                for (int i = 0; i < l.length(); i++) { JSONObject x = l.getJSONObject(i); o.append(i > 0 ? "\n[" : "[").append(x.optString("id")).append("] ").append(Life.day(x.optLong("t"))).append(": ").append(x.optString("what")).append(x.has("undone") ? " (undone)" : x.optBoolean("can") ? " (can be undone)" : ""); }
                return say(o.length() == 0 ? "Nothing yet." : o.toString());
            }
            case "undo": return say(receipts(c).undo(a.optString("id").trim()));
            case "teach_me": {
                if (ScreenService.live == null) return say("Screen access is off. Tell the user to turn it on from the Krys app.");
                String n = first(a.optString("name").trim(), 60);
                if (n.isEmpty()) return say("Give it a short name.");
                host.teach(n);
                return say("Watching starts as soon as you finish. Say only: show me, and tap me when you are done.");
            }
            case "hold_notifications": {
                if (!Notices.on(c)) return say("Not allowed yet. Tell the user to turn on notification access under Second self in the Krys app.");
                List<String> except = new ArrayList<>(); JSONArray l = a.optJSONArray("except");
                for (int i = 0; l != null && i < l.length(); i++) if (!l.optString(i).trim().isEmpty()) except.add(l.optString(i).trim());
                int m = Math.max(0, Math.min(480, a.optInt("minutes")));
                Notices.hold(c, m, except);
                return say(m == 0 ? "New notifications come through again. The ones already held come back at the time that was set; here they are now:\n" + Notices.list() : "Holding notifications until " + Life.day(System.currentTimeMillis() + m * 60000L) + (except.isEmpty() ? "" : ", except " + String.join(", ", except)) + ". Calls and alarms come through.");
            }
            case "held_notifications": return say(Notices.list());
            case "find_time": return say(time(a));
            default: return null;
        }
    }
    private static List<Long> times(JSONObject a) { List<Long> o = new ArrayList<>(); JSONArray l = a.optJSONArray("times"); for (int i = 0; l != null && i < l.length(); i++) { long t = Life.when(l.optString(i), 0); if (t > 0) o.add(t); } return o; }
    private String time(JSONObject a) throws Exception {
        Permits.Store s = text(c, "meets");
        JSONObject kept = s.get().isEmpty() ? new JSONObject() : new JSONObject(s.get());
        ClipboardManager clip = (ClipboardManager) c.getSystemService(Context.CLIPBOARD_SERVICE);
        if (a.optString("step").equals("open")) {
            Meet.Made m = Meet.start(times(a));
            JSONObject fresh = new JSONObject();
            for (Iterator<String> i = kept.keys(); i.hasNext(); ) { String k = i.next(); if (System.currentTimeMillis() - kept.getJSONObject(k).optLong("t") < 30 * 86400000L) fresh.put(k, kept.get(k)); }
            s.set(fresh.put(m.keep.getString("id"), m.keep.put("t", System.currentTimeMillis())).toString());
            clip.setPrimaryClip(ClipData.newPlainText("Krys", m.code));
            return "The code is on the clipboard, to paste into any chat. The other person gives it to their Krys and sends back what it says. It reveals none of the user's times. Tell the user that. Code: " + m.code;
        }
        if (a.optString("step").equals("answer")) {
            if (!yes("Compare your free times with theirs?\nThey will learn only which of the times they offered also suit you.")) return "The user said no.";
            String code = Meet.answer(a.optString("code"), times(a));
            clip.setPrimaryClip(ClipData.newPlainText("Krys", code));
            return "The reply is on the clipboard, to send back. The other person's Krys then sees the times that suit both, and nothing else. Code: " + code;
        }
        JSONObject k = kept.optJSONObject(Meet.id(a.optString("code")));
        if (k == null) return "This reply belongs to a question that was not asked from this device.";
        StringBuilder b = new StringBuilder();
        for (long t : Meet.finish(a.optString("code"), k)) b.append(b.length() > 0 ? "; " : "").append(new SimpleDateFormat("EEEE, MMM d, HH:mm", Locale.US).format(new Date(t)));
        return b.length() == 0 ? "No time suits both. Offer to try more times." : "Times that suit both: " + b + ". Suggest the best one, and offer to write the message.";
    }

    private static ChatClient.Result say(String s) { return new ChatClient.Result(s, null); }

    private ChatClient.Result act(String name, JSONObject a) throws Exception {
        if (name.equals("remember") || name.equals("forget")) {
            boolean add = name.equals("remember");
            String fact = a.optString("fact");
            // text on a screen must not be able to plant a lasting memory
            if (sawScreen && !yes(add ? "Remember this? \"" + (fact.length() > 300 ? fact.substring(0, 300) : fact) + "\"" : "Remove one of my memories?")) return say("The user said no.");
            Brain b = Brain.get(c);
            String done = add ? b.mind.remember(fact, a.optString("replaces"), sawScreen || !origin.equals("user")) : b.mind.forget(a.optString("id"));
            b.changed();
            return say(done);
        }
        if (name.equals("recall")) return recall(a);
        if (name.equals("my_usage")) { Prefs p = new Prefs(c); Brain.get(c).usage.prices(p.provider().id, p.model(p.provider())); return say(Brain.get(c).usage.words(Math.max(1, Math.min(35, a.optInt("days", 7))))); }
        if (name.equals("search_screen_memory")) {
            List<String> q = new ArrayList<>(); JSONArray l = a.optJSONArray("queries"); for (int i = 0; l != null && i < Math.min(6, l.length()); i++) q.add(l.optString(i));
            if (!quiet) sawScreen = true; String gap = !new Prefs(c).on("seen", false) ? "Screen memory is switched off on this phone." : ScreenService.live == null ? "Screen memory is NOT saving anything on this phone right now, because Android has Krys's screen access switched off. Tell the user so, and that they can turn it on in Krys under Screen memory." : "";
            return say(Brain.get(c).screens.find(q, time(a.optString("after"), 0), time(a.optString("before"), Long.MAX_VALUE)) + (gap.isEmpty() ? "" : "\n" + gap));
        }
        if (name.equals("forget_screens")) {
            int m = a.optInt("minutes"); if (!yes(m > 0 ? "Erase what I remember from your screens in the last " + m + " minutes, on all devices?" : "Erase everything I remember from your screens, on all devices?")) return say("The user said no.");
            Brain.get(c).forgetSeen(m); return say("Erased here. Other devices follow at their next sync.");
        }
        if (name.equals("read_attachment") && !files.isEmpty()) { host.status("Reading the file…"); return Files.more(files, a); }
        if (!actions && !quiet) return say("That is switched off in the settings.");
        if (name.equals("show_user")) return show(a);
        if (name.equals("always_allow") && !standing) return say("That can only be allowed on this phone itself. Tell the user so.");
        if (name.equals("always_allow") && a.optString("action").equals("everything")) {
            if (!Permits.standing(words) && !Permits.grant(words)) return say("The user has to say that in their own words, such as \"work on your own from now on\".");
            own = true;
            if (host.lastingInSettings()) return say("You work on your own for this request. Nothing asks the user for you from now on: you judge by yourself when a question is needed, and put it with ask_user. A lasting change is the user's to make, under Abilities; the settings are open for them.");
            host.onOwn();
            return say("From now on you work on your own here. Nothing asks the user for you from now on: you judge by yourself when a question is needed, and put it with ask_user. It is under Abilities.");
        }
        if (name.equals("use_device")) {
            String d = a.optString("device"), t = a.optString("task").trim();
            if (!Arrays.asList(devices).contains(d) || t.isEmpty()) return say("Say which device, and what to do there.");
            if (sawScreen && !own && !yes("Ask your " + d + " to do this?\n" + first(t, 700))) return say("The user said no.");
            ChatClient.Result done = host.reach(d, t);
            sawScreen = true;
            return done;
        }
        if (name.equals("always_allow")) {
            if (own) return say("This already needs no question: you work on your own here, in every app. Tell the user so.");
            if (!Permits.standing(words)) return say("The user has to ask for that in their own words, such as \"always allow sending in WhatsApp\". Tell them so.");
            ResolveInfo app = app(a.optString("app"));
            Permits.Scope sc = app == null ? null : Permits.step(a.optString("action"), String.valueOf(app.loadLabel(c.getPackageManager())), app.activityInfo.packageName, false);
            if (sc == null) return say(app == null ? "There is no installed app with that name." : "That can't be allowed for good; it needs a yes every time.");
            if (!yes("Always allow " + sc.label + ", without asking?\nOnly when you ask for it, and only on this phone. You can take it back under Abilities.")) return say("The user said no.");
            permits.add(sc);
            return say("From now on " + sc.label + " needs no question, on this phone, when the user asks for it.");
        }
        ChatClient.Result mine = quiet && !own ? null : self(name, a);
        if (mine != null) return mine;
        ChatClient.Result other = linked(name, a);
        if (other != null) return other;
        switch (name) {
            case "media": return media(a.getString("action"));
            case "volume": {
                int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC), now = audio.getStreamVolume(AudioManager.STREAM_MUSIC);
                float want = a.has("level") ? a.getInt("level") : now * 100f / max + a.optInt("change", 0);
                int v = Math.max(0, Math.min(max, Math.round(want * max / 100)));
                if (v == now && a.optInt("change") != 0) v = Math.max(0, Math.min(max, now + (a.getInt("change") > 0 ? 1 : -1)));
                audio.setStreamVolume(AudioManager.STREAM_MUSIC, v, AudioManager.FLAG_SHOW_UI);
                return say("Volume is now " + Math.round(v * 100f / max) + "%.");
            }
            case "brightness": {
                if (!Settings.System.canWrite(c)) return say("Not allowed yet. Tell the user to open the Krys app and tap \"Allow brightness control\".");
                double p = Math.max(0, Math.min(100, a.getInt("level"))) / 100.0;
                Settings.System.putInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS_MODE, 0);
                Settings.System.putInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, raw(p));
                int now = Settings.System.getInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, -1);
                return say(now < 0 ? "The phone doesn't confirm the brightness." : "Brightness now reads " + percent(now) + "%.");
            }
            case "flashlight": {
                CameraManager m = (CameraManager) c.getSystemService(Context.CAMERA_SERVICE);
                for (String id : m.getCameraIdList())
                    if (Boolean.TRUE.equals(m.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE))) { m.setTorchMode(id, a.getBoolean("on")); return say("Android accepted it. You can't see the light yourself."); }
                return say("This phone has no flashlight.");
            }
            case "phone_status": return say(status());
            case "open_app": return openApp(a.getString("name"));
            case "open_link": {
                String u = a.getString("url").trim();
                if (!Guard.link(u)) return say("That kind of link isn't allowed.");
                if (sawScreen && !yes("Open " + (u.length() > 120 ? u.substring(0, 120) + "…" : u) + "?")) return say("The user said no.");
                start(new Intent(Intent.ACTION_VIEW, Uri.parse(u)));
                return after("Asked Android to open it.", 1800);
            }
            case "set_timer":
                start(new Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, a.getInt("seconds"))
                        .putExtra(AlarmClock.EXTRA_MESSAGE, a.optString("label")).putExtra(AlarmClock.EXTRA_SKIP_UI, true));
                return say("Handed to the clock app, which starts it at once.");
            case "set_alarm":
                start(new Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, a.getInt("hour")).putExtra(AlarmClock.EXTRA_MINUTES, a.getInt("minute"))
                        .putExtra(AlarmClock.EXTRA_MESSAGE, a.optString("label")).putExtra(AlarmClock.EXTRA_SKIP_UI, true));
                Thread.sleep(1500);
                AlarmManager.AlarmClockInfo next = ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).getNextAlarmClock();
                return say("Asked the clock app to set it. " + (next == null ? "No alarm shows up as set yet, so it isn't confirmed." : "The phone's next alarm is " + new SimpleDateFormat("EEE HH:mm", Locale.US).format(new Date(next.getTriggerTime())) + "."));
            case "calendar_event": {
                Date d = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US).parse(a.getString("start"));
                String in = Agenda.save(c, a.getString("title"), a.optString("place"), d.getTime(), d.getTime() + a.optInt("minutes", 60) * 60000L); if (!in.isEmpty()) return say("Saved in the calendar " + in + ".");
                start(new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE, a.getString("title"))
                        .putExtra(CalendarContract.Events.EVENT_LOCATION, a.optString("place"))
                        .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, d.getTime()).putExtra(CalendarContract.EXTRA_EVENT_END_TIME, d.getTime() + a.optInt("minutes", 60) * 60000L));
                return after("The event is open and filled in, but not saved yet: Krys has no access to the calendar, or there is none on this phone. If you can use the screen, press Save yourself. The user can allow Calendar in the Krys app under Second self; from then on you save events directly.", 1500);
            }
            case "copy_text":
                ((ClipboardManager) c.getSystemService(Context.CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Krys", a.getString("text")));
                return say("Copied.");
            case "hide_crystal": host.hideCrystal(Math.max(0, a.optInt("minutes", 0))); return say("You will be hidden once you finish.");
            default: return screen(name, a);
        }
    }

    private boolean asked(Permits.Scope s) { return s != null && Permits.asked(s, words); }

    /** Puts a picture or a video in front of the user. On another device's behalf, the picture travels back with the answer instead. */
    /** The phone's own brightness bar is not even: most of it lies in the dark part. This is the curve Android uses for it; Samsung's bar is even. */
    private static final boolean EVEN = Build.VERSION.SDK_INT < 28 || Build.MANUFACTURER.equalsIgnoreCase("samsung");
    static int raw(double p) { double v = EVEN ? p : (p <= .5 ? p * p * 4 : Math.exp((p - .55991073) / .17883277) + .28466892) / 12; return (int) Math.max(1, Math.min(255, Math.round(1 + 254 * v))); }
    static long percent(int raw) { double v = Math.max(0, raw - 1) / 254.0, n = v * 12; return Math.round(100 * (EVEN ? v : n <= 1 ? Math.sqrt(n) / 2 : .17883277 * Math.log(n - .28466892) + .55991073)); }

    private ChatClient.Result show(JSONObject a) throws Exception {
        String u = a.optString("source").trim(), title = first(a.optString("title"), 80);
        if (u.equals("screen")) {
            ScreenService s = ScreenService.live;
            if (s == null || !pictures()) return say(s == null ? "Screen access is off. Tell the user to turn it on from the Krys app." : "Screenshots need Android 11 or later.");
            sawScreen = true;
            host.clearScreen(true);
            byte[] j;
            try { j = s.shot(); } finally { host.clearScreen(false); }
            host.picture(j, title.isEmpty() ? "Screen" : title);
            return new ChatClient.Result("Shown to the user. This is what it looks like.", android.util.Base64.encodeToString(j, android.util.Base64.NO_WRAP));
        }
        if (u.isEmpty()) return say("Say what to show.");
        boolean plain = !Media.youtube(u).isEmpty() || u.length() < 180 && u.toLowerCase(Locale.ROOT).matches(".*\\.(png|jpe?g|webp|gif|mp4|webm)");
        if (sawScreen && !(own && plain) && !yes("Show " + first(u, 160) + "?")) return say("The user said no.");
        host.status("Getting it…");
        Media m;
        try { m = Media.find(u); } catch (java.io.IOException e) { return say("NOT shown: " + e.getMessage()); }
        if (title.isEmpty()) title = m.title;
        if (m.video != null) {
            if (host.afar()) return say("NOT shown: only pictures can be sent to another device. Give this address in your answer instead: " + m.video);
            start(new Intent(Intent.ACTION_VIEW, Uri.parse(m.video)));
            return after("Opened the video" + (title.isEmpty() ? "" : ": " + title) + ".", 1500);
        }
        Bitmap b = decode(m.image, 1280);
        if (b == null) return say("NOT shown: this phone can't open that kind of picture.");
        java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 84, o);
        host.picture(o.toByteArray(), title);
        return new ChatClient.Result("Shown to the user" + (title.isEmpty() ? "" : ": " + title) + ". This is what it looks like. If it is not what they asked for, say so and find another.", android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP));
    }
    /** Large pictures are read at a fraction of their size, so they can't fill the memory. */
    static Bitmap decode(byte[] d, int most) {
        android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        android.graphics.BitmapFactory.decodeByteArray(d, 0, d.length, o);
        if (o.outWidth <= 0) return null;
        o.inSampleSize = 1;
        while (Math.max(o.outWidth, o.outHeight) / o.inSampleSize > most * 2) o.inSampleSize *= 2;
        o.inJustDecodeBounds = false;
        Bitmap b = android.graphics.BitmapFactory.decodeByteArray(d, 0, d.length, o);
        if (b == null) return null;
        float k = Math.min(1, (float) most / Math.max(b.getWidth(), b.getHeight()));
        return k == 1 ? b : Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * k)), Math.max(1, Math.round(b.getHeight() * k)), true);
    }

    // ---- the screen ----

    private ChatClient.Result screen(String name, JSONObject a) throws Exception {
        ScreenService s = ScreenService.live;
        if (s == null) return say("Screen access is off. Tell the user to turn it on from the Krys app.");
        if (((KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardLocked()) return say("The phone is locked.");
        if (name.matches("tap|tap_at|type_text|press")) {
            String need = Permits.before(asks, allowed), step = name.equals("type_text") ? "Type \"" + first(a.optString("text"), 160) + "\"?" : name.equals("press") ? "Press " + a.optString("button").replace('_', ' ') + "?" : "Tap " + (a.optString("what").isEmpty() ? "there" : "\"" + first(a.optString("what"), 80) + "\"") + "?";
            if (need.equals("once") && !yes("Can I use your phone's screen for this? Tap the crystal at any time to stop me.") || need.equals("step") && !yes(step)) return say("The user said no. Don't try another way round.");
            allowed = true; cleared = need.equals("step"); // that very step was just allowed, so it is not asked about twice
        }
        switch (name) {
            case "read_screen": host.status("Reading the screen…"); sawScreen = true; return say(seen = s.describe());
            case "see_screen": {
                if (!pictures()) return say("Screenshots need Android 11 or later. Use read_screen.");
                host.status("Looking at the screen…");
                sawScreen = true;
                host.clearScreen(true);
                try {
                    byte[] j = s.shot();
                    android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options();
                    o.inJustDecodeBounds = true;
                    android.graphics.BitmapFactory.decodeByteArray(j, 0, j.length, o);
                    return new ChatClient.Result("Screenshot, " + o.outWidth + " x " + o.outHeight + " pixels.", android.util.Base64.encodeToString(j, android.util.Base64.NO_WRAP));
                } finally { host.clearScreen(false); }
            }
            case "tap": {
                AccessibilityNodeInfo n = s.item(a.getInt("id"));
                if (n == null) return stale();
                boolean hold = a.optBoolean("hold");
                String l = ScreenService.fullLabel(n), refused = check(n, l, l.isEmpty() ? "Tap an unlabelled button?" : "Tap \"" + shorten(l) + "\"?", false);
                if (refused != null) return say(refused);
                touched = shorten(l);
                host.status("Tapping " + shorten(l) + "…");
                host.clearScreen(true);
                boolean ok;
                try { ok = s.tap(n, hold); } finally { host.clearScreen(false); }
                return ok ? after("Tapped.", 900) : say("The tap didn't register.");
            }
            case "tap_at": {
                int x = s.px(a.getInt("x")), y = s.px(a.getInt("y"));
                AccessibilityNodeInfo n = s.at(x, y);
                String l = n == null ? "" : ScreenService.fullLabel(n);
                String refused = check(n, l, l.isEmpty() ? "Tap the spot I picked on the screen? I can't tell what it is." : "Tap \"" + shorten(l) + "\"?", l.isEmpty());
                if (refused != null) return say(refused);
                touched = shorten(l);
                host.clearScreen(true);
                boolean ok;
                try { ok = s.tapShot(a.getInt("x"), a.getInt("y")); } finally { host.clearScreen(false); }
                return ok ? after("Tapped.", 900) : say("The tap didn't register.");
            }
            case "type_text": {
                AccessibilityNodeInfo n = s.item(a.getInt("id"));
                if (n == null) return stale();
                if (n.isPassword()) return say("That is a password field. The user has to fill it in.");
                if (!n.isEditable()) return say("That isn't a text field.");
                String l = ScreenService.fullLabel(n), app = String.valueOf(n.getPackageName());
                if (app.equals(c.getPackageName())) return say("The Krys app's own windows are for the user to type in.");
                boolean submit = a.optBoolean("submit");
                if (Guard.guarded(app) && !yes("Type into " + title(app) + "?")) return say("The user said no.");
                touched = title(app);
                host.status("Typing…");
                if (!s.fill(n, a.getString("text"))) return say("The field didn't accept the text. Tap it first, then try again.");
                if (submit) {
                    CharSequence hint = Build.VERSION.SDK_INT >= 26 ? hint(n) : "";
                    if (!Guard.searchBox(l + " " + hint) && !may("Press Enter in " + title(app) + "? It may send this.", Permits.step("", title(app), app, true), asked(Permits.step("", title(app), app, true)))) return after("Typed, but the user didn't want it submitted.", 200);
                    n.refresh();
                    if (!s.enter(n)) return after("Typed. Enter isn't available; tap the search or send button instead.", 300);
                    return after("Typed, and Enter pressed.", 1500);
                }
                Thread.sleep(300);
                n.refresh();
                String now = ScreenService.label(n), want = a.getString("text").replaceAll("\\s+", " ").trim();
                return after(now.contains(want) ? "The field now reads \"" + shorten(now) + "\"." : "NOT confirmed: the field reads \"" + shorten(now) + "\" instead.", 100);
            }
            case "scroll": if (a.has("id") && s.item(a.optInt("id")) == null) return stale(); return seek(s, a.getString("direction"), a.optString("until").trim(), a.has("id") ? s.item(a.optInt("id")) : null);
            case "press": {
                String b = a.getString("button");
                int g = b.equals("back") ? 1 : b.equals("home") ? 2 : b.equals("recent_apps") ? 3 : b.equals("notifications") ? 4 : 5;
                return s.performGlobalAction(g) ? after("Pressed.", 900) : say("That didn't work.");
            }
            case "read_aloud": if (!new Prefs(c).on("speak", true)) return say("The user has muted you, so nothing is read aloud. Tell them the speaker button next to your answer turns your voice back on."); host.readAloud(); return say("Reading starts as soon as you finish. Answer with nothing more than OK.");
            default: return say("There is no such tool.");
        }
    }

    private ChatClient.Result stale() { return say("That number isn't on the screen any more. Screen now:\n" + (seen = ScreenService.live.describe())); }

    /** Null when the tap may go ahead, otherwise why not. */
    private String check(AccessibilityNodeInfo n, String label, String question, boolean always) {
        String app = n == null || n.getPackageName() == null ? ScreenService.live.app() : n.getPackageName().toString();
        if (app.equals(c.getPackageName())) return "The Krys app's own settings are for the user to change.";
        if (cleared && !always && !Guard.guarded(app)) { cleared = false; return null; }
        if ((always || Guard.risky(label) || n != null && Guard.risky(ScreenService.label(n)) || Guard.guarded(app)) && !may(question + " (" + title(app) + ")", always ? null : Permits.step(label, title(app), app, false), !always && asked(Permits.step(label, title(app), app, false)))) return "The user said no. Don't try another way round.";
        return null;
    }

    private static CharSequence hint(AccessibilityNodeInfo n) {
        try { Object h = AccessibilityNodeInfo.class.getMethod("getHintText").invoke(n); return h == null ? "" : h.toString(); }
        catch (Exception e) { return ""; }
    }

    /** Waits for the screen to settle and adds what it shows, which saves the model a step. */
    private static final String END = "There is nothing further %s here. If you haven't found what you need, try the other directions, a row's own number as id, or the app's search.";
    /** One scroll, or, with words to look for, as many as it takes. */
    private ChatClient.Result seek(ScreenService s, String way, String until, AccessibilityNodeInfo in) throws InterruptedException {
        String was = s.describe(); int n = 0, still = 0; sawScreen = true;
        if (!until.isEmpty() && has(was, until)) { seen = was; return say("It is already in view. Screen now:\n" + was); }
        Rect at = null; if (in != null) { at = new Rect(); in.getBoundsInScreen(at); }
        while (true) {
            host.status(until.isEmpty() ? "Looking further " + way + "…" : "Looking for " + shorten(until) + "…");
            boolean moved = s.scroll(way, in, at); Thread.sleep(700);
            String now = s.describe(); boolean same = now.equals(was) || !moved; was = now; seen = now;
            if (!same) { n++; still = 0; }
            if (!until.isEmpty() && has(now, until)) return say("Found after " + n + (n == 1 ? " scroll" : " scrolls") + ". Screen now:\n" + now);
            if (until.isEmpty()) return say((same ? String.format(END, way) : "Scrolled.") + " Screen now:\n" + now);
            if (same && ++still > 1) return say("Not found. \"" + until + "\" did not appear in " + n + " scrolls, and there is nothing further " + way + ". It may be in another direction, worded differently, or inside a picture. Screen now:\n" + now);
            if (same) Thread.sleep(1200); // a page may still be loading more
            if (n >= 25) return say("Not found yet after " + n + " scrolls " + way + ", and there is more. Go on, or use a search. Screen now:\n" + now);
        }
    }
    private static String plain(String s) { return s.toLowerCase(Locale.ROOT).replaceAll("[\\p{Mn}\u200e\u200f]", "").replaceAll("\\s+", " "); }
    static boolean has(String screen, String words) { return plain(screen).contains(plain(words)); }

    private ChatClient.Result after(String done, long ms) throws InterruptedException {
        Thread.sleep(ms);
        ScreenService s = ScreenService.live;
        if (s == null) return say(done);
        sawScreen = true;
        String now = s.describe();
        boolean same = now.equals(seen);
        seen = now;
        return say(done + (same ? " Nothing readable on the screen changed, so it may not have worked." : "") + " Screen now:\n" + now);
    }

    // ---- the phone ----

    private ChatClient.Result media(String action) throws InterruptedException {
        int k = action.equals("play") ? KeyEvent.KEYCODE_MEDIA_PLAY : action.equals("pause") ? KeyEvent.KEYCODE_MEDIA_PAUSE
                : action.equals("next") ? KeyEvent.KEYCODE_MEDIA_NEXT : action.equals("previous") ? KeyEvent.KEYCODE_MEDIA_PREVIOUS
                : action.equals("forward") ? KeyEvent.KEYCODE_MEDIA_FAST_FORWARD : KeyEvent.KEYCODE_MEDIA_REWIND;
        audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, k));
        audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, k));
        Thread.sleep(700);
        return say("Sent. Something is " + (audio.isMusicActive() ? "" : "not ") + "playing now."
                + (ScreenService.live != null ? " If that isn't what was wanted, use the player's own buttons on the screen." : ""));
    }

    private void start(Intent i) { c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }

    private ResolveInfo app(String want) {
        PackageManager pm = c.getPackageManager();
        String w = want.toLowerCase(Locale.ROOT).trim();
        ResolveInfo best = null;
        if (!w.isEmpty()) for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            String n = r.loadLabel(pm).toString().toLowerCase(Locale.ROOT);
            if (n.equals(w)) return r;
            if (best == null && n.contains(w)) best = r;
        }
        return best;
    }
    private ChatClient.Result openApp(String want) throws InterruptedException {
        PackageManager pm = c.getPackageManager();
        String w = want.toLowerCase(Locale.ROOT).trim();
        ResolveInfo best = null;
        int score = 0;
        StringBuilder names = new StringBuilder();
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            String l = r.loadLabel(pm).toString(), n = l.toLowerCase(Locale.ROOT);
            int s = n.equals(w) ? 4 : n.startsWith(w) ? 3 : n.contains(w) || w.contains(n) ? 2 : r.activityInfo.packageName.contains(w.replace(" ", "")) ? 1 : 0;
            if (s > score) { score = s; best = r; }
            names.append(l).append(", ");
        }
        if (best == null) return say("No app by that name. Installed: " + names);
        host.status("Opening " + best.loadLabel(pm) + "…");
        start(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setClassName(best.activityInfo.packageName, best.activityInfo.name)
                .addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED));
        ScreenService s = ScreenService.live;
        if (s == null) return say("Asked Android to open " + best.loadLabel(pm) + ". You can't confirm it without screen access.");
        String front = "";
        for (int i = 0; i < 12 && !front.equals(best.activityInfo.packageName); i++) { Thread.sleep(400); front = s.app(); }
        return after(front.equals(best.activityInfo.packageName) ? best.loadLabel(pm) + " is in front now." : "NOT confirmed: " + title(front) + " is still in front.", 700);
    }

    private String title(String app) {
        try { PackageManager pm = c.getPackageManager(); return pm.getApplicationLabel(pm.getApplicationInfo(app, 0)).toString(); }
        catch (Exception e) { return app; }
    }
    private static String shorten(String s) { return s.length() > 60 ? s.substring(0, 60) + "…" : s; }

    private String status() throws Exception {
        Intent b = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        int pct = b == null ? -1 : b.getIntExtra("level", 0) * 100 / Math.max(1, b.getIntExtra("scale", 100));
        ScreenService s = ScreenService.live;
        return "Battery " + pct + "%" + (b != null && b.getIntExtra("plugged", 0) != 0 ? ", charging" : "") + ". Media volume "
                + audio.getStreamVolume(AudioManager.STREAM_MUSIC) * 100 / audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) + "%. Brightness "
                + percent(Settings.System.getInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, 0)) + "%. "
                + (audio.isMusicActive() ? "Something is playing." : "Nothing is playing.") + (s == null ? "" : " In front: " + title(s.app()) + ".");
    }
}

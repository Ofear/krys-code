package dev.ofir.companion;

import android.Manifest;
import com.google.android.gms.auth.api.identity.Identity;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import java.util.*;
import org.json.*;

/** Shows the settings page (assets/ui, shared with the PC app) and answers its requests. The page is local; nothing is loaded from the web. */
public final class SettingsActivity extends Activity {
    private Prefs prefs;
    private WebView web;
    private Voice voice;
    private Brain brain;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = new Prefs(this);
        brain = Brain.get(this);
        brain.watch(new Runnable() { public void run() { push(); } });
        voice = new Voice(this, prefs, new Voice.Listener() {
            public void onStart() { event("sample", "speaking"); }
            public void onLevel(float l) { event("level", l); }
            public void onIdle() { event("sample", "idle"); }
            public void onNotice(String m) { event("toast", m); }
        });
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        web.getSettings().setJavaScriptEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return true; } // never leaves the page
            // Android ended what runs the pages, for example to stop a skill's script that went round for ever: the page is made again.
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { recreate(); return true; }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidHost");
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true); // the emulator tests drive this page
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(0xFF000000);
        root.addView(web);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets i = in.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return android.view.WindowInsets.CONSUMED; }
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        setContentView(root);
        web.loadUrl("file:///android_asset/ui/index.html#" + page(getIntent()));
    }
    /** Which page a notification leads to. */
    private static String page(Intent i) { String p = i == null ? null : i.getStringExtra("page"); return p != null && p.matches("[a-z]+") ? p : ""; }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); if (!page(i).isEmpty()) web.evaluateJavascript("window.__open&&__open('" + page(i) + "')", null); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.__back&&__back())", new ValueCallback<String>() {
            public void onReceiveValue(String handled) { if (!"true".equals(handled)) finish(); }
        });
    }
    @Override protected void onResume() { super.onResume(); web.onResume(); Brain.front = this; web.evaluateJavascript("window.__page&&__page()", null); if (checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED && checkSelfPermission(Manifest.permission.WRITE_CALENDAR) != PackageManager.PERMISSION_GRANTED) permission("calendar"); push(); brain.pull(); Updates.look(() -> runOnUiThread(this::push), 6 * 3600000L); }
    @Override protected void onPause() { super.onPause(); CompanionService.settingsOpen(false); if (Brain.front == this) Brain.front = null; voice.stop(); event("sample", "idle"); web.onPause(); }
    @Override protected void onDestroy() { brain.watch(null); voice.shutdown(); web.destroy(); super.onDestroy(); }
    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { push(); }

    private void event(String name, Object value) { web.evaluateJavascript("window.__event&&__event(" + JSONObject.quote(name) + "," + json(value) + ")", null); }
    private static String json(Object v) { return v instanceof String ? JSONObject.quote((String) v) : String.valueOf(v); }
    private void push() { try { event("state", state()); } catch (JSONException ignored) { } }

    private final class Bridge {
        @JavascriptInterface public void call(final int id, final String name, final String args) {
            runOnUiThread(new Runnable() { public void run() {
                try { handle(id, name, new JSONArray(args)); } catch (Exception e) { reply(id, null, e.getMessage()); }
            } });
        }
    }

    private void reply(final int id, final Object value, final String error) {
        runOnUiThread(new Runnable() { public void run() {
            if (isDestroyed()) return;
            web.evaluateJavascript("__reply(" + id + (error != null ? ",{error:" + JSONObject.quote(error) + "})" : ",{value:" + json(value) + "})"), null);
        } });
    }

    private void handle(final int id, final String name, final JSONArray a) throws Exception {
        switch (name) {
            case "state": reply(id, state(), null); return;
            case "set": set(a.getString(0), a.get(1)); brain.setting(a.getString(0)); reply(id, state(), null); return;
            case "setKey": {
                prefs.setKey(provider(a.getString(0)), a.getString(1).trim());
                brain.pull();
                prefs = new Prefs(this); // a first OpenAI key turns on automatic language detection
                reply(id, state(), null);
                return;
            }
            case "models": {
                final Provider p = provider(a.getString(0));
                final String key = prefs.key(p), base = p.custom() ? Provider.checkBase(prefs.base(p)) : p.base;
                if (key == null || key.isEmpty() && !p.custom()) { reply(id, null, "Add your " + p.name + " key first"); return; }
                new Thread(new Runnable() { public void run() {
                    try { reply(id, new JSONArray(new ChatClient(p, base).models(key)), null); }
                    catch (Exception e) { reply(id, null, "Couldn't load models. " + e.getMessage()); }
                } }).start();
                return;
            }
            case "hear": hear(a.getString(0)); reply(id, null, null); return;
            case "undo": later2(id, new Give() { public Object get() throws Exception { String t = PhoneTools.receipts(SettingsActivity.this).undo(a.getString(0)); return new JSONObject().put("text", t).put("state", state()); } }); return;
            case "idea": Slips.answer(brain.mind, a.getString(0), a.optBoolean(1)); brain.changed(); reply(id, state(), null); return;
            case "ideaCopy": { JSONObject i = brain.mind.item(a.getString(0)); if (i != null) ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Krys", Slips.request(brain.mind, i))); reply(id, null, null); return; }
            case "openSource": if (a.getString(0).startsWith("https://")) startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(a.getString(0)))); reply(id, null, null); return;
            case "dropItem": brain.mind.drop(a.getString(0)); brain.changed(); reply(id, state(), null); return;
            case "deleteHistory": brain.deleteHistory(a.getString(0)); reply(id, state(), null); return;
            case "history": { final JSONObject o = a.getJSONObject(0); later2(id, () -> brain.old.page(o.optString("query"), o.optLong("before"), o.optString("device"), 30)); return; }
            case "task": if (!brain.tasks().act(a.getString(0), a.getString(1))) { reply(id, null, "That task is being done right now, or it is gone."); return; } go(CompanionService.NEXT); reply(id, state(), null); return;
            case "addTask": {
                String q = a.getString(0).trim(), d = a.optString(1), to = ""; Reach k = CompanionService.known; if (q.isEmpty()) { reply(id, null, "Say what to do."); return; }
                if (!d.isEmpty()) { if (k != null) for (Reach.Device x : k.devices) if (x.name.equals(d)) to = x.id; if (to.isEmpty()) { reply(id, null, d + " isn't there right now."); return; } }
                brain.tasks().add(q, to, d, q, ""); go(CompanionService.NEXT); reply(id, state(), null); return;
            }
            case "stopTask": go(CompanionService.HALT); web.postDelayed(() -> { try { reply(id, state(), null); } catch (JSONException e) { reply(id, null, e.getMessage()); } }, 600); return;
            case "readNotes": for (JSONObject n : brain.mind.items("note")) if (n.optLong("seen") == 0) brain.mind.change(n.optString("id"), "seen", System.currentTimeMillis()); clearNotes(); brain.changed(); reply(id, state(), null); return;
            case "dropNote": brain.mind.drop(a.getString(0)); brain.changed(); reply(id, state(), null); return;
            case "dropNews": { JSONArray l = CompanionService.news(prefs.sp), o = new JSONArray(); for (int i = 0; i < l.length(); i++) if (l.getJSONObject(i).optLong("t") != a.optLong(0)) o.put(l.get(i)); prefs.sp.edit().putString("news", o.toString()).apply(); reply(id, state(), null); return; }
            case "copy": ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Krys", a.getString(0))); reply(id, null, null); return;
            case "teachMe": if (!CompanionService.running) { reply(id, null, "Bring Krys up first"); return; } startService(new Intent(this, CompanionService.class).setAction("TEACH").putExtra("name", a.getString(0))); reply(id, null, null); moveTaskToBack(true); return;
            case "release": Notices.hold(this, 0, new ArrayList<String>()); reply(id, state(), null); return;
            case "dropPermit": PhoneTools.permits(this).drop(a.getString(0)); reply(id, state(), null); return;
            case "phoneVoices": phoneVoices(id, a.getString(0)); return;
            case "pickPhoneVoice": prefs.sp.edit().putString("phoneVoice_" + a.getString(0), a.getString(1)).apply(); reply(id, null, null); return;
            case "permission": permission(a.getString(0)); reply(id, null, null); return;
            case "connect": later(id, new Job() { public void run() throws Exception { brain.connect(a.getString(0), a.getString(1)); } }); return;
            case "checkLook": case "checkTap": case "checkType": new Thread(new Runnable() { public void run() {
                try {
                    ScreenService s = ScreenService.live;
                    if (s == null) throw new Exception("Screen access is off.");
                    if (name.equals("checkLook")) { reply(id, android.util.Base64.encodeToString(s.shot(), android.util.Base64.NO_WRAP), null); return; }
                    int x = a.getInt(0), y = a.getInt(1);
                    if (name.equals("checkTap")) { reply(id, s.tapShot(x, y), null); return; }
                    // the same way a real request does it: read the screen, take the field by its number, fill it, and look at what it says now
                    s.tapShot(x, y);
                    android.view.accessibility.AccessibilityNodeInfo n = null;
                    String seen = "";
                    for (int i = 0; i < 20 && n == null; i++) { Thread.sleep(300); seen = s.describe(); n = s.field(); } // a web page takes a moment to describe itself
                    if (n == null) { reply(id, "It can see the field but can't get hold of it." + (BuildConfig.DEBUG ? " SEES " + seen : ""), null); return; }
                    reply(id, s.fill(n, a.getString(2)) ? "" : "The field didn't accept the text.", null);
                } catch (Exception e) { reply(id, null, String.valueOf(e.getMessage())); }
            } }).start(); return;
            case "google": {
                Going g = new Going(id, a.length() > 0 && a.optBoolean(0));
                boolean again = g.fresh && going != null && going.account != null;
                if (again) g.account = going.account;
                going = g;
                joining = "browser";
                push();
                if (again) join(g); else authorize(g);
                return;
            }
            case "update": later(id, new Job() { public void run() throws Exception { Updates.install(SettingsActivity.this, () -> runOnUiThread(SettingsActivity.this::push)); } }); return;
            case "checkUpdate": later(id, new Job() { public void run() { Updates.check(() -> runOnUiThread(SettingsActivity.this::push)); } }); return;
            case "copyText": ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Krys", a.getString(0))); reply(id, null, null); return;
            case "googleCancel": going = null; joining = ""; reply(id, state(), null); return;
            case "openrouter": new Thread(new Runnable() { public void run() {
                try { openRouter(); reply(id, state(), null); } catch (Exception e) { reply(id, null, e.getMessage()); }
            } }).start(); return;
            case "addServer": later(id, new Job() { public void run() throws Exception {
                String u = a.getString(0).trim(), n = new java.net.URL(u).getHost().replaceAll("^(www|mcp|api)\\.", "").split("\\.")[0], k = n;
                Links l = PhoneTools.links(SettingsActivity.this);
                for (int i = 2; named(l, k) != null; i++) k = n + " " + i;
                Links.Server s = new Links.Server(k, u, a.optString(1).trim(), "");
                try { s.connect(); } catch (java.io.IOException e) { if (!s.signin) throw e; }
                l.add(s);
                prefs.setSecret("links", l.json());
            } }); return;
            case "connectService": later(id, new Job() { public void run() throws Exception {
                JSONObject s = service(a.getString(0)); if (s == null) throw new Exception("There is no such service."); String key = a.optString(1).trim(); if (s.has("key") && key.isEmpty()) throw new Exception("Paste the key first.");
                String n = s.getString("name"), at = n; Links l = PhoneTools.links(SettingsActivity.this); for (int i = 2; named(l, at) != null && !named(l, at).service.equals(n); i++) at = n + " " + i;
                JSONObject auth = null; if (!s.has("key") && !s.optBoolean("open") && (auth = signInTo(s.getString("url"), s)) == null) return;
                join(at, s.getString("url"), n, key, auth);
            } }); return;
            case "signInServer": later(id, new Job() { public void run() throws Exception {
                Links.Server s = named(PhoneTools.links(SettingsActivity.this), a.getString(0)); if (s == null) return; JSONObject known = service(s.service), auth = signInTo(s.url, known == null ? new JSONObject() : known); if (auth != null && named(PhoneTools.links(SettingsActivity.this), s.name) == s) join(s.name, s.url, s.service, "", auth);
            } }); return;
            case "googleClient": { String g = a.optString(0).trim(), k = a.optString(1).trim(); if (g.isEmpty() || k.isEmpty()) throw new Exception("Paste both, the client ID and the secret."); prefs.setSecret("gclient", new JSONObject().put("id", g).put("secret", k).toString()); reply(id, state(), null); return; }
            case "retryServers": later(id, new Job() { public void run() throws Exception { PhoneTools.links(SettingsActivity.this).warm(); } }); return;
            case "addAgent": later(id, new Job() { public void run() throws Exception {
                Links.Agent g = new Links.Agent(a.getString(0).trim(), a.optString(1).trim());
                g.meet();
                Links l = PhoneTools.links(SettingsActivity.this);
                for (Links.Agent x : new ArrayList<>(l.agents)) if (x.name.equals(g.name)) l.agents.remove(x);
                l.agents.add(g);
                prefs.setSecret("links", l.json());
            } }); return;
            case "allowDevice": case "forgetDevice": {
                synchronized (Reach.class) {
                    JSONObject pins = new JSONObject(prefs.sp.getString("pins", "{}")), pin = pins.optJSONObject(a.getString(0));
                    if (pin != null && name.equals("allowDevice")) pin.put("ok", true); if (name.equals("forgetDevice")) pins.remove(a.getString(0));
                    prefs.sp.edit().putString("pins", pins.toString()).commit();
                }
                reply(id, state(), null);
                return;
            }
            case "serverRule": case "removeServer": case "agentRule": case "removeAgent": {
                Links l = PhoneTools.links(this);
                Links.Server s = named(l, a.getString(0));
                if (name.equals("serverRule") && s != null) s.ask = a.getString(1);
                if (name.equals("removeServer") && s != null) l.servers.remove(s);
                for (Links.Agent g : new ArrayList<>(l.agents)) if (g.name.equals(a.getString(0))) { if (name.equals("agentRule")) g.ask = a.getString(1); if (name.equals("removeAgent")) l.agents.remove(g); }
                prefs.setSecret("links", l.json());
                reply(id, state(), null);
                return;
            }
            case "addGoal": if (a.getString(0).trim().isEmpty()) throw new Exception("Say what the goal is."); if (Life.openGoals(brain.mind) >= 5) throw new Exception("Five at a time. Stop one first."); Life.goal(brain.mind, a.getString(0), a.optString(1), 0, prefs.sp.getString("seenMe", "phone")); brain.changed(); reply(id, state(), null); return;
            case "goalDo": { String w = a.getString(1); JSONObject g = brain.mind.item(a.getString(0)); if (g != null && g.optString("k").equals("goal")) { if (w.equals("pause")) brain.mind.change(a.getString(0), "state", "paused"); else brain.mind.change(a.getString(0), "state", "active", "next", System.currentTimeMillis(), "fails", 0, "answered", w.equals("answer") ? a.optString(2) : g.optString("answered")); brain.changed(); } reply(id, state(), null); return; }
            case "addAim": { String w = a.getString(0).trim(); if (!w.isEmpty() && brain.mind.items("aim").size() < 7) brain.mind.keep("aim", new JSONObject().put("what", w.length() > 200 ? w.substring(0, 200) : w)); brain.changed(); reply(id, state(), null); return; }
            case "hint": brain.mind.change(a.getString(0), "state", a.optBoolean(1) ? "yes" : "no", "told", System.currentTimeMillis()); brain.changed(); reply(id, state(), null); return;
            case "page": CompanionService.settingsOpen(!a.getString(0).isEmpty() && !a.getString(0).equals("look")); reply(id, null, null); return;
            case "usagePrices": new Thread(new Runnable() { public void run() { brain.usage.prices(prefs.provider().id, prefs.model(prefs.provider())); runOnUiThread(new Runnable() { public void run() { try { reply(id, state(), null); } catch (Exception e) { reply(id, null, String.valueOf(e.getMessage())); } } }); } }, "prices").start(); return;
            case "forgetSeen": brain.forgetSeen(a.optLong(0)); reply(id, state(), null); return;
            case "pauseSeen": prefs.sp.edit().putLong("seenQuiet", a.optLong(0) > 0 ? System.currentTimeMillis() + a.optLong(0) * 60000 : 0).apply(); reply(id, state(), null); return;
            case "wipeHistory": brain.wipeHistory(); reply(id, state(), null); return;
            case "syncNow": later(id, new Job() { public void run() throws Exception { brain.pull().get(); if (!brain.error.isEmpty()) throw new Exception(brain.error); } }); return;
            case "erase": later(id, new Job() { public void run() throws Exception { brain.erase(); } }); return;
            case "disconnect": brain.disconnect(); reply(id, state(), null); return;
            case "remember": {
                String r = brain.mind.remember(a.getString(0));
                brain.changed();
                reply(id, state(), r.startsWith("Remembered") ? null : r);
                return;
            }
            case "forget": brain.mind.forget(a.getString(0)); brain.changed(); reply(id, state(), null); return;
            case "newChat": brain.mind.newChat(); brain.changed(); reply(id, state(), null); return;
            case "tokenPage": startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/settings/tokens/new?scopes=gist&description=Krys"))); reply(id, null, null); return;
            case "toggle": {
                prefs.sp.edit().putBoolean("up", !CompanionService.running).apply();
                if (CompanionService.running) stopService(new Intent(this, CompanionService.class));
                else CompanionService.start(this);
                CompanionService.running = !CompanionService.running;
                reply(id, state(), null);
                return;
            }
            default: reply(id, null, "Unknown request");
        }
    }

    private void go(String what) { if (CompanionService.running) CompanionService.start(this, what); }
    /** What was read here needs no notification any more. The one that says Krys is on stays. */
    private void clearNotes() { android.app.NotificationManager m = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE); for (android.service.notification.StatusBarNotification n : m.getActiveNotifications()) if (n.getId() == 7) m.cancel(n.getTag(), 7); }
    /** The notes from every device, and what this phone kept before there were any. */
    private JSONArray news() throws JSONException {
        List<JSONObject> l = new ArrayList<>(); String me = prefs.sp.getString("me", "");
        for (JSONObject n : brain.mind.items("note")) l.add(new JSONObject().put("id", n.optString("id")).put("t", n.optLong("at")).put("title", n.optString("title")).put("text", n.optString("text")).put("copy", n.optString("copy")).put("from", n.optString("dev").equals(me) ? "" : n.optString("name")).put("fresh", n.optLong("seen") == 0));
        JSONArray old = CompanionService.news(prefs.sp), o = new JSONArray(); for (int i = 0; i < old.length(); i++) l.add(old.getJSONObject(i));
        Collections.sort(l, (x, y) -> Long.compare(y.optLong("t"), x.optLong("t"))); for (JSONObject n : l) o.put(n); return o;
    }
    private JSONArray services() { try (java.io.InputStream in = getAssets().open("ui/services.json")) { java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n); return new JSONArray(o.toString("UTF-8")); } catch (java.io.IOException | JSONException e) { return new JSONArray(); } }
    private JSONObject service(String name) throws JSONException { JSONArray g = services(); for (int i = 0; i < g.length(); i++) { JSONArray l = g.getJSONObject(i).getJSONArray("list"); for (int k = 0; k < l.length(); k++) if (l.getJSONObject(k).getString("name").equals(name)) return l.getJSONObject(k); } return null; }
    /** The sign-in in the browser; a new one puts an end to one that was left open. */
    private JSONObject signInTo(String url, JSONObject s) throws Exception {
        boolean google = s.optString("client").equals("google"); String client = prefs.secret("gclient"); if (google && (client == null || client.isEmpty())) throw new Exception("Google needs its one-time setup first.");
        final Object me = signing = new Object(); java.util.Map<String, String> extra = new java.util.LinkedHashMap<>(); JSONObject more = s.optJSONObject("extra"); if (more != null) for (java.util.Iterator<String> i = more.keys(); i.hasNext(); ) { String k = i.next(); extra.put(k, more.getString(k)); }
        if (!joining.isEmpty()) { going = null; joining = ""; push(); } // it takes the place of a sign-in that was left open
        if (google) { extra.put("access_type", "offline"); extra.put("prompt", "consent"); extra.put("resource", ""); }
        try { return SignIn.signIn(url, google ? new JSONObject(client) : null, s.optString("scope"), extra, new SignIn.Browser() {
            public void open(String at) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(at))); }
            public boolean stopped() { return signing != me; }
        }); } catch (java.io.IOException e) { if (signing != me) return null; throw e; } // another one took its place
        finally { if (signing == me) runOnUiThread(() -> startActivity(new Intent(this, SettingsActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP))); }
    }
    private volatile Object signing;
    /** Puts it in the place of an older one with the same name, and keeps the user's choice of when to ask. */
    private void join(String name, String url, String service, String key, JSONObject auth) throws Exception {
        Links l = PhoneTools.links(this); Links.Server was = named(l, name), s = new Links.Server(name, url, key, was == null ? "" : was.ask); s.service = service; s.auth = auth; if (was != null) l.servers.remove(was); l.add(s); l.saved.run();
        try { s.connect(); } catch (java.io.IOException | JSONException e) { /* its row says why, and it is tried again like any other */ }
    }
    private static Links.Server named(Links l, String n) { for (Links.Server s : new ArrayList<>(l.servers)) if (s.name.equals(n)) return s; return null; }

    /** One press of Continue with Google. */
    private static final class Going { final int id; final boolean fresh; String account; Going(int id, boolean fresh) { this.id = id; this.fresh = fresh; } }
    private volatile Going going;
    private volatile String joining = "";
    private void stopped(Going g, String why) { if (going == g) { going = null; joining = ""; } push(); reply(g.id, null, why); }

    private void authorize(final Going g) {
        Identity.getAuthorizationClient(this).authorize(GoogleAuth.request(null)).addOnSuccessListener(this, r -> {
            if (!r.hasResolution()) { granted(g, r.getAccessToken()); return; }
            try { startIntentSenderForResult(r.getPendingIntent().getIntentSender(), 7, null, 0, 0, 0); } catch (IntentSender.SendIntentException e) { stopped(g, "Google's window didn't open. Try again."); }
        }).addOnFailureListener(this, e -> stopped(g, "Google said no: " + e.getMessage()));
    }
    @Override protected void onActivityResult(int code, int result, Intent d) {
        super.onActivityResult(code, result, d);
        Going g = going;
        if (code != 7 || g == null) return;
        if (result != RESULT_OK) { stopped(g, "You chose not to allow it."); return; }
        try { granted(g, Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(d).getAccessToken()); }
        catch (com.google.android.gms.common.api.ApiException e) { stopped(g, "Google said no: " + e.getMessage()); }
    }
    private void granted(final Going g, final String token) {
        if (token == null) { stopped(g, "Google gave no permission."); return; }
        new Thread(() -> {
            try { g.account = Sync.owner(token); runOnUiThread(() -> join(g)); } catch (Exception e) { runOnUiThread(() -> stopped(g, e.getMessage())); }
        }).start();
    }
    private void join(final Going g) {
        joining = "checking";
        push();
        new Thread(new Runnable() { public void run() {
            try {
                brain.join(g.account, g.fresh, new Sync.Waiting() {
                    public void code(String c) { joining = c; runOnUiThread(new Runnable() { public void run() { push(); } }); }
                    public boolean stopped() { return going != g || isDestroyed(); }
                });
                going = null;
                joining = "";
                prefs = new Prefs(SettingsActivity.this);
                reply(g.id, state(), null);
            } catch (final Exception e) { runOnUiThread(new Runnable() { public void run() { stopped(g, e.getMessage()); } }); }
        } }).start();
    }

    /** OpenRouter hands over a key after signing in, so nothing has to be pasted. The browser on this phone comes back to a door only it can reach. */
    private void openRouter() throws Exception {
        java.security.SecureRandom rnd = new java.security.SecureRandom();
        byte[] b = new byte[48], st = new byte[16];
        rnd.nextBytes(b);
        rnd.nextBytes(st);
        int u = android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING;
        String verifier = android.util.Base64.encodeToString(b, u), state = android.util.Base64.encodeToString(st, u), code = null;
        java.net.ServerSocket s = new java.net.ServerSocket(0, 4, java.net.InetAddress.getByName("127.0.0.1"));
        try {
            s.setSoTimeout(600000);
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://openrouter.ai/auth?callback_url=" + Uri.encode("http://localhost:" + s.getLocalPort() + "/callback") + "&code_challenge="
                    + android.util.Base64.encodeToString(java.security.MessageDigest.getInstance("SHA-256").digest(verifier.getBytes("UTF-8")), u) + "&code_challenge_method=S256&key_label=Krys&state=" + state)));
            while (code == null) {
                java.net.Socket c = s.accept();
                try {
                    c.setSoTimeout(5000);
                    String line = new java.io.BufferedReader(new java.io.InputStreamReader(c.getInputStream(), "UTF-8")).readLine();
                    Uri q = Uri.parse("http://localhost" + (line == null ? "/" : line.split(" ")[1]));
                    boolean ours = "/callback".equals(q.getPath()) && (q.getQueryParameter("code") != null || q.getQueryParameter("error") != null);
                    c.getOutputStream().write(((ours ? "HTTP/1.1 200 OK" : "HTTP/1.1 404 Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n\r\n"
                            + (ours ? "<meta name=viewport content='width=device-width'><body style='background:#000;color:#eef4ff;font:20px sans-serif;text-align:center;padding-top:35vh'>You can go back to Krys." : "")).getBytes("UTF-8"));
                    if (ours) { if (q.getQueryParameter("code") == null || !state.equals(q.getQueryParameter("state"))) throw new Exception("OpenRouter sign-in was not finished."); code = q.getQueryParameter("code"); }
                } catch (java.net.SocketTimeoutException e) { /* a browser keeping a line open */ }
                finally { c.close(); }
            }
        } finally { s.close(); }
        String key = Links.post("https://openrouter.ai/api/v1/auth/keys", new JSONObject().put("code", code).put("code_verifier", verifier).put("code_challenge_method", "S256")).optString("key");
        if (key.isEmpty()) throw new Exception("OpenRouter did not hand over a key. Try again.");
        Provider p = provider("openrouter");
        prefs.setKey(p, key);
        if (prefs.model(p).isEmpty()) { prefs.sp.edit().putString("model_openrouter", "openrouter/auto").apply(); prefs.touch("model_openrouter", System.currentTimeMillis()); }
        prefs.sp.edit().putString("provider", "openrouter").apply();
        brain.pull();
        startActivity(new Intent(this, SettingsActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP));
    }
    private interface Give { Object get() throws Exception; }
    private void later2(final int id, final Give g) { new Thread(new Runnable() { public void run() { try { reply(id, g.get(), null); } catch (Exception e) { reply(id, null, e.getMessage()); } } }).start(); }
    private interface Job { void run() throws Exception; }
    private void later(final int id, final Job j) {
        new Thread(new Runnable() { public void run() {
            try { j.run(); reply(id, state(), null); } catch (Exception e) { reply(id, null, e.getMessage()); }
        } }).start();
    }

    private static Provider provider(String id) { for (Provider p : Provider.ALL) if (p.id.equals(id)) return p; return Provider.ALL[0]; }

    private static final List<String> BOOLS = Arrays.asList("speak", "captions", "follow", "search", "actions"), INTS = Arrays.asList("style", "size", "video", "lang", "night");
    /** The user's other devices that are known here by their own key. */
    private JSONArray known() throws JSONException {
        JSONObject pins = new JSONObject(prefs.sp.getString("pins", "{}")); JSONArray out = new JSONArray();
        for (java.util.Iterator<String> it = pins.keys(); it.hasNext();) { String id = it.next(); JSONObject p = pins.optJSONObject(id); if (p != null) out.put(new JSONObject().put("id", id).put("name", p.optString("name")).put("ok", p.optBoolean("ok"))); }
        return out;
    }
    private void set(String k, Object v) {
        SharedPreferences.Editor e = prefs.sp.edit();
        if (BOOLS.contains(k) || k.equals("reach") || k.equals("guess") || k.equals("improve") || k.equals("startup") || k.equals("seen") || k.equals("own") || k.equals("whisper")) e.putBoolean(k, (Boolean) v).apply();
        else if (k.equals("rules")) e.putString(k, "on".equals(v) ? "on" : "watch").apply();
        else if (k.equals("ask")) { boolean own = "own".equals(v); e.putBoolean("own", own); if (!own) e.putString("ask", Permits.asks(false, String.valueOf(v))); if (!own) e.remove("trusted"); e.apply(); }
        else if (INTS.contains(k)) e.putInt(k, ((Number) v).intValue()).apply();
        else if (k.equals("budget")) e.putInt(k, Math.max(0, Math.min(10000, (int) Math.ceil(((Number) v).doubleValue())))).apply();
        else if (k.equals("seenDays")) { int n = ((Number) v).intValue(); e.putInt(k, n == 7 || n == 30 || n == 365 ? n : 90).apply(); if (brain.screens != null) brain.screens.tidy(); }
        else if (k.equals("seenNot")) { String t = (String) v; e.putString(k, t.length() > 2000 ? t.substring(0, 2000) : t).apply(); }
        else if (k.equals("gender")) prefs.setGender(((Number) v).intValue());
        else if (k.equals("provider") || k.equals("voice") || k.equals("talk") || k.equals("liveVoice") || k.equals("tellMe") || k.equals("about") || k.matches("(model|base)_[a-z]+")) { e.putString(k, ((String) v).trim()).apply(); if (k.startsWith("model_")) prefs.touch(k, System.currentTimeMillis()); }
    }

    private static JSONArray devices() throws JSONException { JSONArray a = new JSONArray(); Reach k = CompanionService.known; if (k != null) for (Reach.Device d : k.devices) a.put(new JSONObject().put("id", d.id).put("name", d.name).put("t", d.t)); return a; }
    private String seenWhy() {
        long q = prefs.sp.getLong("seenQuiet", 0);
        return !prefs.on("seen", false) ? "Off" : q > System.currentTimeMillis() ? "Paused until " + android.text.format.DateFormat.getTimeFormat(this).format(new java.util.Date(q)) : brain.screens == null ? "The phone’s key store can’t be opened, so nothing can be kept safely" : ScreenService.live == null ? "Not saving anything. Krys needs screen access for this" : "";
    }
    private JSONArray tasks() { JSONArray o = new JSONArray(); List<JSONObject> l = brain.tasks().list(); for (JSONObject t : l) o.put(CompanionService.live(t)); return o; }
    private JSONObject state() throws JSONException {
        JSONArray ps = new JSONArray();
        for (Provider p : Provider.ALL) ps.put(new JSONObject().put("id", p.id).put("name", p.name).put("search", p.search).put("custom", p.custom()).put("keyHint", p.keyHint)
                .put("hasKey", prefs.hasKey(p)).put("model", prefs.model(p)).put("base", prefs.base(p)).put("ready", prefs.missing(p) == null));
        JSONObject s = new JSONObject().put("platform", "android").put("pictures", PhoneTools.pictures()).put("mind", brain.view()).put("running", CompanionService.running).put("provider", prefs.provider().id).put("providers", ps)
                .put("voices", new JSONArray(Arrays.asList(prefs.voiceChoices()))).put("voice", prefs.voice()).put("talk", prefs.talk()).put("liveVoice", prefs.liveVoice()).put("liveVoices", new JSONArray(Arrays.asList(prefs.liveVoices()))).put("gender", prefs.gender()).put("style", prefs.style())
                .put("size", prefs.size()).put("video", prefs.video()).put("about", prefs.about()).put("lang", prefs.auto() || prefs.sp.getInt("lang", 0) != 3 ? prefs.sp.getInt("lang", 0) : 0)
                .put("perms", new JSONObject().put("mic", checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
                        .put("overlay", Settings.canDrawOverlays(this)).put("screen", ScreenService.live != null).put("brightness", Settings.System.canWrite(this)).put("notices", Notices.on(this)).put("noticesLive", Notices.live != null).put("post", ((android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE)).areNotificationsEnabled()).put("calendar", checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED));
        long until = prefs.sp.getLong("holdUntil", 0);
        s.put("life", Life.view(brain.mind)).put("receipts", PhoneTools.receipts(this).view(80)).put("judged", PhoneTools.judge(this).view()).put("news", news()).put("tasks", tasks()).put("me", prefs.sp.getString("me", "")).put("tellMe", prefs.sp.getString("tellMe", "speak")).put("ask", Permits.asks(prefs.on("own", true), prefs.sp.getString("ask", "risky"))).put("rules", prefs.sp.getString("rules", "watch")).put("watched", Permits.notedLately(prefs.sp.getString("watched", "[]"), System.currentTimeMillis())).put("night", prefs.sp.getInt("night", 3)).put("guess", prefs.on("guess", true)).put("improve", prefs.on("improve", true)).put("startup", prefs.on("startup", true)).put("usage", brain.usage.view()).put("budget", prefs.sp.getInt("budget", 0)).put("maker", Build.MANUFACTURER + " " + Build.BRAND).put("seen", prefs.on("seen", false)).put("seenNot", prefs.sp.getString("seenNot", "")).put("seenDays", prefs.sp.getInt("seenDays", 90)).put("seenAt", brain.screens == null ? new JSONObject() : brain.screens.view()).put("seenWhy", seenWhy()).put("seenNote", ScreenService.note).put("own", prefs.on("own", true)).put("whisper", prefs.on("whisper", true))
                .put("hold", until > System.currentTimeMillis() ? new JSONObject().put("until", until).put("n", Notices.count()).put("list", Notices.list()) : JSONObject.NULL);
        JSONArray sv = new JSONArray(), ag = new JSONArray();
        Links l = PhoneTools.links(this);
        for (Links.Server x : new ArrayList<>(l.servers)) sv.put(new JSONObject().put("name", x.name).put("where", x.url).put("ask", x.ask).put("tools", x.tools.size()).put("error", x.error).put("signin", x.signin).put("service", x.service).put("on", x.ready));
        for (Links.Agent x : new ArrayList<>(l.agents)) ag.put(new JSONObject().put("name", x.name).put("url", x.url).put("about", x.about).put("ask", x.ask));
        s.put("permits", PhoneTools.permits(this).list()).put("reach", prefs.sp.getBoolean("reach", false)).put("myName", CompanionService.myName()).put("devices", devices()).put("known", known()).put("servers", sv).put("services", services()).put("googleReady", prefs.secret("gclient") != null && !prefs.secret("gclient").isEmpty()).put("agents", ag).put("joining", joining).put("update", Updates.ready == null || !Updates.state.equals("ready") ? "" : Updates.ready.optString("version")).put("updates", Updates.view()).put("versions", brain.versions()).put("system", "Android " + Build.VERSION.RELEASE + ", " + Build.MANUFACTURER + " " + Build.MODEL).put("version", BuildConfig.VERSION_NAME).put("changes", News.all(this));
        for (String k : BOOLS) s.put(k, prefs.on(k, !k.equals("follow")));
        return s;
    }

    private void hear(final String language) {
        voice.stop();
        event("sample", "thinking");
        voice.ready(new Runnable() { public void run() {
            boolean he = language.equals("he");
            voice.prepare(language);
            if (!voice.say(!he ? "Hi, I'm Krys. Ask me anything."
                    : prefs.gender() == 2 ? "היי, אני כריס. אני מוכן לכל שאלה." : prefs.gender() == 1 ? "היי, אני כריס. אני מוכנה לכל שאלה."
                    : "היי, כאן כריס. אפשר לשאול אותי הכול.")) {
                event("sample", "idle");
                event("toast", "The phone has no " + (he ? "Hebrew" : "English") + " voice installed");
            }
            voice.end();
        } });
    }

    private void phoneVoices(final int id, final String language) {
        voice.ready(new Runnable() { public void run() {
            try {
                JSONArray list = new JSONArray();
                List<android.speech.tts.Voice> v = voice.voices(language);
                if (!v.isEmpty()) list.put(new JSONArray().put("").put("Default"));
                for (int i = 0; i < v.size(); i++) list.put(new JSONArray().put(v.get(i).getName())
                        .put("Voice " + (i + 1) + ", " + v.get(i).getLocale().getDisplayCountry() + (v.get(i).isNetworkConnectionRequired() ? ", online" : "")));
                reply(id, new JSONObject().put("list", list).put("now", prefs.sp.getString("phoneVoice_" + language, "")), null);
            } catch (JSONException e) { reply(id, null, e.getMessage()); }
        } });
    }

    private void permission(String what) {
        Uri me = Uri.parse("package:" + getPackageName());
        if (what.equals("mic")) {
            if (prefs.on("askedMic", false) && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me));
            else requestPermissions(Build.VERSION.SDK_INT >= 33 ? new String[]{Manifest.permission.RECORD_AUDIO, "android.permission.POST_NOTIFICATIONS"} : new String[]{Manifest.permission.RECORD_AUDIO}, 1);
            prefs.sp.edit().putBoolean("askedMic", true).apply();
        } else if (what.equals("overlay")) startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, me));
        else if (what.equals("brightness")) startActivity(new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, me));
        else if (what.equals("app")) startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me));
        else if (what.equals("screen")) openAccessibility();
        else if (what.equals("notices")) startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));
        else if (what.equals("post")) {
            if (Build.VERSION.SDK_INT >= 33 && !prefs.on("askedPost", false)) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 3);
            else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
            prefs.sp.edit().putBoolean("askedPost", true).apply();
        } else if (what.equals("calendar")) requestPermissions(new String[]{Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR}, 2);
    }

    /** Goes as close to Krys's own switch as this phone allows: its page, then the installed services list, then the main page. */
    private void openAccessibility() {
        String c = new ComponentName(this, ScreenService.class).flattenToString();
        Bundle b = new Bundle();
        b.putString(":settings:fragment_args_key", c);
        Intent[] tries = {
            new Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS").putExtra("android.intent.extra.COMPONENT_NAME", c),
            new Intent("com.samsung.accessibility.installed_service"),
            new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).putExtra(":settings:fragment_args_key", c).putExtra(":settings:show_fragment_args", b),
        };
        for (Intent i : tries) try { startActivity(i); return; } catch (ActivityNotFoundException | SecurityException e) { /* not on this phone */ }
    }
}

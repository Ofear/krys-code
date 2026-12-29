package dev.ofir.companion;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** Where the script of a skill runs on the phone: a worker of its own in an empty page that is never shown, with no internet and no files. A worker has no page to change, no windows to open and no calls from page to page. All it can reach is what it was handed, and Krys' tools through one door.
 *  Each run gets a new page, and the page is gone when the run ends. A script that never ends is stopped; the time it waits for a tool, and so maybe for the user, is not counted. The same as skillbox.js. */
final class SkillBox implements Skills.Box {
    static long patience = 20000;
    private static final String PAGE = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:\">";
    private static final Object ONE = new Object();
    private final Context c;
    private final Handler main = new Handler(Looper.getMainLooper());
    SkillBox(Context c) { this.c = c.getApplicationContext(); }

    /** What the page says to the app: a tool it wants, its result, or that it broke. */
    private static final class Said { final String what, id, name, text; Said(String what, String id, String name, String text) { this.what = what; this.id = id; this.name = name; this.text = text; } }

    @Override public String run(final String code, final String input, Skills.Door door) throws Exception {
        synchronized (ONE) { // one at a time: the phone has one hidden page to spare
            final LinkedBlockingQueue<Said> said = new LinkedBlockingQueue<>();
            final WebView[] page = {null};
            main.post(new Runnable() { public void run() { try { page[0] = open(said, code, input); } catch (RuntimeException e) { said.add(new Said("fail", "", "", "this phone has no built-in browser to run it in.")); } } });
            try {
                long left = patience, from = System.nanoTime();
                while (true) {
                    final Said s = said.poll(Math.max(1, Math.min(250, left)), TimeUnit.MILLISECONDS);
                    long now = System.nanoTime(); left -= (now - from) / 1000000; from = now; // the script's own time: the wait for a tool is taken out below
                    if (s != null && s.what.equals("done")) return s.text;
                    if (s != null && s.what.equals("fail")) throw new Exception(s.text.isEmpty() ? "it has a mistake in it." : s.text);
                    if (door.stopped()) { stop(page[0]); throw new Exception("the user stopped it."); }
                    if (left <= 0) { stop(page[0]); throw new Exception("it worked for more than " + patience / 1000 + " seconds."); }
                    if (s == null) continue;
                    JSONObject args; try { args = new JSONObject(s.text); } catch (org.json.JSONException e) { args = new JSONObject(); }
                    String r; try { r = door.tool(s.name, args); } catch (Exception e) { r = "That didn't work: " + e.getMessage(); }
                    from = System.nanoTime();
                    final String back = "window.__back(" + JSONObject.quote(s.id) + "," + JSONObject.quote(r == null ? "" : r) + ")";
                    main.post(new Runnable() { public void run() { if (page[0] != null) page[0].evaluateJavascript(back, null); } });
                }
            } finally { main.post(new Runnable() { public void run() { if (page[0] != null) { page[0].stopLoading(); page[0].destroy(); } } }); }
        }
    }

    private WebView open(final LinkedBlockingQueue<Said> said, final String code, final String input) {
        final WebView w = new WebView(c);
        w.getSettings().setJavaScriptEnabled(true); w.getSettings().setBlockNetworkLoads(true); w.getSettings().setAllowFileAccess(false); w.getSettings().setAllowContentAccess(false); w.getSettings().setGeolocationEnabled(false); w.getSettings().setJavaScriptCanOpenWindowsAutomatically(false); w.getSettings().setSupportMultipleWindows(false);
        w.addJavascriptInterface(new Object() {
            @JavascriptInterface public void call(String id, String name, String args) { said.add(new Said("call", id, name, args == null || args.isEmpty() ? "{}" : args)); }
            @JavascriptInterface public void done(String text) { said.add(new Said("done", "", "", text == null ? "" : text)); }
            @JavascriptInterface public void fail(String text) { said.add(new Said("fail", "", "", text == null ? "" : text)); }
        }, "krysHost");
        w.setWebViewClient(new WebViewClient() {
            private boolean started;
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return true; } // it never leaves its empty page
            @Override public void onPageFinished(WebView v, String url) { if (started) return; started = true; v.evaluateJavascript(Skills.wrap(code, input), null); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { said.add(new Said("fail", "", "", "it was stopped.")); return true; }
        });
        w.loadDataWithBaseURL(null, PAGE, "text/html", "utf-8", null);
        return w;
    }

    /** A script that goes round for ever is in a worker of its own, so the page can end it. */
    private void stop(final WebView w) { main.post(new Runnable() { public void run() { if (w != null) w.evaluateJavascript("window.__stop&&window.__stop()", null); } }); }
}

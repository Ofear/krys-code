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

/** Where the script of a skill runs on the phone: a worker of its own in an empty page that is never shown, so it does not hold up Krys while it works.
 *  It gets what it was handed, it can use fetch, and it reaches Krys' tools through one door. Each run gets a new page, and the page is gone when the run ends or the user stops the work. The same as skillbox.js. */
final class SkillBox implements Skills.Box {
    private static final String PAGE = "<html></html>";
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
                while (true) {
                    final Said s = said.poll(250, TimeUnit.MILLISECONDS);
                    if (s != null && s.what.equals("done")) return s.text;
                    if (s != null && s.what.equals("fail")) throw new Exception(s.text.isEmpty() ? "it has a mistake in it." : s.text);
                    if (door.stopped()) { stop(page[0]); throw new Exception("the user stopped it."); }
                    if (s == null) continue;
                    JSONObject args; try { args = new JSONObject(s.text); } catch (org.json.JSONException e) { args = new JSONObject(); }
                    String r; try { r = door.tool(s.name, args); } catch (Exception e) { r = "That didn't work: " + e.getMessage(); }
                    final String back = "window.__back(" + JSONObject.quote(s.id) + "," + JSONObject.quote(r == null ? "" : r) + ")";
                    main.post(new Runnable() { public void run() { if (page[0] != null) page[0].evaluateJavascript(back, null); } });
                }
            } finally { main.post(new Runnable() { public void run() { if (page[0] != null) { page[0].stopLoading(); page[0].destroy(); } } }); }
        }
    }

    private WebView open(final LinkedBlockingQueue<Said> said, final String code, final String input) {
        final WebView w = new WebView(c);
        w.getSettings().setJavaScriptEnabled(true);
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

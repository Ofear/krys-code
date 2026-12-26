package dev.ofir.companion;

import android.accessibilityservice.AccessibilityService;
import android.graphics.*;
import android.os.*;
import android.view.accessibility.*;
import java.io.ByteArrayOutputStream;
import java.lang.reflect.*;
import java.util.*;
import java.util.concurrent.*;

/** Android's accessibility bridge: reads what is on the screen and acts on it. It keeps nothing and runs only when asked, unless the user turns screen memory on. */
public final class ScreenService extends AccessibilityService {
    static volatile ScreenService live;
    private static final int MAX_ITEMS = 260, MAX_CHARS = 11000;
    private final List<AccessibilityNodeInfo> items = new ArrayList<>();
    private volatile float shotScale = 1;

    @Override protected void onServiceConnected() { live = this; }
    /** What the user does while showing something; null at any other time, and then nothing is looked at. */
    static volatile List<String> lesson;
    private String lastApp = "", typing = "";
    static List<String> watch() { ScreenService s = live; if (s != null) { s.lastApp = ""; s.typing = ""; } return lesson = Collections.synchronizedList(new ArrayList<String>()); }
    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        glance(e);
        List<String> l = lesson;
        if (l == null || e.getPackageName() == null || getPackageName().contentEquals(e.getPackageName()) || l.size() > 200) return;
        int t = e.getEventType();
        String pkg = e.getPackageName().toString();
        if (t == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            String title = String.join(" ", strings(e));
            if (pkg.contains("inputmethod") || pkg.equals("com.android.systemui") || (pkg + title).equals(lastApp)) return;
            lastApp = pkg + title;
            l.add("Now in " + app(pkg) + (title.isEmpty() ? "" : ", on: " + shorten(title)));
        } else if (t == AccessibilityEvent.TYPE_VIEW_CLICKED || t == AccessibilityEvent.TYPE_VIEW_LONG_CLICKED) {
            AccessibilityNodeInfo n = e.getSource();
            String what = n == null ? "" : fullLabel(n);
            if (what.isEmpty()) what = String.join(" ", strings(e));
            if (what.isEmpty() && e.getContentDescription() != null) what = e.getContentDescription().toString();
            typing = "";
            l.add((t == AccessibilityEvent.TYPE_VIEW_CLICKED ? "Tapped " : "Held ") + (what.isEmpty() ? "something without a name" : "\"" + shorten(what) + "\"") + " in " + app(pkg));
        } else if (t == AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED) {
            AccessibilityNodeInfo n = e.getSource();
            CharSequence hint = n == null ? null : n.getHintText();
            String where = hint == null ? "" : " in the field \"" + shorten(hint.toString()) + "\"", key = pkg + (n == null ? "" : String.valueOf(n.getViewIdResourceName())) + where;
            if (e.isPassword() || n != null && n.isPassword()) { if (!key.equals(typing)) l.add("Typed a password, which was not looked at"); typing = key; return; }
            String said = "Typed \"" + shorten(String.join(" ", strings(e))) + "\"" + where;
            if (key.equals(typing) && !l.isEmpty()) l.set(l.size() - 1, said); else l.add(said);
            typing = key;
        }
    }
    // ---- screen memory: only while the user has it on ----
    private HandlerThread reader; private Handler later; private long looked; private volatile boolean waiting; private String title = "", titleOf = "";
    private final Runnable look = new Runnable() { public void run() { waiting = false; looked = SystemClock.elapsedRealtime(); try { remember(); } catch (RuntimeException e) { note = "error: " + e; /* a window closed while being read */ } } };
    private void glance(AccessibilityEvent e) {
        if (!Brain.get(this).seeing()) return;
        if (reader == null) { reader = new HandlerThread("screen memory", android.os.Process.THREAD_PRIORITY_BACKGROUND); reader.start(); later = new Handler(reader.getLooper()); }
        if (e.getEventType() == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED && e.getPackageName() != null) { titleOf = e.getPackageName().toString(); List<String> t = strings(e); title = t.isEmpty() ? "" : shorten(t.get(0)); }
        // once things settle, and at most every eight seconds
        if (!waiting) { waiting = true; later.postDelayed(look, Math.max(1500, looked + 8000 - SystemClock.elapsedRealtime())); }
    }
    static volatile String note = ""; // names and sizes only, for finding faults
    private void remember() {
        Brain b = Brain.get(this);
        if (!b.seeing() || !((PowerManager) getSystemService(POWER_SERVICE)).isInteractive() || ((android.app.KeyguardManager) getSystemService(KEYGUARD_SERVICE)).isKeyguardLocked()) { note = "locked, dark or off"; return; }
        android.content.pm.ResolveInfo h = getPackageManager().resolveActivity(new android.content.Intent(android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_HOME), android.content.pm.PackageManager.MATCH_DEFAULT_ONLY); String home = h == null || h.activityInfo.packageName.equals("com.android.settings") ? "" : h.activityInfo.packageName; // Settings has a stand-in home screen
        StringBuilder l = new StringBuilder();
        for (AccessibilityNodeInfo r : roots()) {
            String pkg = name(r).toString(); if (pkg.equals(getPackageName()) || pkg.equals("com.android.systemui") || pkg.equals(home) || pkg.contains("inputmethod")) { l.append(pkg).append(" skipped; "); continue; }
            StringBuilder t = new StringBuilder(); words(r, t, 0); String app = app(pkg), w = pkg.equals(titleOf) && !title.equals(app) ? title : "";
            l.append(pkg).append(b.screens.add(app, pkg, w, t.toString()) == null ? " nothing new of " : " kept, ").append(t.length()).append("; ");
        }
        note = l + ScreenNote.last;
    }
    private static void words(AccessibilityNodeInfo n, StringBuilder b, int depth) {
        if (n == null || depth > 60 || b.length() > 9000 || !n.isVisibleToUser() || n.isPassword()) return;
        String s = label(n); if (s.length() > 1 && !(b.length() > s.length() && b.indexOf(s + "\n") >= 0)) b.append(s.length() > 1500 ? s.substring(0, 1500) : s).append('\n');
        for (int i = 0; i < n.getChildCount(); i++) words(n.getChild(i), b, depth + 1);
    }
    private static List<String> strings(AccessibilityEvent e) { List<String> o = new ArrayList<>(); for (CharSequence s : e.getText()) if (s != null && s.length() > 0) o.add(s.toString()); return o; }
    private static String shorten(String s) { s = s.replaceAll("\\s+", " ").trim(); return s.length() > 120 ? s.substring(0, 120) + "…" : s; }
    private String app(String pkg) { try { return String.valueOf(getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(pkg, 0))); } catch (android.content.pm.PackageManager.NameNotFoundException x) { return pkg; } }
    @Override public void onInterrupt() { }
    @Override public boolean onUnbind(android.content.Intent i) { live = null; return super.onUnbind(i); }
    @Override public void onDestroy() { live = null; super.onDestroy(); }

    // ---- reading ----

    /** The app windows on screen, front first, without the crystal's own. */
    private List<AccessibilityNodeInfo> roots() {
        List<AccessibilityNodeInfo> out = new ArrayList<>();
        Point size = screen();
        try {
            for (AccessibilityWindowInfo w : getWindows()) {
                AccessibilityNodeInfo r = w.getRoot();
                if (r == null) continue;
                Rect b = new Rect();
                w.getBoundsInScreen(b);
                boolean overlay = getPackageName().contentEquals(name(r)) && w.getType() != AccessibilityWindowInfo.TYPE_APPLICATION;
                boolean shade = w.getType() == AccessibilityWindowInfo.TYPE_SYSTEM && b.height() > size.y / 2; // notifications, quick settings
                if (!overlay && (w.getType() == AccessibilityWindowInfo.TYPE_APPLICATION || shade)) out.add(r);
                if (shade) break; // it covers what is behind it
            }
        } catch (RuntimeException e) { /* a window closed while being read */ }
        if (out.isEmpty()) { AccessibilityNodeInfo r = getRootInActiveWindow(); if (r != null) out.add(r); }
        return out;
    }

    private static CharSequence name(AccessibilityNodeInfo n) { return n.getPackageName() == null ? "" : n.getPackageName(); }

    String app() { List<AccessibilityNodeInfo> r = roots(); return r.isEmpty() ? "" : name(r.get(0)).toString(); }

    Point screen() {
        Point p = new Point();
        ((android.view.WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealSize(p);
        return p;
    }

    static String label(AccessibilityNodeInfo n) {
        if (n.isPassword()) return "password";
        CharSequence t = n.getText(), d = n.getContentDescription();
        String s = t != null && t.length() > 0 ? t.toString() : d != null ? d.toString() : "";
        return s.replaceAll("\\s+", " ").trim();
    }

    /** A control's own words, or those of what is inside it (a button is often a box around its text). */
    static String fullLabel(AccessibilityNodeInfo n) {
        StringBuilder b = new StringBuilder(label(n));
        CharSequence d = n.getContentDescription();
        if (d != null && b.indexOf(d.toString()) < 0) b.append(' ').append(d);
        if (n.getViewIdResourceName() != null) b.append(' ').append(n.getViewIdResourceName().replaceAll(".*/", "").replace('_', ' '));
        gather(n, b, 0);
        return b.toString().trim();
    }
    private static void gather(AccessibilityNodeInfo n, StringBuilder b, int depth) {
        for (int i = 0; i < n.getChildCount() && depth < 4 && b.length() < 200; i++) {
            AccessibilityNodeInfo c = n.getChild(i);
            if (c == null) continue;
            String s = label(c);
            if (!s.isEmpty() && b.indexOf(s) < 0) b.append(' ').append(s);
            gather(c, b, depth + 1);
        }
    }

    synchronized String describe() {
        items.clear();
        StringBuilder b = new StringBuilder();
        for (AccessibilityNodeInfo r : roots()) {
            b.append("App: ").append(name(r)).append('\n');
            walk(r, b, 0);
        }
        if (b.length() == 0) return "Nothing readable is on the screen.";
        if (b.length() >= MAX_CHARS || items.size() >= MAX_ITEMS) b.append("(more below; scroll to see it)\n");
        return b.toString();
    }

    private void walk(AccessibilityNodeInfo n, StringBuilder b, int depth) {
        if (n == null || depth > 60 || b.length() >= MAX_CHARS || items.size() >= MAX_ITEMS || !n.isVisibleToUser()) return;
        String s = label(n);
        boolean control = n.isClickable() || n.isEditable() || n.isCheckable() || n.isLongClickable();
        if (control || !s.isEmpty()) {
            String kind = n.isEditable() ? "field" : n.isCheckable() ? "switch" : control ? "button" : "text";
            if (s.isEmpty() && !n.isEditable()) {
                s = fullLabel(n);
                if (s.length() > 60) s = s.substring(0, 60);
            }
            if (s.length() > 700) s = s.substring(0, 700) + "…";
            if (control) { items.add(n); b.append('[').append(items.size()).append("] "); }
            b.append(kind).append(' ');
            if (n.isPassword()) b.append("(password, off limits)"); else b.append('"').append(s).append('"');
            if (n.isCheckable()) b.append(n.isChecked() ? " on" : " off");
            if (n.isSelected()) b.append(" selected");
            if (n.isFocused() && n.isEditable()) b.append(" focused");
            if (!n.isEnabled()) b.append(" disabled");
            b.append('\n');
        }
        for (int i = 0; i < n.getChildCount(); i++) walk(n.getChild(i), b, depth + 1);
    }

    /** The first text field of the latest reading, the one with the cursor if there is one. */
    synchronized AccessibilityNodeInfo field() {
        AccessibilityNodeInfo first = null;
        for (AccessibilityNodeInfo n : items) if (n.isEditable() && !n.isPassword()) { if (n.isFocused()) return n; if (first == null) first = n; }
        return first;
    }
    /** The control with this number from the latest reading, or null if it is gone. */
    synchronized AccessibilityNodeInfo item(int id) {
        if (id < 1 || id > items.size()) return null;
        AccessibilityNodeInfo n = items.get(id - 1);
        return n.refresh() ? n : null;
    }

    /** The smallest labelled thing under a point. */
    AccessibilityNodeInfo at(int x, int y) {
        AccessibilityNodeInfo best = null;
        for (AccessibilityNodeInfo r : roots()) if ((best = under(r, x, y, 0)) != null) break;
        return best;
    }
    private AccessibilityNodeInfo under(AccessibilityNodeInfo n, int x, int y, int depth) {
        Rect b = new Rect();
        n.getBoundsInScreen(b);
        if (depth > 60 || !n.isVisibleToUser() || !b.contains(x, y)) return null;
        for (int i = n.getChildCount() - 1; i >= 0; i--) {
            AccessibilityNodeInfo c = n.getChild(i), f = c == null ? null : under(c, x, y, depth + 1);
            if (f != null) return f;
        }
        if ("android.webkit.WebView".contentEquals(n.getClassName() == null ? "" : n.getClassName())) { AccessibilityNodeInfo[] f = new AccessibilityNodeInfo[1]; inPage(n, x, y, new long[]{Long.MAX_VALUE, 0}, f, 0); if (f[0] != null) return f[0]; }
        return n.isClickable() || !label(n).isEmpty() ? n : null;
    }
    /** On a web page something can sit outside the box of what contains it, as dialogs do. So everything is looked at, and the smallest match wins. */
    private void inPage(AccessibilityNodeInfo n, int x, int y, long[] best, AccessibilityNodeInfo[] found, int depth) {
        for (int i = 0; i < n.getChildCount() && depth < 60 && best[1] < 3000; i++) {
            AccessibilityNodeInfo c = n.getChild(i);
            if (c == null) continue;
            best[1]++;
            Rect b = new Rect(); c.getBoundsInScreen(b);
            long area = (long) b.width() * b.height();
            if (b.contains(x, y) && area < best[0] && c.isVisibleToUser() && (c.isClickable() || c.isEditable() || !label(c).isEmpty())) { best[0] = area; found[0] = c; }
            inPage(c, x, y, best, found, depth + 1);
        }
    }

    /** The main text of the page, line by line, without buttons and menus. */
    List<String> pageText() {
        List<String> out = new ArrayList<>();
        List<AccessibilityNodeInfo> r = roots();
        if (r.isEmpty()) return out;
        AccessibilityNodeInfo main = scroller(r.get(0));
        lines(main == null ? r.get(0) : main, out, false, 0);
        return out;
    }
    private void lines(AccessibilityNodeInfo n, List<String> out, boolean inButton, int depth) {
        if (n == null || depth > 60 || !n.isVisibleToUser() || n.isEditable() || n.isPassword()) return;
        inButton |= n.isClickable();
        String s = label(n);
        if (n.getChildCount() == 0 && s.length() > 1 && (!inButton || s.length() >= 30) && (out.isEmpty() || !out.get(out.size() - 1).equals(s))) out.add(s);
        for (int i = 0; i < n.getChildCount(); i++) lines(n.getChild(i), out, inButton, depth + 1);
    }

    /** Pages and rows that only go sideways. Often they are the largest thing on the screen, with the list inside them. */
    private static boolean across(AccessibilityNodeInfo n) {
        List<AccessibilityNodeInfo.AccessibilityAction> l = n.getActionList(); String c = String.valueOf(n.getClassName());
        if (l.contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_DOWN) || l.contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_UP)) return false;
        return c.contains("ViewPager") || c.contains("HorizontalScrollView") || l.contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_RIGHT) || l.contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_LEFT);
    }

    private AccessibilityNodeInfo scroller(AccessibilityNodeInfo root) {
        AccessibilityNodeInfo best = null;
        long area = 0;
        ArrayDeque<AccessibilityNodeInfo> q = new ArrayDeque<>();
        q.add(root);
        for (int seen = 0; !q.isEmpty() && seen < 2500; seen++) {
            AccessibilityNodeInfo n = q.poll();
            Rect b = new Rect();
            n.getBoundsInScreen(b);
            long a = (long) b.width() * b.height();
            if (n.isScrollable() && n.isVisibleToUser() && a > area && !across(n)) { area = a; best = n; }
            for (int i = 0; i < n.getChildCount(); i++) { AccessibilityNodeInfo c = n.getChild(i); if (c != null) q.add(c); }
        }
        return best;
    }

    // ---- acting ----

    boolean tap(AccessibilityNodeInfo n, boolean hold) {
        int act = hold ? AccessibilityNodeInfo.ACTION_LONG_CLICK : AccessibilityNodeInfo.ACTION_CLICK;
        AccessibilityNodeInfo p = n;
        for (int i = 0; p != null && i < 5; i++, p = p.getParent())
            if ((hold ? p.isLongClickable() : p.isClickable()) && p.performAction(act)) return true;
        Rect b = new Rect();
        n.getBoundsInScreen(b);
        return touch(b.centerX(), b.centerY(), b.centerX(), b.centerY(), hold ? 700 : 60);
    }

    boolean tapShot(int x, int y) { return touch(px(x), px(y), px(x), px(y), 60); }
    int px(int shot) { return Math.round(shot * shotScale); }

    /** One finger along a line. GestureDescription is API 24, so it is reached by reflection. */
    private boolean touch(float x0, float y0, float x1, float y1, long ms) {
        try {
            Path path = new Path();
            path.moveTo(x0, y0);
            if (x0 != x1 || y0 != y1) path.lineTo(x1, y1);
            Class<?> stroke = Class.forName("android.accessibilityservice.GestureDescription$StrokeDescription");
            Class<?> builder = Class.forName("android.accessibilityservice.GestureDescription$Builder");
            Object b = builder.newInstance();
            builder.getMethod("addStroke", stroke).invoke(b, stroke.getConstructor(Path.class, long.class, long.class).newInstance(path, 0L, ms));
            Object gesture = builder.getMethod("build").invoke(b);
            Object ok = AccessibilityService.class.getMethod("dispatchGesture", gesture.getClass(),
                    Class.forName("android.accessibilityservice.AccessibilityService$GestureResultCallback"), Handler.class).invoke(this, gesture, null, null);
            Thread.sleep(ms + 120);
            return Boolean.TRUE.equals(ok);
        } catch (Exception e) { return false; }
    }

    boolean scroll(String direction) { return scroll(direction, null, null); }
    /** in: something inside the row or list that should move, and at: where it was at first. Without them, the main part of the screen. */
    boolean scroll(String direction, AccessibilityNodeInfo in, Rect at) {
        boolean forward = direction.equals("down") || direction.equals("right"), sideways = direction.equals("left") || direction.equals("right");
        List<AccessibilityNodeInfo> r = roots(); AccessibilityNodeInfo s = null;
        if (!sideways) { for (AccessibilityNodeInfo p = in; p != null && s == null; p = p.getParent()) if (p.isScrollable() && !across(p)) s = p; if (s == null && !r.isEmpty()) s = scroller(r.get(0)); }
        if (s != null) return s.performAction(forward ? AccessibilityNodeInfo.ACTION_SCROLL_FORWARD : AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD);
        Point p = screen(); float a = forward ? 0.75f : 0.3f, b = forward ? 0.3f : 0.75f, y = at == null ? p.y * 0.5f : Math.max(1, Math.min(p.y - 1, at.centerY()));
        return sideways ? touch(p.x * a, y, p.x * b, y, 260) : touch(p.x * 0.5f, p.y * a, p.x * 0.5f, p.y * b, 320);
    }

    /** The field with the cursor. */
    AccessibilityNodeInfo focused() { for (AccessibilityNodeInfo r : roots()) { AccessibilityNodeInfo f = r.findFocus(AccessibilityNodeInfo.FOCUS_INPUT); if (f != null) return f; } return null; }
    boolean fill(AccessibilityNodeInfo n, String text) {
        Bundle b = new Bundle();
        b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        n.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        return n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b);
    }

    boolean enter(AccessibilityNodeInfo n) { return n.performAction(0x01020054); } // accessibilityActionImeEnter, API 30

    /** A screenshot as JPEG, at most 1280 pixels long. Android 11 and later. */
    byte[] shot() throws Exception { return shot(1280, 78, true); }
    /** forTouch: later taps are given in this picture's pixels. A picture only for looking must not change that. */
    synchronized byte[] shot(int max, int quality, boolean forTouch) throws Exception {
        for (int attempt = 0; ; attempt++) {
            final BlockingQueue<Object> box = new LinkedBlockingQueue<>(); // keeps an answer that comes before we wait for it
            Class<?> cb = Class.forName("android.accessibilityservice.AccessibilityService$TakeScreenshotCallback");
            Object proxy = Proxy.newProxyInstance(cb.getClassLoader(), new Class<?>[]{cb}, new InvocationHandler() {
                public Object invoke(Object me, Method m, Object[] a) {
                    if (m.getName().equals("onSuccess") || m.getName().equals("onFailure")) box.offer(a[0]);
                    else if (m.getName().equals("equals")) return me == a[0];
                    else if (m.getName().equals("hashCode")) return System.identityHashCode(me);
                    else if (m.getName().equals("toString")) return "screenshot";
                    return null;
                }
            });
            AccessibilityService.class.getMethod("takeScreenshot", int.class, Executor.class, cb).invoke(this, 0, new Executor() {
                public void execute(final Runnable r) { new Thread(r).start(); }
            }, proxy);
            Object r = box.poll(5, TimeUnit.SECONDS);
            if ((r == null || r instanceof Integer && ((Integer) r == 1 || (Integer) r == 3)) && attempt < 2) { Thread.sleep(1100); continue; } // asked again too soon, or the system was busy
            if (r == null || r instanceof Integer) throw new Exception(r == null || (Integer) r != 6 ? "The system gave no picture (" + (r == null ? "no answer" : "code " + r) + "). Use read_screen, or try again." : "This screen can't be captured. The app blocks screenshots.");
            Object hw = r.getClass().getMethod("getHardwareBuffer").invoke(r);
            Bitmap g = (Bitmap) Bitmap.class.getMethod("wrapHardwareBuffer", hw.getClass(), Class.forName("android.graphics.ColorSpace"))
                    .invoke(null, hw, r.getClass().getMethod("getColorSpace").invoke(r));
            Bitmap full = g.copy(Bitmap.Config.ARGB_8888, false);
            hw.getClass().getMethod("close").invoke(hw);
            float k = Math.max(1, Math.max(full.getWidth(), full.getHeight()) / (float) max); if (forTouch) shotScale = k;
            Bitmap small = Bitmap.createScaledBitmap(full, Math.round(full.getWidth() / k), Math.round(full.getHeight() / k), true);
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            small.compress(Bitmap.CompressFormat.JPEG, quality, o);
            return o.toByteArray();
        }
    }
}

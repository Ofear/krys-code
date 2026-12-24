package dev.ofir.companion;

import android.app.Notification;
import android.content.*;
import android.os.Bundle;
import android.service.notification.*;
import java.util.*;
import org.json.*;

/** Sees notifications arrive, once the user allows it. It passes on the ones a standing task waits for, and holds the rest back while the user wants quiet.
 *  Nothing is kept except the list of what was held, and that only until it has been shown. */
public final class Notices extends NotificationListenerService {
    static volatile Notices live;
    interface Ear { void notice(String app, String title, String text); }
    static volatile Ear ear;
    private static final List<String[]> held = Collections.synchronizedList(new ArrayList<String[]>());
    private static final Set<String> ALWAYS = new HashSet<>(Arrays.asList(Notification.CATEGORY_CALL, Notification.CATEGORY_ALARM, Notification.CATEGORY_NAVIGATION, "missed_call", "stopwatch"));

    static boolean on(Context c) { String s = android.provider.Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners"); return s != null && s.contains(c.getPackageName() + "/"); }
    /** Android sometimes forgets to reconnect after an update; this asks it to. */
    static void wake(Context c) { if (on(c) && live == null) try { requestRebind(new ComponentName(c, Notices.class)); } catch (RuntimeException e) { /* next time */ } }
    @Override public void onListenerConnected() { live = this; }
    @Override public void onListenerDisconnected() { live = null; }

    static void hold(Context c, int minutes, List<String> except) {
        SharedPreferences p = new Prefs(c).sp;
        if (minutes == 0) { p.edit().remove("holdUntil").putBoolean("holdShow", false).apply(); return; }
        p.edit().putLong("holdUntil", System.currentTimeMillis() + minutes * 60000L).putString("holdExcept", new JSONArray(except).toString()).putBoolean("holdShow", true).apply();
        held.clear();
    }
    static String list() {
        StringBuilder b = new StringBuilder();
        synchronized (held) { for (String[] n : held) if (b.length() < 5000) b.append(b.length() > 0 ? "\n" : "").append("• ").append(n[0]).append(": ").append(n[1]).append(n[2].isEmpty() ? "" : ": " + (n[2].length() > 160 ? n[2].substring(0, 160) + "…" : n[2])); }
        return b.length() == 0 ? "Nothing was held." : b.toString();
    }
    static int count() { return held.size(); }
    /** The quiet is over: what was held, once. Null when there is nothing to say. */
    static String over(Context c, long now) {
        SharedPreferences p = new Prefs(c).sp;
        if (!p.getBoolean("holdShow", false) || now < p.getLong("holdUntil", 0)) return null;
        p.edit().putBoolean("holdShow", false).remove("holdUntil").apply();
        String l = held.isEmpty() ? null : list();
        held.clear();
        return l;
    }

    private String app(String pkg) { try { return String.valueOf(getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(pkg, 0))); } catch (android.content.pm.PackageManager.NameNotFoundException e) { return pkg; } }
    private static String s(CharSequence c) { return c == null ? "" : c.toString().trim(); }

    @Override public void onNotificationPosted(StatusBarNotification n) {
        Notification x = n.getNotification();
        if (n.getPackageName().equals(getPackageName()) || n.isOngoing() || !n.isClearable()) return;
        Bundle e = x.extras;
        String app = app(n.getPackageName()), title = s(e.getCharSequence(Notification.EXTRA_TITLE)), text = s(e.getCharSequence(Notification.EXTRA_BIG_TEXT));
        if (text.isEmpty()) text = s(e.getCharSequence(Notification.EXTRA_TEXT));
        SharedPreferences p = new Prefs(this).sp;
        long left = p.getLong("holdUntil", 0) - System.currentTimeMillis();
        boolean group = (x.flags & Notification.FLAG_GROUP_SUMMARY) != 0;
        if (left > 1000 && !(group && company(n, p.getString("holdExcept", ""))) && !(x.category != null && ALWAYS.contains(x.category)) && !let(p.getString("holdExcept", ""), app + " " + title + " " + text)) {
            snoozeNotification(n.getKey(), left);
            if (!group && !(title + text).isEmpty()) { synchronized (held) { for (Iterator<String[]> i = held.iterator(); i.hasNext(); ) if (i.next()[3].equals(n.getKey() + text)) i.remove(); held.add(new String[]{app, title, text, n.getKey() + text}); if (held.size() > 200) held.remove(0); } }
        }
        Ear k = ear;
        if (k != null && !group && !(title + text).isEmpty()) k.notice(app, title, text);
    }
    /** A group's heading takes its whole group with it when held, so it stays while something under it may be seen. */
    private boolean company(StatusBarNotification head, String except) {
        try {
            for (StatusBarNotification o : getActiveNotifications()) {
                if (o.getKey().equals(head.getKey()) || !o.getGroupKey().equals(head.getGroupKey())) continue;
                Bundle e = o.getNotification().extras;
                if (let(except, app(o.getPackageName()) + " " + s(e.getCharSequence(Notification.EXTRA_TITLE)) + " " + s(e.getCharSequence(Notification.EXTRA_TEXT)) + " " + s(e.getCharSequence(Notification.EXTRA_BIG_TEXT)))) return true;
            }
        } catch (RuntimeException e) { /* gone meanwhile */ }
        return false;
    }
    private static boolean let(String except, String all) {
        try { JSONArray l = new JSONArray(except); for (int i = 0; i < l.length(); i++) if (all.toLowerCase(Locale.ROOT).contains(l.getString(i).toLowerCase(Locale.ROOT))) return true; } catch (JSONException e) { /* none */ }
        return false;
    }
}

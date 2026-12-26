package dev.ofir.companion;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import org.json.*;

/** Finds a newer Krys on its website and installs it over this one. Android itself refuses anything not signed with the same key. */
public final class Updates extends BroadcastReceiver {
    static final String FEED = "https://ofear.github.io/krys/latest.json";
    static volatile JSONObject ready; // { version, code, url, sha256 }, when there is something newer
    private static volatile long asked;

    private static volatile int length, size;
    private static InputStream open(String url) throws IOException {
        for (int i = 0; i < 6; i++) { // GitHub sends downloads on to another server
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(30000);
            int s = c.getResponseCode();
            if (s == 200) { length = c.getContentLength(); return c.getInputStream(); }
            String to = c.getHeaderField("Location");
            if (s / 100 != 3 || to == null || !(url = new URL(new URL(url), to).toString()).startsWith("https:")) throw new IOException("The update can't be downloaded right now.");
        }
        throw new IOException("The update can't be downloaded right now.");
    }
    private static byte[] all(InputStream in, int max, Runnable step) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > max) throw new IOException("The update is too large."); if (step != null) { size = o.size(); step.run(); } }
        in.close();
        return o.toByteArray();
    }

    /** idle, checking, newest, loading, ready, failed: the same words as on the computer. */
    static volatile String state = "idle", why = "";
    static volatile int percent;
    static volatile long at; // when a look last worked
    static JSONObject view() throws JSONException { JSONObject a = ready; return new JSONObject().put("state", state).put("next", a == null ? "" : a.optString("version")).put("percent", percent).put("at", at).put("why", why).put("self", true).put("own", true); }

    /** Blocking. Looks now. */
    static void check(Runnable changed) {
        synchronized (Updates.class) { if (state.equals("checking") || state.equals("loading")) return; state = "checking"; why = ""; }
        changed.run();
        try {
            JSONObject a = new JSONObject(new String(all(open(FEED + "?" + System.currentTimeMillis() / 60000), 100000, null), "UTF-8")).getJSONObject("android");
            boolean more = a.getInt("code") > BuildConfig.VERSION_CODE; if (more && !a.getString("url").startsWith("https://github.com/Ofear/krys-code/releases/")) throw new JSONException("not ours");
            ready = more ? a : null; asked = at = System.currentTimeMillis(); state = more ? "ready" : "newest";
        } catch (Exception e) {
            why = e instanceof UnknownHostException || e instanceof ConnectException || e instanceof SocketTimeoutException || e instanceof SocketException ? "No connection to the update server" : "The update server gave no usable answer"; state = ready != null ? "ready" : "failed";
        }
        changed.run();
    }
    /** At most every so often, in the background. */
    static void look(final Runnable changed, final long every) {
        if (System.currentTimeMillis() - asked < every) return;
        asked = System.currentTimeMillis();
        new Thread(new Runnable() { public void run() { check(changed); if (state.equals("failed")) asked = System.currentTimeMillis() - every + 600000; } }, "updates").start(); // offline: again in ten minutes
    }

    /** Blocking. */
    static void install(Context c, final Runnable changed) throws Exception {
        JSONObject a = ready;
        if (a == null) throw new Exception("Krys is up to date.");
        synchronized (Updates.class) { if (state.equals("loading")) return; state = "loading"; percent = 0; why = ""; }
        changed.run();
        try { install(c, a, changed); }
        catch (Exception e) { why = "The update didn\u2019t finish"; throw e instanceof IOException && !String.valueOf(e.getMessage()).contains("pdate") ? new Exception("The download stopped. Check the connection and try again.") : e; }
        finally { state = "ready"; changed.run(); }
    }
    private static void install(Context c, JSONObject a, final Runnable changed) throws Exception {
        byte[] apk = all(open(a.getString("url")), 60 << 20, new Runnable() { public void run() { int p = length > 0 ? (int) Math.min(100, size * 100L / length) : 0; if (p >= percent + 4) { percent = p; changed.run(); } } });
        StringBuilder h = new StringBuilder();
        for (byte x : MessageDigest.getInstance("SHA-256").digest(apk)) h.append(String.format("%02x", x));
        if (!h.toString().equalsIgnoreCase(a.getString("sha256"))) throw new Exception("The download was damaged. Try again.");
        PackageInstaller p = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams s = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        s.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) s.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        PackageInstaller.Session i = p.openSession(p.createSession(s));
        try (OutputStream o = i.openWrite("krys", 0, apk.length)) { o.write(apk); i.fsync(o); }
        i.commit(PendingIntent.getBroadcast(c, 9, new Intent(c, Updates.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        i.close();
    }

    @Override public void onReceive(Context c, Intent i) {
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT); if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        else if (s != PackageInstaller.STATUS_SUCCESS && s != PackageInstaller.STATUS_FAILURE_ABORTED) android.widget.Toast.makeText(c, "The update wasn't installed. " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE), android.widget.Toast.LENGTH_LONG).show();
    }
}

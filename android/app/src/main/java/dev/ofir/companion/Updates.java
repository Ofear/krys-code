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

    private static InputStream open(String url) throws IOException {
        for (int i = 0; i < 6; i++) { // GitHub sends downloads on to another server
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(30000);
            int s = c.getResponseCode();
            if (s == 200) return c.getInputStream();
            String to = c.getHeaderField("Location");
            if (s / 100 != 3 || to == null || !(url = new URL(new URL(url), to).toString()).startsWith("https:")) throw new IOException("The update can't be downloaded right now.");
        }
        throw new IOException("The update can't be downloaded right now.");
    }
    private static byte[] all(InputStream in, int max) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > max) throw new IOException("The update is too large."); }
        in.close();
        return o.toByteArray();
    }

    /** At most every six hours. */
    static void look(final Runnable found) {
        if (System.currentTimeMillis() - asked < 6 * 3600000L) return;
        asked = System.currentTimeMillis();
        new Thread(new Runnable() { public void run() {
            try {
                JSONObject a = new JSONObject(new String(all(open(FEED), 100000), "UTF-8")).getJSONObject("android");
                if (a.getInt("code") > BuildConfig.VERSION_CODE && a.getString("url").startsWith("https://github.com/Ofear/krys-code/releases/")) { ready = a; found.run(); }
            } catch (Exception e) { /* next time */ }
        } }).start();
    }

    /** Blocking. */
    static void install(Context c) throws Exception {
        JSONObject a = ready;
        if (a == null) throw new Exception("Krys is up to date.");
        byte[] apk = all(open(a.getString("url")), 60 << 20);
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

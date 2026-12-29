package dev.ofir.companion;

import android.content.*;

/** Brings the crystal back after the phone restarts, unless the user turned that off, and after an update when it was there before. */
public final class Boot extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        boolean updated = Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction());
        if (!updated && !Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) || CompanionService.running) return;
        if (!(updated ? new Prefs(c).on("up", false) : new Prefs(c).on("startup", true)) || !android.provider.Settings.canDrawOverlays(c)) return;
        try { CompanionService.start(c, CompanionService.BOOT); } catch (RuntimeException e) { android.util.Log.w("Krys", "not started with the phone: " + e); }
    }
}

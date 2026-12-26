package dev.ofir.companion;

import android.content.*;

/** Brings the crystal back after the phone restarts, unless the user turned that off. */
public final class Boot extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) || CompanionService.running) return;
        if (!new Prefs(c).on("startup", true) || !android.provider.Settings.canDrawOverlays(c)) return;
        try { CompanionService.start(c, CompanionService.BOOT); } catch (RuntimeException e) { android.util.Log.w("Krys", "not started with the phone: " + e); }
    }
}

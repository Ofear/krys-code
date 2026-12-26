package dev.ofir.companion;

import android.app.Activity;

/** Android gives the microphone only to what the user has open. After the phone restarts the crystal was started by the phone, so the first tap passes through this empty screen for a moment. */
public class MicActivity extends Activity {
    private boolean done;
    @Override protected void onResume() {
        super.onResume();
        if (!done) { done = true; try { CompanionService.start(this, CompanionService.MIC); } catch (RuntimeException e) { /* the crystal goes on after a moment */ } }
        getWindow().getDecorView().postDelayed(new Runnable() { public void run() { finish(); overridePendingTransition(0, 0); } }, 250);
    }
}

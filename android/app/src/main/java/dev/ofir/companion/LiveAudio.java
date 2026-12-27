package dev.ofir.companion;

import android.content.Context;
import android.media.*;
import android.media.audiofx.*;
import android.os.Build;
import java.util.concurrent.LinkedBlockingQueue;

/** An open microphone and a voice at the same time, set up like a phone call so that Android takes Krys' own voice out of what it hears. */
final class LiveAudio {
    interface Listener { void mic(byte[] pcm); void micLevel(float l); void voiceLevel(float l); void failed(); }
    private static final int RATE = 24000, STEP = 1920; // 40 ms
    private final AudioManager am;
    private final Listener listener;
    private final Echo echo;
    private final LinkedBlockingQueue<byte[]> queue = new LinkedBlockingQueue<>();
    private final int before;
    private volatile boolean quit;
    private volatile long queued;

    LiveAudio(Context c, boolean futuristic, Listener l) {
        am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); listener = l; echo = futuristic ? new Echo() : null;
        before = am.getMode();
        am.setMode(AudioManager.MODE_IN_COMMUNICATION);
        route();
        new Thread(new Runnable() { public void run() { record(); } }, "live-mic").start();
        new Thread(new Runnable() { public void run() { play(); } }, "live-voice").start();
    }

    /** Calls go to the earpiece by default. Glasses or a headset come first, then the loudspeaker. */
    private void route() {
        if (Build.VERSION.SDK_INT >= 31) {
            AudioDeviceInfo best = null; int rank = -1;
            for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                int t = d.getType(), r = t == AudioDeviceInfo.TYPE_USB_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADSET ? 5 : t == AudioDeviceInfo.TYPE_BLE_HEADSET ? 4 : t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ? 3 : t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_USB_DEVICE ? 2 : t == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER ? 1 : 0;
                if (r > rank) { rank = r; best = d; }
            }
            if (best != null) am.setCommunicationDevice(best);
        } else {
            boolean headset = false;
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) { int t = d.getType(); headset |= t == AudioDeviceInfo.TYPE_USB_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES; }
            am.setSpeakerphoneOn(!headset);
        }
    }

    private void record() {
        AudioRecord rec = null; AcousticEchoCanceler aec = null; NoiseSuppressor ns = null;
        try {
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, STEP * 8));
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException();
            if (AcousticEchoCanceler.isAvailable()) { aec = AcousticEchoCanceler.create(rec.getAudioSessionId()); if (aec != null) aec.setEnabled(true); }
            if (NoiseSuppressor.isAvailable()) { ns = NoiseSuppressor.create(rec.getAudioSessionId()); if (ns != null) ns.setEnabled(true); }
            rec.startRecording();
            if (rec.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException();
            while (!quit) {
                byte[] b = new byte[STEP]; int n = 0;
                while (n < STEP) { int r = rec.read(b, n, STEP - n); if (r <= 0) throw new IllegalStateException(); n += r; }
                listener.mic(b); listener.micLevel((float) ((20 * Math.log10(Math.max(rms(b, 0, STEP), 1)) - 38) / 34));
            }
        } catch (RuntimeException e) { if (!quit) listener.failed(); }
        finally { if (aec != null) aec.release(); if (ns != null) ns.release(); if (rec != null) rec.release(); }
    }

    void add(byte[] pcm) { if (pcm.length == 0) return; queued += pcm.length; queue.add(pcm); }
    /** The user cut in: speech that is waiting is dropped. */
    void trim() { if (queued > RATE * 2) hush(); }
    void hush() { queue.clear(); queued = 0; }

    private void play() {
        AudioTrack t = null;
        try {
            int size = Math.max(AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT), STEP * 3);
            t = new AudioTrack(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build(),
                    new AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build(), size, AudioTrack.MODE_STREAM, AudioManager.AUDIO_SESSION_ID_GENERATE);
            t.play();
            while (!quit) {
                byte[] b = queue.poll(200, java.util.concurrent.TimeUnit.MILLISECONDS);
                if (b == null) { listener.voiceLevel(0); continue; }
                queued = Math.max(0, queued - b.length);
                if (echo != null) echo.apply(b);
                for (int i = 0; i < b.length && !quit; i += 960) { int n = Math.min(960, b.length - i) & ~1; listener.voiceLevel((float) Math.min(1, rms(b, i, n) / 6000)); if (t.write(b, i, n) < 0) return; }
            }
        } catch (InterruptedException e) { /* stopped */ }
        finally { if (t != null) { try { t.pause(); t.flush(); } catch (IllegalStateException e) { /* over */ } t.release(); } }
    }
    private static double rms(byte[] b, int at, int n) { double s = 0; for (int k = at; k + 1 < at + n; k += 2) { int v = (b[k] & 255) | b[k + 1] << 8; s += (double) v * v; } return Math.sqrt(s / Math.max(1, n / 2)); }

    void quit() {
        if (quit) return;
        quit = true;
        if (Build.VERSION.SDK_INT >= 31) am.clearCommunicationDevice(); else am.setSpeakerphoneOn(false);
        am.setMode(before);
    }
}

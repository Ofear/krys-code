package dev.ofir.companion;

import android.media.*;
import java.util.concurrent.LinkedBlockingQueue;

/** Plays streamed 24 kHz speech and reports its loudness, so the crystal can glow with the real voice. */
final class Player extends Thread {
    interface Listener { void onStart(); void onLevel(float level); void onSentencePlayed(); }
    private static final byte[] MARK = new byte[0];
    private static final int RATE = 24000, STEP = 960; // 20 ms
    private final LinkedBlockingQueue<byte[]> queue = new LinkedBlockingQueue<>();
    private final Echo echo;
    private final Listener listener;
    private volatile boolean quit;

    Player(boolean futuristic, Listener l) { super("player"); echo = futuristic ? new Echo() : null; listener = l; }
    void add(byte[] pcm) { if (pcm.length > 0) queue.add(pcm); }
    void mark() { queue.add(MARK); }
    void quit() { quit = true; interrupt(); }

    @Override public void run() {
        AudioTrack t = null;
        try {
            int size = Math.max(AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT), STEP * 8);
            t = new AudioTrack(AudioManager.STREAM_MUSIC, RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT, size, AudioTrack.MODE_STREAM);
            t.play();
            boolean started = false;
            while (!quit) {
                byte[] b = queue.take();
                if (b == MARK) {
                    if (queue.isEmpty()) t.write(new byte[size], 0, size); // pushes the last words out of the buffer
                    listener.onSentencePlayed();
                    continue;
                }
                if (echo != null) echo.apply(b);
                if (!started) { started = true; listener.onStart(); }
                for (int i = 0; i < b.length && !quit; i += STEP) {
                    int n = Math.min(STEP, b.length - i) & ~1;
                    double sum = 0;
                    for (int k = i; k + 1 < i + n; k += 2) { int v = (b[k] & 255) | b[k + 1] << 8; sum += (double) v * v; }
                    listener.onLevel((float) Math.min(1, Math.sqrt(sum / Math.max(1, n / 2)) / 6000));
                    if (t.write(b, i, n) < 0) return;
                }
            }
        } catch (InterruptedException e) { /* stopped */ }
        finally { if (t != null) { try { t.pause(); t.flush(); } catch (IllegalStateException ignored) { } t.release(); } }
    }
}

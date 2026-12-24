package dev.ofir.companion;

import android.media.*;
import java.io.ByteArrayOutputStream;

/** Records one question until the speaker stops. Callbacks arrive on the recording thread. */
final class Recorder extends Thread {
    interface Listener { void onLevel(float level); void onDone(byte[] wavOrNull); void onFailed(); }
    private static final int RATE = 16000, FRAME = RATE / 50;
    private final Listener listener;
    private volatile boolean finish, cancel;

    Recorder(Listener l) { super("recorder"); listener = l; }
    /** Send what has been said so far. */
    void finish() { finish = true; }
    void cancel() { cancel = true; }

    @Override public void run() {
        AudioRecord rec = null;
        ByteArrayOutputStream pcm = new ByteArrayOutputStream();
        Endpoint end = new Endpoint();
        try {
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(min, FRAME * 20));
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("microphone unavailable");
            rec.startRecording();
            if (rec.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException("microphone busy");
            short[] f = new short[FRAME];
            int s = Endpoint.WAITING;
            while (!cancel && !finish && s < Endpoint.DONE) {
                int n = 0;
                while (n < FRAME) {
                    int r = rec.read(f, n, FRAME - n);
                    if (r <= 0) throw new IllegalStateException("read " + r);
                    n += r;
                }
                double sum = 0;
                for (short v : f) { sum += v * (double) v; pcm.write(v & 255); pcm.write((v >> 8) & 255); }
                double rms = Math.sqrt(sum / FRAME);
                s = end.push(rms);
                listener.onLevel((float) ((20 * Math.log10(Math.max(rms, 1)) - 38) / 34));
            }
        } catch (Exception e) {
            if (!cancel) listener.onFailed();
            return;
        } finally {
            if (rec != null) rec.release();
        }
        if (!cancel) listener.onDone(end.startFrame < 0 ? null : wav(pcm.toByteArray(), end.startFrame * FRAME * 2, RATE));
    }

    static byte[] wav(byte[] pcm, int from, int rate) {
        int n = pcm.length - from;
        java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(44 + n).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes()).putInt(36 + n).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1)
                .putInt(rate).putInt(rate * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(n).put(pcm, from, n);
        return b.array();
    }
}

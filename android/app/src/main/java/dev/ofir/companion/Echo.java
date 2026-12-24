package dev.ofir.companion;

/** A light glassy resonance for the futuristic voice: two short feedback delays mixed under the speech. */
public final class Echo {
    private final float[] a = new float[24000 * 19 / 1000], b = new float[24000 * 43 / 1000];
    private int i, j;

    public void apply(byte[] pcm) {
        for (int k = 0; k + 1 < pcm.length; k += 2) {
            float x = (short) ((pcm[k] & 255) | pcm[k + 1] << 8);
            float wa = a[i], wb = b[j];
            a[i] = x + wa * 0.42f;
            b[j] = x + wb * 0.34f;
            i = (i + 1) % a.length;
            j = (j + 1) % b.length;
            int y = Math.round(Math.max(-32768, Math.min(32767, x * 0.76f + wa * 0.17f + wb * 0.13f)));
            pcm[k] = (byte) y;
            pcm[k + 1] = (byte) (y >> 8);
        }
    }
}

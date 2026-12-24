package dev.ofir.companion;

/** The floating crystal. Platform-free, so it can also be rendered on a desktop JVM. Unit space is 100 x 100. */
public final class Figure {
    public static final int IDLE = 0, LISTENING = 1, THINKING = 2, SPEAKING = 3, ERROR = 4;

    public interface Pen {
        /** Triangle filled with a vertical gradient running from y0 to y1. */
        void facet(float[] p, int[] colors, float[] stops, float y0, float y1);
        void line(float x0, float y0, float x1, float y1, float width, int color);
        void glow(float cx, float cy, float r, int color);
        void ring(float cx, float cy, float r, float width, int color);
    }

    private static final float[] STOPS = {0f, 0.22f, 0.40f, 0.52f, 0.66f, 0.82f, 1f};
    private static final int[] GEM = {0xE4FFF9, 0x4FD6DC, 0xC79BEA, 0xFFB9CF, 0x9A5BEA, 0x4467F2, 0x4DF0FF};
    private static final int[] AMBER = {0xFFF6DC, 0xFFC46B, 0xF79A5E, 0xFFD0A0, 0xD9605A, 0xA8456E, 0xFFB26B};

    // vertices: 0 top, 1-6 upper girdle, 7-12 lower girdle (turned 30 degrees), 13 bottom
    private static final float[][] V = new float[14][];
    private static final int[][] F = new int[24][];
    static {
        V[0] = new float[]{0, -38, 0};
        V[13] = new float[]{0, 38, 0};
        for (int i = 0; i < 6; i++) {
            double a = Math.PI / 3 * i, b = a + Math.PI / 6;
            V[1 + i] = new float[]{(float) Math.cos(a) * 21, i % 2 == 0 ? -9 : -3, (float) Math.sin(a) * 21};
            V[7 + i] = new float[]{(float) Math.cos(b) * 18.5f, i % 2 == 0 ? 11 : 7, (float) Math.sin(b) * 18.5f};
            int n = (i + 1) % 6;
            F[i] = new int[]{0, 1 + i, 1 + n};
            F[6 + i] = new int[]{1 + i, 7 + i, 1 + n};
            F[12 + i] = new int[]{7 + i, 7 + n, 1 + n};
            F[18 + i] = new int[]{13, 7 + n, 7 + i};
        }
    }

    /** How fast the gem should turn, in radians per second. */
    public static float spinSpeed(int state) {
        return state == THINKING ? 1.9f : state == SPEAKING ? 0.6f : state == LISTENING ? 0.3f : 0.38f;
    }

    private static int argb(float a, int rgb) {
        return (Math.round(255 * Math.max(0, Math.min(1, a))) << 24) | (rgb & 0xFFFFFF);
    }

    private static int shade(int rgb, float k, float white) {
        int out = 0;
        for (int s = 16; s >= 0; s -= 8) {
            float c = ((rgb >> s) & 255) * k;
            out |= Math.max(0, Math.min(255, Math.round(c + (255 - c) * white))) << s;
        }
        return out;
    }

    /** @param t seconds, @param spin turn angle in radians, @param level loudness 0..1 */
    public static void draw(Pen p, float t, float spin, int state, float level) {
        float cx = 50, cy = 50 + (float) Math.sin(t * 1.6) * 2.2f;
        float voice = state == SPEAKING ? 0.5f + 0.5f * (float) (Math.sin(t * 8.3) * Math.cos(t * 3.1)) : 0;
        float lit = state == LISTENING ? 0.25f + level * 0.75f : state == SPEAKING ? 0.3f + voice * 0.7f
                : state == THINKING ? 0.35f + 0.2f * (float) Math.sin(t * 5) : 0.12f + 0.08f * (float) Math.sin(t * 1.6);
        float scale = 1 + (state == LISTENING ? level * 0.07f : voice * 0.05f);
        int[] ramp = state == ERROR ? AMBER : GEM;

        p.glow(cx, cy, 48, argb(0.22f + lit * 0.45f, state == ERROR ? 0xFF9A5E : state == LISTENING ? 0x58E6EE : 0x9C7BFF));
        if (state == LISTENING) {
            p.ring(cx, cy, 41 + level * 5, 1.3f, argb(0.9f, 0x8FF6F2));
            p.ring(cx, cy, 44 + level * 5, 0.6f, argb(0.4f, 0x8FF6F2));
        }
        if (state == THINKING) motes(p, cx, cy, t, false);

        // turn, then tip towards the viewer
        float[][] v = new float[14][];
        double tilt = 0.20 + 0.05 * Math.sin(t * 0.7);
        float cs = (float) Math.cos(spin), sn = (float) Math.sin(spin), ct = (float) Math.cos(tilt), st = (float) Math.sin(tilt);
        for (int i = 0; i < 14; i++) {
            float x = V[i][0] * cs + V[i][2] * sn, z = V[i][2] * cs - V[i][0] * sn, y = V[i][1];
            v[i] = new float[]{x * scale, (y * ct + z * st) * scale, z * ct - y * st};
        }
        for (int pass = 0; pass < 2; pass++) {
            if (pass == 1) p.glow(cx, cy, 20 + lit * 10, argb(0.35f + lit * 0.6f, 0xFFE9C4)); // light inside the gem
            for (int[] f : F) {
                float[] a = v[f[0]], b = v[f[1]], c = v[f[2]];
                float ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
                float nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
                float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
                // make normals point outwards whatever the winding
                float out = nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2]);
                if (out < 0) len = -len;
                nx /= len; ny /= len; nz /= len;
                boolean front = nz > 0;
                if (front != (pass == 1)) continue;
                float light = Math.max(0, -0.5f * nx - 0.55f * ny + 0.67f * nz);
                float glint = (float) Math.pow(light, 14) * 0.55f;
                float k = front ? 0.58f + 0.52f * light : 0.5f;
                int[] colors = new int[ramp.length];
                for (int i = 0; i < ramp.length; i++)
                    colors[i] = argb(front ? 0.90f - lit * 0.22f : 0.8f, shade(ramp[i], k + lit * 0.18f, glint));
                p.facet(new float[]{cx + a[0], cy + a[1], cx + b[0], cy + b[1], cx + c[0], cy + c[1]},
                        colors, STOPS, cy - 38, cy + 38);
                if (front) for (int e = 0; e < 3; e++) {
                    float[] m = v[f[e]], n = v[f[(e + 1) % 3]];
                    p.line(cx + m[0], cy + m[1], cx + n[0], cy + n[1], 0.55f, argb(0.42f + lit * 0.4f, 0xFFF3E6));
                }
            }
        }
        // a glint that travels up the gem now and then
        float g = (t % 5f) / 1.1f;
        if (g < 1) p.glow(cx - 7 + g * 9, cy + 8 - g * 34, 6, argb((float) Math.sin(g * Math.PI) * 0.85f, 0xFFFFFF));
        if (state == THINKING) motes(p, cx, cy, t, true);
    }

    /** Sparks circling the gem, drawn half behind and half in front of it. */
    private static void motes(Pen p, float cx, float cy, float t, boolean front) {
        for (int i = 0; i < 5; i++) {
            double a = t * 2.2 + i * 1.2566;
            if ((Math.sin(a) > 0) != front) continue;
            float x = cx + (float) Math.cos(a) * 36, y = cy + 2 + (float) Math.sin(a) * 9;
            p.glow(x, y, 5, argb(0.8f, 0x8FF6F2));
            p.glow(x, y, 2.2f, 0xFFFFFFFF);
        }
    }
}

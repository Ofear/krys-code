package dev.ofir.companion;

/** The cut of the crystal: facet planes as {compass angle, tilt, distance from the centre}, slightly uneven like a real stone. */
final class Gem {
    private static final float[][] CUT = {
            {0.0f, 32.00f, 0.4345f}, {61.5f, 32.75f, 0.4436f}, {119.0f, 31.50f, 0.4284f},
            {180.8f, 32.40f, 0.4394f}, {238.4f, 31.20f, 0.4248f}, {300.6f, 32.30f, 0.4382f},
            {30.0f, 14.00f, 0.4220f}, {88.5f, 15.80f, 0.4310f}, {151.0f, 13.40f, 0.4159f},
            {209.2f, 15.60f, 0.4270f}, {271.6f, 15.00f, 0.4130f}, {329.4f, 16.50f, 0.4259f},
            {30.8f, 0.00f, 0.4195f}, {88.4f, 0.00f, 0.4070f}, {150.6f, 0.00f, 0.4160f},
            {210.0f, 0.00f, 0.4040f}, {271.5f, 0.00f, 0.4150f}, {329.0f, 0.00f, 0.4120f},
            {0.0f, -29.25f, 0.4007f}, {58.5f, -28.00f, 0.3850f}, {121.0f, -28.90f, 0.3963f},
            {179.2f, -27.70f, 0.3812f}, {241.6f, -28.80f, 0.3950f}, {299.4f, -28.50f, 0.3913f},
            {30.0f, -11.40f, 0.4198f}, {91.5f, -13.60f, 0.4144f}, {149.0f, -13.00f, 0.4261f},
            {210.8f, -14.50f, 0.4184f}, {268.4f, -12.00f, 0.4282f}, {330.6f, -13.80f, 0.4189f}};

    /** Planes as xyz normal and distance, for the shader. */
    static float[] planes() {
        float[] p = new float[CUT.length * 4];
        for (int i = 0; i < CUT.length; i++) {
            double az = Math.toRadians(CUT[i][0]), el = Math.toRadians(CUT[i][1]);
            p[i * 4] = (float) (Math.cos(el) * Math.cos(az));
            p[i * 4 + 1] = (float) Math.sin(el);
            p[i * 4 + 2] = (float) (Math.cos(el) * Math.sin(az));
            p[i * 4 + 3] = CUT[i][2];
        }
        return p;
    }
}

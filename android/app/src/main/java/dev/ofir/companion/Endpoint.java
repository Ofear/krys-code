package dev.ofir.companion;

/** Decides from loudness when a question starts and ends. Fed one 20 ms frame at a time. */
public final class Endpoint {
    public static final int WAITING = 0, TALKING = 1, DONE = 2, NOTHING = 3;
    private double floor = -1;
    private int voiced, quiet, frames;
    private boolean started;
    /** Frame where speech began, or -1. */
    public int startFrame = -1;

    public int push(double rms) {
        frames++;
        if (floor < 0) floor = Math.min(rms, 150);
        floor += (rms - floor) * (rms < floor ? 0.3 : started ? 0.004 : 0.03);
        boolean loud = rms > Math.max(130, floor * 2.6);
        if (loud) { voiced++; quiet = 0; } else { quiet++; if (!started && quiet > 10) voiced = 0; }
        if (!started && voiced >= 6) { started = true; startFrame = Math.max(0, frames - 25); }
        if (frames >= 45 * 50) return started ? DONE : NOTHING;
        if (started) return quiet >= 60 ? DONE : TALKING;
        return frames >= 8 * 50 ? NOTHING : WAITING;
    }
}

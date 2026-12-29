package dev.ofir.companion;

import android.app.KeyguardManager;
import android.content.Context;
import android.graphics.*;
import android.opengl.*;
import android.os.*;
import android.util.Log;
import android.view.TextureView;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.*;

/** The crystal, ray-traced on the GPU. Falls back to the drawn FigureView if the phone can't run the shader. */
final class CrystalView extends FrameLayout implements TextureView.SurfaceTextureListener {
    private static final String VERTEX = "#version 300 es\nin vec2 a; out vec2 vPos;\n"
            + "void main() { vPos = a; gl_Position = vec4(a, 0.0, 1.0); }";
    private volatile int state = Figure.IDLE;
    private volatile float level, voice = -1;
    private static final int MAX = 480; // rendered pixels; larger crystals are scaled up smoothly
    private Renderer renderer;
    private FigureView fallback;

    private final PowerManager power;
    private final KeyguardManager guard;
    private TextureView view;
    private volatile long frames;       // drawn so far
    private long seen, since, stalls;   // what the watch below last saw, since when nothing moved, and how often that happened
    private int failures, blanks;
    private long failedAt;
    private boolean drew;               // this phone can draw it, so a failure is worth another try

    /** Told when the crystal had stopped showing and was brought back. */
    interface Healed { void healed(String why); }
    Healed healed;

    CrystalView(Context c) {
        super(c);
        power = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        guard = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
        build();
    }

    /** A fresh surface to draw on. The old one, if any, ends with its thread. */
    private void build() {
        removeAllViews(); fallback = null; blanks = 0; since = SystemClock.elapsedRealtime();
        view = new TextureView(getContext());
        view.setOpaque(false);
        view.setSurfaceTextureListener(this);
        addView(view, new LayoutParams(-1, -1));
    }

    @Override protected void onAttachedToWindow() { super.onAttachedToWindow(); since = SystemClock.elapsedRealtime(); removeCallbacks(watch); postDelayed(watch, 2000); }
    @Override protected void onDetachedFromWindow() { removeCallbacks(watch); removeCallbacks(again); super.onDetachedFromWindow(); }

    /** The window can be there, and be dragged, with nothing drawn in it. So what is really shown is looked at, not only whether the drawing runs. */
    private final Runnable watch = new Runnable() { public void run() {
        postDelayed(this, 2000);
        long now = SystemClock.elapsedRealtime();
        if (asBefore || paused || fallback != null || !isShown() || getWindowVisibility() != VISIBLE || !power.isInteractive() || guard.isKeyguardLocked()) { since = now; seen = frames; blanks = 0; return; }
        if (frames != seen) {
            seen = frames; since = now; stalls = 0;
            Bitmap b = view.isAvailable() ? view.getBitmap(24, 24) : null; if (b == null) return;
            boolean blank = true; for (int i = 0; i < 576 && blank; i++) blank = Color.alpha(b.getPixel(i % 24, i / 24)) < 10;
            b.recycle(); blanks = blank ? blanks + 1 : 0;
            if (blanks >= 2) broken("it drew nothing");
        } else if (now - since > Math.min(120000, 5000L << Math.min(5, stalls))) { stalls++; Log.w("Krys", "the crystal stood still"); build(); if (stalls == 1) tell("it stood still"); } // the system can also hold it back, so this alone never means giving up on the GPU
    } };
    private final Runnable again = new Runnable() { public void run() { build(); } };

    /** The drawing failed. A graphics chip can drop everything at any time, so it starts over; if that keeps failing, the simple drawing takes its place for a while. */
    private void broken(String why) {
        long now = SystemClock.elapsedRealtime(); Log.w("Krys", "the crystal stopped: " + why);
        failures = now - failedAt > 60000 ? 1 : failures + 1; failedAt = now;
        if (drew && failures <= 3) { build(); tell(why); return; }
        removeAllViews(); view = null;
        fallback = new FigureView(getContext()); fallback.setState(state); addView(fallback, new LayoutParams(-1, -1));
        if (drew) { removeCallbacks(again); postDelayed(again, 180000); tell(why); }
    }
    private void tell(String why) { if (healed != null) healed.healed(why); }

    /** Only for the emulator tests: breaks the drawing on purpose. asBefore leaves it broken, as versions up to 4.2 did. */
    volatile String breaking = "";
    volatile boolean asBefore;

    void setState(int s) { state = s; if (s != Figure.SPEAKING) voice = -1; if (s != Figure.LISTENING) level = 0; if (fallback != null) fallback.setState(s); }
    void setLevel(float l) { if (l != l) return; level = Math.max(0, Math.min(1, l)); if (fallback != null) fallback.setLevel(l); }

    /** Stops drawing while the crystal is out of sight. */
    volatile boolean paused;

    /** Loudness of the voice being played, when it is known; the glow then follows it. */
    void setVoice(float v) { if (v == v) voice = v; }

    private static float fit(SurfaceTexture s, int w, int h) {
        float k = Math.min(1, MAX / (float) Math.max(1, Math.max(w, h)));
        if (k < 1) s.setDefaultBufferSize(Math.round(w * k), Math.round(h * k));
        return k;
    }

    public void onSurfaceTextureAvailable(SurfaceTexture s, int w, int h) {
        float k = fit(s, w, h);
        w = Math.round(w * k); h = Math.round(h * k);
        if (view != null && view.getSurfaceTexture() == s) { renderer = new Renderer(s, w, h); renderer.start(); }
    }
    public void onSurfaceTextureSizeChanged(SurfaceTexture s, int w, int h) {
        float k = fit(s, w, h);
        if (renderer != null && renderer.surface == s) { renderer.w = Math.round(w * k); renderer.h = Math.round(h * k); }
    }
    public void onSurfaceTextureUpdated(SurfaceTexture s) { }
    public boolean onSurfaceTextureDestroyed(SurfaceTexture s) {
        if (renderer != null && renderer.surface == s) {
            renderer.quit = true;
            renderer.interrupt();
            try { renderer.join(1000); } catch (InterruptedException ignored) { }
            boolean ended = !renderer.isAlive(); Renderer r = renderer; renderer = null;
            if (!ended) { r.release = true; return false; } // it hangs in the graphics driver; it lets go of the surface itself if it ever returns
        }
        return true;
    }

    private void failed(final Renderer r, final String why) { post(new Runnable() { public void run() { if (renderer == r && fallback == null) broken(why); } }); }

    private static final float[] TALKS = {0.35f, 0, 1, 0};
    private final class Renderer extends Thread {
        final SurfaceTexture surface;
        volatile int w, h;
        volatile boolean quit, release;
        private EGLDisplay display = EGL14.EGL_NO_DISPLAY;
        private EGLContext context = EGL14.EGL_NO_CONTEXT;
        private EGLSurface window = EGL14.EGL_NO_SURFACE;

        Renderer(SurfaceTexture s, int w, int h) { super("crystal"); surface = s; this.w = w; this.h = h; }

        @Override public void run() {
            try { begin(); loop(program()); }
            catch (InterruptedException e) { /* view went away */ }
            catch (Exception e) { Log.w("Krys", "GPU crystal", e); if (!quit) failed(this, String.valueOf(e.getMessage())); }
            finally {
                if (display != EGL14.EGL_NO_DISPLAY) {
                    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
                    if (window != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, window);
                    if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context);
                    EGL14.eglReleaseThread();
                }
                if (release) surface.release();
            }
        }

        private void begin() {
            display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
            int[] v = new int[2], n = new int[1];
            EGLConfig[] cfg = new EGLConfig[1];
            if (!EGL14.eglInitialize(display, v, 0, v, 1)) throw new IllegalStateException("eglInitialize");
            EGL14.eglChooseConfig(display, new int[]{EGL14.EGL_RENDERABLE_TYPE, 0x40 /* ES3 */, EGL14.EGL_RED_SIZE, 8,
                    EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_NONE}, 0, cfg, 0, 1, n, 0);
            if (n[0] < 1) throw new IllegalStateException("no ES3 config");
            context = EGL14.eglCreateContext(display, cfg[0], EGL14.EGL_NO_CONTEXT,
                    new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE}, 0);
            if (context == EGL14.EGL_NO_CONTEXT) throw new IllegalStateException("eglCreateContext");
            window = EGL14.eglCreateWindowSurface(display, cfg[0], surface, new int[]{EGL14.EGL_NONE}, 0);
            if (!EGL14.eglMakeCurrent(display, window, window, context)) throw new IllegalStateException("eglMakeCurrent");
        }

        private int shader(int type, String src) {
            int s = GLES30.glCreateShader(type);
            GLES30.glShaderSource(s, src);
            GLES30.glCompileShader(s);
            int[] ok = new int[1];
            GLES30.glGetShaderiv(s, GLES30.GL_COMPILE_STATUS, ok, 0);
            if (ok[0] == 0) throw new IllegalStateException(GLES30.glGetShaderInfoLog(s));
            return s;
        }

        private int program() throws IOException {
            InputStream in = getResources().openRawResource(R.raw.crystal);
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            in.close();
            int p = GLES30.glCreateProgram();
            GLES30.glAttachShader(p, shader(GLES30.GL_VERTEX_SHADER, VERTEX));
            GLES30.glAttachShader(p, shader(GLES30.GL_FRAGMENT_SHADER, b.toString("UTF-8")));
            GLES30.glBindAttribLocation(p, 0, "a");
            GLES30.glLinkProgram(p);
            int[] ok = new int[1];
            GLES30.glGetProgramiv(p, GLES30.GL_LINK_STATUS, ok, 0);
            if (ok[0] == 0) throw new IllegalStateException(GLES30.glGetProgramInfoLog(p));
            return p;
        }

        private void loop(int p) throws InterruptedException {
            FloatBuffer quad = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer();
            quad.put(new float[]{-1, -1, 1, -1, -1, 1, 1, 1}).position(0);
            GLES30.glUseProgram(p);
            GLES30.glEnableVertexAttribArray(0);
            GLES30.glVertexAttribPointer(0, 2, GLES30.GL_FLOAT, false, 0, quad);
            GLES30.glUniform4fv(GLES30.glGetUniformLocation(p, "uPlanes"), 30, Gem.planes(), 0);
            int uTime = GLES30.glGetUniformLocation(p, "uTime"), uSpin = GLES30.glGetUniformLocation(p, "uSpin"),
                    uPixel = GLES30.glGetUniformLocation(p, "uPixel"), uState = GLES30.glGetUniformLocation(p, "uState"),
                    uLevel = GLES30.glGetUniformLocation(p, "uLevel"), uVoice = GLES30.glGetUniformLocation(p, "uVoice"),
                    uSamples = GLES30.glGetUniformLocation(p, "uSamples");

            float[] mix = new float[4];
            long talked = System.nanoTime() - 10000000000L;
            float t = 0, spin = 0.4f, speed = Figure.spinSpeed(Figure.IDLE), loud = 0, glow = 0;
            int samples = 4, frames = 0;
            boolean failing = false;
            double cost = 0;
            long last = System.nanoTime();
            while (!quit) {
                if (paused || frames % 30 == 0 && !power.isInteractive()) { Thread.sleep(paused ? 120 : 400); last = System.nanoTime(); continue; }
                long now = System.nanoTime();
                float dt = Math.min(0.1f, (now - last) / 1e9f);
                last = now;
                int s = state;
                t = (t + dt) % 7200;
                float ease = Math.min(1, dt * 5);
                if (voice > 0.05f) talked = now;
                boolean talks = s == Figure.LISTENING && now - talked < 450000000L; // in a live conversation it listens and speaks at once
                for (int i = 0; i < 4; i++) mix[i] += ((talks ? TALKS[i] : s == i + 1 ? 1 : 0) - mix[i]) * ease;
                speed += (Figure.spinSpeed(s) - speed) * Math.min(1, dt * 3);
                spin = (spin + speed * dt) % 6.2831853f;
                loud += (level - loud) * Math.min(1, dt * 14);
                float real = voice;
                if (real >= 0) glow += (real - glow) * Math.min(1, dt * 16);
                else glow = 0.5f + 0.5f * (float) (Math.sin(t * 8.3) * Math.cos(t * 3.1) * Math.sin(t * 1.7 + 1));

                GLES30.glViewport(0, 0, w, h);
                GLES30.glUniform1f(uTime, t);
                GLES30.glUniform1f(uSpin, spin);
                GLES30.glUniform1f(uPixel, 2f / Math.max(1, Math.min(w, h)));
                GLES30.glUniform4fv(uState, 1, mix, 0);
                GLES30.glUniform1f(uLevel, loud);
                GLES30.glUniform1f(uVoice, glow);
                GLES30.glUniform1i(uSamples, samples);
                GLES30.glClearColor(0, 0, 0, 0);
                GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT);
                String test = breaking;
                if (!test.isEmpty()) { if (test.equals("swap")) { breaking = ""; failing = true; } if (test.equals("hang")) { breaking = ""; if (asBefore) return; Thread.sleep(600000); } }
                if (!test.equals("blank")) GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
                GLES30.glFinish();
                cost += (System.nanoTime() - now) / 1e6;
                if (failing) EGL14.eglDestroySurface(display, window); // the next line then fails the way it does when the chip lets go
                if (failing) EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
                if (!EGL14.eglSwapBuffers(display, window)) { if (asBefore) return; throw new IllegalStateException("eglSwapBuffers 0x" + Integer.toHexString(EGL14.eglGetError())); }
                int wrong = frames % 30 == 0 ? GLES30.glGetError() : 0;
                if (wrong != 0) throw new IllegalStateException("GL 0x" + Integer.toHexString(wrong));
                CrystalView.this.frames++; drew = true;

                // slower phones get fewer samples per pixel rather than a choppy crystal
                if (++frames % 40 == 0) {
                    if (cost / 40 > 11 && samples > 1) samples /= 2;
                    cost = 0;
                }
                long rest = (s == Figure.IDLE || samples == 1 ? 32 : 15) - (System.nanoTime() - now) / 1000000;
                if (rest > 0) Thread.sleep(rest);
            }
        }
    }
}

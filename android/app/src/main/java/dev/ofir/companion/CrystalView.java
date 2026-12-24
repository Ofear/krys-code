package dev.ofir.companion;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.opengl.*;
import android.os.PowerManager;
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

    CrystalView(Context c) {
        super(c);
        TextureView t = new TextureView(c);
        t.setOpaque(false);
        t.setSurfaceTextureListener(this);
        addView(t, new LayoutParams(-1, -1));
    }

    void setState(int s) { state = s; if (s != Figure.SPEAKING) voice = -1; if (s != Figure.LISTENING) level = 0; if (fallback != null) fallback.setState(s); }
    void setLevel(float l) { level = Math.max(0, Math.min(1, l)); if (fallback != null) fallback.setLevel(l); }

    /** Stops drawing while the crystal is out of sight. */
    volatile boolean paused;

    /** Loudness of the voice being played, when it is known; the glow then follows it. */
    void setVoice(float v) { voice = v; }

    private static float fit(SurfaceTexture s, int w, int h) {
        float k = Math.min(1, MAX / (float) Math.max(1, Math.max(w, h)));
        if (k < 1) s.setDefaultBufferSize(Math.round(w * k), Math.round(h * k));
        return k;
    }

    public void onSurfaceTextureAvailable(SurfaceTexture s, int w, int h) {
        float k = fit(s, w, h);
        w = Math.round(w * k); h = Math.round(h * k);
        if (fallback == null) { renderer = new Renderer(s, w, h); renderer.start(); }
    }
    public void onSurfaceTextureSizeChanged(SurfaceTexture s, int w, int h) {
        float k = fit(s, w, h);
        if (renderer != null) { renderer.w = Math.round(w * k); renderer.h = Math.round(h * k); }
    }
    public void onSurfaceTextureUpdated(SurfaceTexture s) { }
    public boolean onSurfaceTextureDestroyed(SurfaceTexture s) {
        if (renderer != null) {
            renderer.quit = true;
            renderer.interrupt();
            try { renderer.join(1000); } catch (InterruptedException ignored) { }
            renderer = null;
        }
        return true;
    }

    private void fallBack() {
        post(new Runnable() { public void run() {
            if (fallback != null) return;
            removeAllViews();
            fallback = new FigureView(getContext());
            fallback.setState(state);
            addView(fallback, new LayoutParams(-1, -1));
        } });
    }

    private final class Renderer extends Thread {
        final SurfaceTexture surface;
        volatile int w, h;
        volatile boolean quit;
        private EGLDisplay display = EGL14.EGL_NO_DISPLAY;
        private EGLContext context = EGL14.EGL_NO_CONTEXT;
        private EGLSurface window = EGL14.EGL_NO_SURFACE;

        Renderer(SurfaceTexture s, int w, int h) { super("crystal"); surface = s; this.w = w; this.h = h; }

        @Override public void run() {
            try { begin(); loop(program()); }
            catch (InterruptedException e) { /* view went away */ }
            catch (Exception e) { Log.w("Krys", "GPU crystal unavailable", e); if (!quit) fallBack(); }
            finally {
                if (display != EGL14.EGL_NO_DISPLAY) {
                    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
                    if (window != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, window);
                    if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context);
                    EGL14.eglReleaseThread();
                }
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
            PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);

            float[] mix = new float[4];
            float t = 0, spin = 0.4f, speed = Figure.spinSpeed(Figure.IDLE), loud = 0, glow = 0;
            int samples = 4, frames = 0;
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
                for (int i = 0; i < 4; i++) mix[i] += ((s == i + 1 ? 1 : 0) - mix[i]) * ease;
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
                GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
                GLES30.glFinish();
                cost += (System.nanoTime() - now) / 1e6;
                if (!EGL14.eglSwapBuffers(display, window)) return;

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

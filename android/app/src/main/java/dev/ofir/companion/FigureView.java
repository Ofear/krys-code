package dev.ofir.companion;

import android.content.Context;
import android.graphics.*;
import android.os.SystemClock;
import android.view.View;

final class FigureView extends View implements Figure.Pen {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final long start = SystemClock.uptimeMillis();
    private int state = Figure.IDLE;
    private long last = start;
    private float level, target, spin, speed = 0.55f;
    private Canvas canvas;

    FigureView(Context c) { super(c); }

    void setState(int s) { state = s; if (s != Figure.LISTENING) target = 0; invalidate(); }
    void setLevel(float l) { target = Math.max(0, Math.min(1, l)); }

    @Override protected void onDraw(Canvas c) {
        canvas = c;
        long now = SystemClock.uptimeMillis();
        float dt = Math.min(0.1f, (now - last) / 1000f);
        last = now;
        level += (target - level) * 0.3f;
        speed += (Figure.spinSpeed(state) - speed) * Math.min(1, dt * 4);
        spin = (spin + speed * dt) % 6.2831853f;
        c.save();
        c.scale(getWidth() / 100f, getHeight() / 100f);
        Figure.draw(this, (now - start) / 1000f, spin, state, level);
        c.restore();
        postInvalidateDelayed(state == Figure.IDLE ? 33 : 16);
    }

    private void solid(int color) { paint.setStyle(Paint.Style.FILL); paint.setShader(null); paint.setColor(color); }

    public void facet(float[] p, int[] colors, float[] stops, float y0, float y1) {
        path.rewind();
        path.moveTo(p[0], p[1]); path.lineTo(p[2], p[3]); path.lineTo(p[4], p[5]); path.close();
        solid(0xFFFFFFFF);
        paint.setShader(new LinearGradient(0, y0, 0, y1, colors, stops, Shader.TileMode.CLAMP));
        canvas.drawPath(path, paint);
    }
    public void glow(float x, float y, float r, int color) {
        solid(0xFFFFFFFF);
        paint.setShader(new RadialGradient(x, y, r, color, color & 0xFFFFFF, Shader.TileMode.CLAMP));
        canvas.drawCircle(x, y, r, paint);
    }
    private void stroke(float w, int color) {
        solid(color); paint.setStyle(Paint.Style.STROKE); paint.setStrokeWidth(w); paint.setStrokeCap(Paint.Cap.ROUND);
    }
    public void line(float x0, float y0, float x1, float y1, float w, int color) { stroke(w, color); canvas.drawLine(x0, y0, x1, y1, paint); }
    public void ring(float x, float y, float r, float w, int color) { stroke(w, color); canvas.drawCircle(x, y, r, paint); }
}

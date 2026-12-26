package dev.ofir.companion;

import android.app.Activity;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.widget.*;

/** The screen of another device of the user's, while it works for them. Two fingers zoom, one moves, a double tap fits it again. */
public class WatchActivity extends Activity {
    private ImageView view; private TextView title, live, note;
    private final Matrix m = new Matrix(); private boolean moved; private int bw, bh;
    private CompanionService.Watching w;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        w = CompanionService.watching;
        if (w == null) { finish(); return; }
        final float dp = getResources().getDisplayMetrics().density;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout all = new LinearLayout(this); all.setOrientation(LinearLayout.VERTICAL); all.setBackgroundColor(Color.BLACK);
        all.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { public WindowInsets onApplyWindowInsets(View v, WindowInsets in) { v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom()); return in.consumeSystemWindowInsets(); } });
        LinearLayout head = new LinearLayout(this); head.setGravity(Gravity.CENTER_VERTICAL); head.setPadding((int) (18 * dp), 0, (int) (6 * dp), 0);
        title = text(16, 0xFFE9EEFA); title.setText(w.name); title.setSingleLine(); head.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        live = text(14, 0xFF9AA6C0); live.setPadding(0, 0, (int) (10 * dp), 0); head.addView(live);
        ImageView x = new ImageView(this); x.setImageResource(R.drawable.ic_close); x.setContentDescription("Close"); x.setScaleType(ImageView.ScaleType.CENTER); x.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { finish(); } });
        head.addView(x, new LinearLayout.LayoutParams((int) (48 * dp), (int) (52 * dp))); all.addView(head, new LinearLayout.LayoutParams(-1, -2));
        FrameLayout f = new FrameLayout(this); view = new ImageView(this); view.setScaleType(ImageView.ScaleType.MATRIX); view.setContentDescription("The screen of " + w.name); f.addView(view, new FrameLayout.LayoutParams(-1, -1));
        note = text(16, 0xFF9AA6C0); note.setGravity(Gravity.CENTER); f.addView(note, new FrameLayout.LayoutParams(-1, -1)); all.addView(f, new LinearLayout.LayoutParams(-1, 0, 1)); setContentView(all);
        final ScaleGestureDetector zoom = new ScaleGestureDetector(this, new ScaleGestureDetector.SimpleOnScaleGestureListener() { @Override public boolean onScale(ScaleGestureDetector d) { m.postScale(d.getScaleFactor(), d.getScaleFactor(), d.getFocusX(), d.getFocusY()); moved = true; view.setImageMatrix(m); return true; } });
        final GestureDetector move = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }
            @Override public boolean onScroll(MotionEvent a, MotionEvent e, float dx, float dy) { m.postTranslate(-dx, -dy); moved = true; view.setImageMatrix(m); return true; }
            @Override public boolean onDoubleTap(MotionEvent e) { moved = false; fit(); return true; } });
        view.setOnTouchListener(new View.OnTouchListener() { public boolean onTouch(View v, MotionEvent e) { zoom.onTouchEvent(e); if (!zoom.isInProgress()) move.onTouchEvent(e); return true; } });
        view.addOnLayoutChangeListener(new View.OnLayoutChangeListener() { public void onLayoutChange(View v, int l, int t, int r, int b, int a, int c, int d, int e) { if (!moved) fit(); } });
        w.changed = new Runnable() { public void run() { draw(); } };
        draw(); w.start();
    }
    private TextView text(int size, int color) { TextView t = new TextView(this); t.setTextSize(size); t.setTextColor(color); return t; }
    private void fit() { if (bw == 0 || view.getWidth() == 0) return; m.setRectToRect(new RectF(0, 0, bw, bh), new RectF(0, 0, view.getWidth(), view.getHeight()), Matrix.ScaleToFit.CENTER); view.setImageMatrix(m); }
    private void draw() {
        Bitmap b = w.picture;
        if (b != null) { boolean other = b.getWidth() != bw || b.getHeight() != bh; view.setImageBitmap(b); bw = b.getWidth(); bh = b.getHeight(); if (other) moved = false; if (!moved) fit(); }
        note.setText(b != null ? "" : w.over ? "It finished before the first picture came." : "Waiting for its first picture…");
        live.setText(w.over ? "Finished" : b == null ? "Connecting" : "● Live"); live.setTextColor(w.over || b == null ? 0xFF9AA6C0 : 0xFF8FF0F2);
    }
    @Override protected void onStop() { super.onStop(); if (w != null) w.pause(); }
    @Override protected void onStart() { super.onStart(); if (w != null) w.start(); }
    @Override protected void onDestroy() { super.onDestroy(); if (w != null) { w.changed = null; w.pause(); } }
}

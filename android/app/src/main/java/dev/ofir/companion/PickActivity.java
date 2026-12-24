package dev.ofir.companion;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.graphics.*;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.*;
import java.util.zip.*;

/** Opens the system's file picker for the card, which is not a screen of its own, and reads what was chosen. Nothing else on the phone can be reached through it. */
public class PickActivity extends Activity {
    interface Taker { void take(List<Files.Item> files, String problem); }
    static volatile Taker taker;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null) return;
        try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), 1); }
        catch (ActivityNotFoundException e) { done(new ArrayList<Files.Item>(), "This phone has no file picker."); }
    }

    @Override protected void onActivityResult(int r, int code, Intent i) {
        final List<Uri> l = new ArrayList<>();
        if (code == RESULT_OK && i != null) {
            ClipData c = i.getClipData();
            if (c != null) for (int n = 0; n < c.getItemCount(); n++) l.add(c.getItemAt(n).getUri()); else if (i.getData() != null) l.add(i.getData());
        }
        if (l.isEmpty()) { done(new ArrayList<Files.Item>(), ""); return; }
        new Thread(new Runnable() { public void run() {
            final List<Files.Item> got = new ArrayList<>(); final StringBuilder bad = new StringBuilder();
            for (Uri u : l) {
                if (got.size() >= Files.COUNT) { bad.append("Only " + Files.COUNT + " files fit in one chat. "); break; }
                String name = name(u);
                try { got.add(read(name, bytes(u, name))); } catch (Exception | OutOfMemoryError e) { bad.append(e instanceof IOException && e.getMessage() != null ? e.getMessage() : name + " can't be read.").append(' '); }
            }
            runOnUiThread(new Runnable() { public void run() { done(got, bad.toString().trim()); } });
        } }, "files").start(); // the right to read ends with this screen, so it stays until all is read
    }
    private void done(List<Files.Item> got, String bad) { Taker t = taker; finish(); if (t != null) t.take(got, bad); }

    private String name(Uri u) {
        try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) { String s = c.getString(0).replaceAll("[\\p{Cntrl}/]", " "); return s.length() > 120 ? s.substring(s.length() - 120) : s; } }
        catch (RuntimeException e) { /* a provider without names */ }
        return "file";
    }
    private byte[] bytes(Uri u, String name) throws IOException {
        try (InputStream in = getContentResolver().openInputStream(u)) { if (in == null) throw new IOException(name + " can't be opened."); return all(in, name); }
    }
    private static byte[] all(InputStream in, String name) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[1 << 16];
        for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > Files.MAX) throw new IOException(name + " is too big. The limit is 25 MB."); }
        return o.toByteArray();
    }

    private Files.Item read(final String name, final byte[] d) throws Exception {
        if (d.length == 0) throw new IOException(name + " is empty.");
        if (d.length > 4 && new String(d, 0, 5, "ISO-8859-1").equals("%PDF-")) return pdf(name, d);
        if (name.toLowerCase(Locale.ROOT).endsWith(".docx")) { String t = word(name, d); if (t.trim().isEmpty()) throw new IOException(name + " has no text in it."); return Files.Item.text(name, t); }
        String j = picture(d);
        if (j != null) return Files.Item.picture(name, j);
        try {
            String t = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(d)).toString();
            if (t.indexOf(0) < 0 && !t.trim().isEmpty()) return Files.Item.text(name, t);
        } catch (CharacterCodingException e) { /* not text */ }
        throw new IOException("I can't read " + name + ". Pictures, PDF, Word (.docx) and text files work.");
    }

    /** Any picture this phone knows, the right way up, as a JPEG no larger than an AI needs. Null when it isn't one. */
    private static String picture(byte[] d) {
        try {
            Bitmap b;
            if (Build.VERSION.SDK_INT >= 28) b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(d)), new ImageDecoder.OnHeaderDecodedListener() { public void onHeaderDecoded(ImageDecoder x, ImageDecoder.ImageInfo i, ImageDecoder.Source s) {
                float k = Math.min(1f, 1600f / Math.max(i.getSize().getWidth(), i.getSize().getHeight())); x.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE); x.setTargetSize(Math.max(1, (int) (i.getSize().getWidth() * k)), Math.max(1, (int) (i.getSize().getHeight() * k))); } });
            else b = PhoneTools.decode(d, 1600);
            return b == null ? null : jpeg(b);
        } catch (IOException | RuntimeException e) { return null; }
    }
    private static String jpeg(Bitmap b) {
        Bitmap w = Bitmap.createBitmap(b.getWidth(), b.getHeight(), Bitmap.Config.ARGB_8888); Canvas c = new Canvas(w); c.drawColor(Color.WHITE); c.drawBitmap(b, 0, 0, null);
        ByteArrayOutputStream o = new ByteArrayOutputStream(); w.compress(Bitmap.CompressFormat.JPEG, 85, o); w.recycle(); b.recycle(); return android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP);
    }

    private Files.Item pdf(String name, final byte[] d) throws IOException {
        final Context app = getApplicationContext(); com.tom_roush.pdfbox.android.PDFBoxResourceLoader.init(app); List<String> pages = new ArrayList<>();
        try (com.tom_roush.pdfbox.pdmodel.PDDocument p = com.tom_roush.pdfbox.pdmodel.PDDocument.load(d)) {
            com.tom_roush.pdfbox.text.PDFTextStripper s = new com.tom_roush.pdfbox.text.PDFTextStripper(); s.setSortByPosition(true);
            for (int i = 1; i <= p.getNumberOfPages(); i++) { s.setStartPage(i); s.setEndPage(i); String t = ""; try { t = s.getText(p).trim(); } catch (IOException | RuntimeException e) { /* it can still be looked at */ } pages.add(t); }
        } catch (com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException e) { throw new IOException(name + " is locked with a password."); }
        catch (IOException | RuntimeException e) { // its text can't be had, but the phone may still be able to draw it
            pages.clear(); int n = count(app, d); if (n == 0) throw new IOException(name + " can't be read. It may be damaged."); for (int i = 0; i < n; i++) pages.add("");
        }
        return Files.Item.pdf(name, pages, new Files.Look() { public String page(int n) { return draw(app, d, n); } });
    }
    private static int count(Context c, byte[] d) {
        File f = null;
        try {
            f = File.createTempFile("page", ".pdf", c.getCacheDir()); try (FileOutputStream o = new FileOutputStream(f)) { o.write(d); }
            try (ParcelFileDescriptor p = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY); PdfRenderer r = new PdfRenderer(p)) { return r.getPageCount(); }
        } catch (IOException | RuntimeException e) { return 0; } finally { if (f != null) f.delete(); }
    }
    private static String draw(Context c, byte[] d, int n) {
        File f = null;
        try {
            f = File.createTempFile("page", ".pdf", c.getCacheDir()); try (FileOutputStream o = new FileOutputStream(f)) { o.write(d); }
            try (ParcelFileDescriptor p = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY); PdfRenderer r = new PdfRenderer(p); PdfRenderer.Page g = r.openPage(n - 1)) {
                float k = Math.min(4f, 1600f / Math.max(1, Math.max(g.getWidth(), g.getHeight()))); Bitmap b = Bitmap.createBitmap(Math.max(1, (int) (g.getWidth() * k)), Math.max(1, (int) (g.getHeight() * k)), Bitmap.Config.ARGB_8888); b.eraseColor(Color.WHITE);
                g.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY); return jpeg(b);
            }
        } catch (IOException | RuntimeException e) { return null; } finally { if (f != null) f.delete(); }
    }

    /** The words of a Word file, a line for each paragraph. */
    private static String word(String name, byte[] d) throws IOException {
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(d))) {
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) if (e.getName().equals("word/document.xml")) {
                org.xmlpull.v1.XmlPullParser x = android.util.Xml.newPullParser(); x.setInput(new ByteArrayInputStream(all(z, name)), null); StringBuilder b = new StringBuilder(); boolean in = false;
                for (int t; (t = x.next()) != org.xmlpull.v1.XmlPullParser.END_DOCUMENT; ) {
                    String n = x.getName();
                    if (t == org.xmlpull.v1.XmlPullParser.START_TAG) { if (n.equals("t")) in = true; else if (n.equals("tab")) b.append('\t'); else if (n.equals("br")) b.append('\n'); }
                    else if (t == org.xmlpull.v1.XmlPullParser.END_TAG) { if (n.equals("t")) in = false; else if (n.equals("p")) b.append('\n'); }
                    else if (t == org.xmlpull.v1.XmlPullParser.TEXT && in) b.append(x.getText());
                }
                return b.toString();
            }
        } catch (org.xmlpull.v1.XmlPullParserException | IllegalArgumentException e) { /* said below */ }
        throw new IOException(name + " can't be read. It may be damaged or locked.");
    }
}

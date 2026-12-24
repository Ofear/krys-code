package dev.ofir.companion;

import java.io.*;
import java.net.*;
import java.util.Locale;
import java.util.regex.*;

/** Finds the picture or video behind an address. Pictures are fetched here, so no web page gets to run anything. The same rules as media.js. */
final class Media {
    byte[] image; String video, title = "";
    private static final int MAX = 20 << 20;
    private static final Pattern TUBE = Pattern.compile("(?i)^https://(?:(?:www|m|music)\\.)?(?:youtube\\.com/(?:watch\\?(?:[^#]*&)?v=|shorts/|embed/|live/)|youtu\\.be/)([\\w-]{11})(?![\\w-])");
    static String youtube(String u) { Matcher m = TUBE.matcher(u); return m.find() ? m.group(1) : ""; }
    static boolean home(String h) { return h.toLowerCase(Locale.ROOT).matches("localhost|.*\\.local|(127|10)\\..*|192\\.168\\..*|169\\.254\\..*|172\\.(1[6-9]|2\\d|3[01])\\..*|\\[.*|\\d+"); }

    static Media find(String u) throws IOException { return find(u, 0, false); }
    private static Media find(String u, int hops, boolean deep) throws IOException {
        Media m = new Media();
        String id = youtube(u);
        if (!id.isEmpty()) {
            HttpURLConnection c = open("https://www.youtube.com/oembed?format=json&url=" + URLEncoder.encode("https://www.youtube.com/watch?v=" + id, "UTF-8"));
            if (c.getResponseCode() != 200) throw new IOException("there is no such video on YouTube. Search for another.");
            try { m.title = new org.json.JSONObject(new String(read(c), "UTF-8")).optString("title"); } catch (org.json.JSONException e) { /* no title */ }
            m.video = "https://www.youtube.com/watch?v=" + id;
            return m;
        }
        HttpURLConnection c = open(u);
        int s = c.getResponseCode();
        if (s > 299 && s < 400 && hops < 5) return find(new URL(new URL(u), c.getHeaderField("Location")).toString(), hops + 1, deep);
        if (s != 200) throw new IOException("the site answered with error " + s + ". Find another address.");
        String type = String.valueOf(c.getContentType()).split(";")[0].trim().toLowerCase(Locale.ROOT);
        if (type.startsWith("image/") && !type.contains("svg")) { m.image = read(c); return m; }
        if (type.startsWith("video/")) { c.disconnect(); m.video = u; return m; }
        if (type.equals("text/html") && !deep) {
            String h = new String(read(c), "UTF-8"), v = tag(h, "og:video"), p = tag(h, "og:image");
            for (String x : new String[]{youtube(v).isEmpty() ? "" : v, p}) if (!x.isEmpty()) try { Media n = find(new URL(new URL(u), x).toString(), 0, true); if (n.title.isEmpty()) n.title = tag(h, "og:title"); return n; } catch (IOException e) { /* the next one */ }
            throw new IOException("that page has no main picture or video. Give the address of the picture itself.");
        }
        throw new IOException("that is not a picture or a video.");
    }
    private static HttpURLConnection open(String u) throws IOException {
        URL x = new URL(u);
        if (!x.getProtocol().equals("https") || home(x.getHost())) throw new IOException("that address is not on the public web.");
        HttpURLConnection c = (HttpURLConnection) x.openConnection();
        c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(20000);
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150 Mobile Safari/537.36");
        return c;
    }
    private static byte[] read(HttpURLConnection c) throws IOException { try (InputStream i = c.getInputStream()) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; for (int n; (n = i.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > MAX) throw new IOException("it is too large to show."); } return o.toByteArray(); } }
    private static String tag(String h, String k) {
        Matcher m = Pattern.compile("(?i)<meta[^>]+(?:property|name)=[\"']" + Pattern.quote(k) + "(?::secure_url|:url)?[\"'][^>]*>").matcher(h);
        if (!m.find()) return "";
        Matcher c = Pattern.compile("(?i)content=[\"']([^\"']+)[\"']").matcher(m.group());
        return c.find() ? c.group(1).replace("&amp;", "&") : "";
    }
}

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

    static Media find(String u) throws IOException {
        Matcher page = Pattern.compile("(?i)^https://(\\w+)\\.(?:m\\.)?wikipedia\\.org/wiki/([^?#]+)").matcher(u);
        boolean words = !u.toLowerCase(Locale.ROOT).startsWith("http"), at = page.find();
        if (u.startsWith("/")) throw new IOException("only pictures from the web or of this screen can be shown on the phone.");
        if (words || at) { Media m = wiki(words ? u : URLDecoder.decode(page.group(2).replace("+", "%2B"), "UTF-8").replace('_', ' '), words ? u.matches("(?s).*[\\u0590-\\u05ff].*") ? "he" : "en" : page.group(1), at); if (m != null) return m; if (words) throw new IOException("no picture was found for these words."); }
        Matcher small = Pattern.compile("(?i)^(https://\\w+\\.wikimedia\\.org/wikipedia/\\w+)/thumb/(.+)/[^/]+$").matcher(u.split("\\?")[0]); // Wikimedia hands out only some sizes of a picture; the picture itself is always there
        try { return find(u, 0, false); } catch (IOException e) { if (!small.find()) throw e; return find(small.group(1).replace("//thumb.", "//upload.") + "/" + small.group(2), 0, false); }
    }
    /** The main picture of the Wikipedia article that fits these words best, or of the article with this title. */
    private static Media wiki(String words, String lang, boolean title) throws IOException {
        try {
            String q = URLEncoder.encode(words, "UTF-8");
            HttpURLConnection c = open("https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=thumbnail&pithumbsize=1280&redirects=1&" + (title ? "titles=" + q : "generator=search&gsrlimit=5&gsrsearch=" + q));
            org.json.JSONObject p = new org.json.JSONObject(new String(read(c), "UTF-8")).getJSONObject("query").getJSONObject("pages"), best = null;
            for (java.util.Iterator<String> i = p.keys(); i.hasNext(); ) { org.json.JSONObject x = p.getJSONObject(i.next()); if (x.has("thumbnail") && (best == null || x.optInt("index") < best.optInt("index"))) best = x; }
            if (best == null) return null;
            Media m = find(best.getJSONObject("thumbnail").getString("source"), 0, true); m.title = best.optString("title"); return m;
        } catch (org.json.JSONException e) { return null; } catch (IOException e) { if (title) return null; throw new IOException("the picture search did not answer. Give an address instead."); }
    }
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
        c.setRequestProperty("User-Agent", x.getHost().matches("(?i).*\\.wiki[pm]edia\\.org") ? "Krys (https://github.com/Ofear/krys)" : "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150 Mobile Safari/537.36");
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

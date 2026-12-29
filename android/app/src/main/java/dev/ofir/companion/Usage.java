package dev.ofir.companion;

import java.io.*;
import java.net.*;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/** What the AI costs in tokens, time and money. Numbers only, never what was said. The same shapes as usage.js. */
final class Usage {
    interface Host { long now(); void share(JSONObject days); /** [{ name, days }] of the other devices */ JSONArray others(); }
    static final String[][] WHAT = {{"ask", "Your questions"}, {"far", "Asked from another device"}, {"agent", "Other agents"}, {"live", "Live calls"}, {"hear", "Turning speech into text"}, {"learn", "Learning about you"}, {"study", "Improving itself"}, {"night", "Night work"}, {"goals", "Goals"}, {"ahead", "Looking ahead"}, {"other", "Small checks"}};
    static final double CALL = .05;
    private static final long DAY = 86400000L;
    private static final String LIST = "https://openrouter.ai/api/v1/models";
    private final File file; private final Host host; private JSONObject d; private long shared, tried;

    Usage(File file, Host host) {
        this.file = file; this.host = host;
        try { DataInputStream in = new DataInputStream(new FileInputStream(file)); byte[] b = new byte[(int) file.length()]; try { in.readFully(b); } finally { in.close(); } d = new JSONObject(new String(b, "UTF-8")); } catch (Exception e) { d = new JSONObject(); }
        try { if (d.optJSONObject("days") == null) d.put("days", new JSONObject()); if (d.optJSONObject("prices") == null) d.put("prices", new JSONObject()); } catch (JSONException e) { /* never */ }
    }
    private void save() { try { File t = new File(file.getPath() + ".tmp"); FileOutputStream o = new FileOutputStream(t); try { o.write(d.toString().getBytes("UTF-8")); } finally { o.close(); } t.renameTo(file); } catch (IOException e) { /* next time */ } }
    static String day(long t) { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(t)); }
    static String plain(String s) { return s.toLowerCase(Locale.ROOT).replaceFirst("^models/", "").replaceFirst("-(?:\\d{8}|\\d{4}-\\d\\d-\\d\\d|latest)$", "").replaceAll("[._]", "-"); }
    static String nameOf(String provider, String model) { return provider.equals("openrouter") ? plain(model).replaceFirst(":.*$", "") : provider.equals("openai") ? "openai/" + plain(model) : provider.equals("anthropic") ? "anthropic/" + plain(model) : provider.equals("gemini") ? "google/" + plain(model) : ""; }
    private static List<String> keys(JSONObject o) { List<String> l = new ArrayList<>(); if (o != null) for (Iterator<String> i = o.keys(); i.hasNext(); ) l.add(i.next()); Collections.sort(l); return l; }
    private JSONObject today() throws JSONException {
        JSONObject days = d.getJSONObject("days"); String k = day(host.now()); JSONObject t = days.optJSONObject(k);
        if (t == null) { days.put(k, t = new JSONObject().put("u", new JSONObject()).put("t", new JSONObject())); List<String> all = keys(days); for (int i = 0; i < all.size() - 400; i++) days.remove(all.get(i)); }
        return t;
    }
    /** The steps of one answer in words: how long the AI took each time, and how long each tool took. */
    static String steps(JSONArray l) {
        List<String> o = new ArrayList<>();
        for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (x == null) continue;
            o.add(x.has("tool") ? x.optString("tool") + " " + String.format(Locale.US, "%.1f", x.optLong("ms") / 1000.0) + " s"
                : "the AI " + String.format(Locale.US, "%.1f", x.optLong("ai") / 1000.0) + " s" + (x.optLong("in") > 0 ? " (" + x.optLong("in") + " tokens in, " + x.optLong("cached") + " reused, " + x.optLong("out") + " out" + (x.optLong("think") > 0 ? ", " + x.optLong("think") + " of them thinking" : "") + ")" : "") + (x.optInt("web") > 0 ? ", with " + x.optInt("web") + " web search" + (x.optInt("web") == 1 ? "" : "es") + " inside" : "")); }
        return String.join("; ", o);
    }
    /** n: requests, input, cached, output, thinking, start, top, tools. parts: how the first package was made up, in characters. */
    synchronized void add(String what, String provider, String model, long[] n, long ms, long first, boolean failed, int pictures, JSONObject parts) {
        try {
            JSONArray steps = parts == null ? null : parts.optJSONArray("steps"); if (parts != null) parts.remove("steps"); // the steps travel with the parts, and are not one of them
            String k = what + "|" + provider + "|" + model.replace('|', '/'); JSONObject u = today().getJSONObject("u"); JSONArray a = u.optJSONArray(k); if (a == null) { a = new JSONArray(); for (int i = 0; i < 9; i++) a.put(0); u.put(k, a); }
            long[] v = {failed ? 0 : 1, n[0], n[1], n[2], n[3], n[4], ms, failed ? 1 : 0, first}; for (int i = 0; i < 9; i++) a.put(i, a.optLong(i) + v[i]);
            if ((what.equals("ask") || what.equals("far")) && n[5] > 0 && parts != null) {
                double sum = 0; for (String p : keys(parts)) sum += parts.optDouble(p); JSONObject p = new JSONObject(); for (String x : keys(parts)) p.put(x, Math.round(n[5] * parts.optDouble(x) / Math.max(1, sum)));
                d.put("last", new JSONObject().put("t", host.now()).put("provider", provider).put("model", model).put("start", n[5]).put("top", Math.max(n[5], n[6])).put("parts", p.put("work", Math.max(0, n[6] - n[5]))).put("input", n[1]).put("cached", n[2]).put("output", n[3]).put("think", n[4]).put("requests", n[0]).put("tools", n[7]).put("ms", ms).put("pictures", pictures).put("first", first).put("steps", steps == null ? new JSONArray() : steps));
            }
            save(); if (host.now() - shared > 600000) { shared = host.now(); host.share(recent(35)); }
        } catch (JSONException e) { /* counting must never break an answer */ }
    }
    synchronized void tool(String name, boolean failed) { try { JSONObject t = today().getJSONObject("t"); JSONArray a = t.optJSONArray(name); if (a == null) a = new JSONArray().put(0).put(0); t.put(name, a.put(0, a.optInt(0) + 1).put(1, a.optInt(1) + (failed ? 1 : 0))); save(); } catch (JSONException e) { /* as above */ } }
    synchronized JSONObject recent(int n) throws JSONException { String from = day(host.now() - (n - 1) * DAY); JSONObject o = new JSONObject(), days = d.getJSONObject("days"); for (String k : keys(days)) if (k.compareTo(from) >= 0) o.put(k, new JSONObject(days.getJSONObject(k).toString())); return o; }
    private List<JSONObject> all() throws JSONException { List<JSONObject> l = new ArrayList<>(); l.add(new JSONObject().put("name", "This device").put("days", d.getJSONObject("days"))); JSONArray o = host.others(); for (int i = 0; i < o.length(); i++) l.add(o.getJSONObject(i)); return l; }
    private Set<String> models() throws JSONException { Set<String> s = new TreeSet<>(); for (JSONObject o : all()) { JSONObject days = o.optJSONObject("days"); for (String k : keys(days)) for (String u : keys(days.getJSONObject(k).optJSONObject("u"))) s.add(u.substring(u.indexOf('|') + 1)); } return s; }
    synchronized JSONObject price(String provider, String model) { return d.optJSONObject("prices").optJSONObject(nameOf(provider, model)); }
    /** Context sizes and list prices, from a public list, once a week. Nothing about the user is sent. Blocking. */
    boolean prices(String provider, String model) {
        Set<String> want = new TreeSet<>();
        try { synchronized (this) {
            for (String m : models()) want.add(nameOf(m.substring(0, m.indexOf('|')), m.substring(m.indexOf('|') + 1))); want.add(nameOf(provider, model)); want.remove("");
            boolean have = true; for (String w : want) have &= d.getJSONObject("prices").has(w);
            if (want.isEmpty() || host.now() - d.optLong("asked") < 7 * DAY && have || host.now() - tried < 300000) return false; tried = host.now(); }
            HttpURLConnection c = (HttpURLConnection) new URL(LIST).openConnection(); c.setConnectTimeout(15000); c.setReadTimeout(20000); ByteArrayOutputStream o = new ByteArrayOutputStream(); InputStream in = c.getInputStream();
            try { byte[] b = new byte[16384]; for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > 12 << 20) return false; } } finally { in.close(); }
            take(new JSONObject(o.toString("UTF-8")).getJSONArray("data"), want); return true;
        } catch (Exception e) { return false; }
    }
    synchronized void take(JSONArray l, Set<String> want) throws JSONException {
        JSONObject p = d.getJSONObject("prices"); for (String w : want) p.put(w, JSONObject.NULL);
        for (int i = 0; i < l.length(); i++) { JSONObject x = l.getJSONObject(i); String n = plain(x.optString("id")); if (!want.contains(n)) continue; JSONObject c = x.optJSONObject("pricing"); if (c == null) c = new JSONObject(); double in = Math.max(0, c.optDouble("prompt", 0)) * 1e6;
            p.put(n, new JSONObject().put("ctx", x.optLong("context_length")).put("in", in).put("cached", c.has("input_cache_read") ? Math.max(0, c.optDouble("input_cache_read", 0)) * 1e6 : in).put("out", Math.max(0, c.optDouble("completion", 0)) * 1e6)); }
        d.put("asked", host.now()); save();
    }
    /** Dollars for one line, or NaN when its price is not known. */
    double cost(String k, JSONArray u) { String[] s = k.split("\\|", 3); if (s[0].equals("live")) return u.optDouble(6) / 60000 * CALL; if (s[0].equals("hear")) return 0; JSONObject c = price(s[1], s[2]); return c == null ? s[1].equals("custom") ? 0 : Double.NaN : ((u.optDouble(2) - u.optDouble(3)) * c.optDouble("in") + u.optDouble(3) * c.optDouble("cached") + u.optDouble(4) * c.optDouble("out")) / 1e6; }

    /** Sums per group: answers, requests, input, cached, output, thinking, ms, failed, first, dollars. by: 0 purpose, 1 model, 2 device, 3 all together. */
    private Map<String, double[]> sum(int days, int by) throws JSONException {
        String from = day(host.now() - (days - 1) * DAY); Map<String, double[]> m = new TreeMap<>();
        for (JSONObject o : all()) { JSONObject ds = o.optJSONObject("days"); for (String k : keys(ds)) { if (k.compareTo(from) < 0) continue; JSONObject us = ds.getJSONObject(k).optJSONObject("u");
            for (String u : keys(us)) { String[] s = u.split("\\|", 3); JSONArray a = us.getJSONArray(u); String g = by == 0 ? s[0] : by == 1 ? s[2] : by == 2 ? o.optString("name") : ""; double[] x = m.get(g); if (x == null) m.put(g, x = new double[10]); for (int i = 0; i < 9; i++) x[i] += a.optDouble(i, 0); double c = cost(u, a); if (!Double.isNaN(c)) x[9] += c; } } }
        return m;
    }
    synchronized double month() { try { double[] x = sum(Calendar.getInstance().get(Calendar.DAY_OF_MONTH), 3).get(""); return x == null ? 0 : x[9]; } catch (JSONException e) { return 0; } }
    private static String line(String n, double[] x) { return n + ": " + (long) x[0] + " answers, " + (long) x[1] + " requests, " + (long) x[2] + " tokens in (" + (long) x[3] + " of them cached), " + (long) x[4] + " out" + (x[9] > 0 ? String.format(Locale.US, ", about $%.3f", x[9]) : ""); }
    /** In words, for Krys itself. */
    synchronized String words(int days) {
        try {
            StringBuilder b = new StringBuilder("Your own usage in the last " + days + " day" + (days == 1 ? "" : "s") + ", counted by the app; money is an estimate from public list prices, not the bill.\n"); double[] a = sum(days, 3).get(""); b.append(line("Together", a == null ? new double[10] : a));
            String[] t = {"By purpose:", "By model:", "By device:"};
            for (int by = 0; by < 3; by++) { b.append('\n').append(t[by]); Map<String, double[]> m = sum(days, by); if (m.isEmpty()) b.append("\n- nothing yet"); for (Map.Entry<String, double[]> e : m.entrySet()) { String n = e.getKey(); if (by == 0) for (String[] w : WHAT) if (w[0].equals(n)) n = w[1]; b.append("\n- ").append(by == 0 && e.getKey().equals("live") ? String.format(Locale.US, "Live calls: %d minutes, about $%.2f", Math.round(e.getValue()[6] / 60000), e.getValue()[9]) : line(n, e.getValue())); } }
            double[] q = sum(days, 0).get("ask"); if (q != null && q[0] > 0) b.append(String.format(Locale.US, "\nA question took %.1f seconds and %.1f requests on average; the first words came after %.1f seconds.", q[6] / q[0] / 1000, q[1] / q[0], q[8] / q[0] / 1000));
            Map<String, int[]> tools = new TreeMap<>(); String from = day(host.now() - (days - 1) * DAY); for (JSONObject o : all()) { JSONObject ds = o.optJSONObject("days"); for (String k : keys(ds)) if (k.compareTo(from) >= 0) { JSONObject ts = ds.getJSONObject(k).optJSONObject("t"); for (String n : keys(ts)) { int[] x = tools.get(n); if (x == null) tools.put(n, x = new int[2]); x[0] += ts.getJSONArray(n).optInt(0); x[1] += ts.getJSONArray(n).optInt(1); } } }
            List<String> names = new ArrayList<>(tools.keySet()); final Map<String, int[]> f = tools; Collections.sort(names, new Comparator<String>() { public int compare(String x, String y) { return f.get(y)[0] - f.get(x)[0]; } }); b.append("\nTools used most: "); for (int i = 0; i < Math.min(12, names.size()); i++) { int[] x = tools.get(names.get(i)); b.append(i > 0 ? ", " : "").append(names.get(i)).append(' ').append(x[0]).append(x[1] > 0 ? " (" + x[1] + " failed)" : ""); } if (names.isEmpty()) b.append("none"); b.append('.');
            JSONObject l = d.optJSONObject("last"); if (l != null) { JSONObject p = price(l.optString("provider"), l.optString("model")); b.append("\nThe last question: ").append(l.optLong("top")).append(" tokens at its largest").append(p != null && p.optLong("ctx") > 0 ? " of the " + p.optLong("ctx") + " the model can take" : "").append("; at the start: ").append(l.getJSONObject("parts")).append('.'); JSONArray st = l.optJSONArray("steps"); if (st != null && st.length() > 0) b.append("\nWhere its ").append(String.format(Locale.US, "%.1f", l.optLong("ms") / 1000.0)).append(" seconds went, step by step: ").append(steps(st)).append('.'); }
            return b.toString();
        } catch (JSONException e) { return "Nothing was counted yet."; }
    }
    synchronized JSONObject view() throws JSONException {
        JSONObject p = new JSONObject(); for (String m : models()) { JSONObject x = price(m.substring(0, m.indexOf('|')), m.substring(m.indexOf('|') + 1)); p.put(m, x == null ? JSONObject.NULL : x); }
        return new JSONObject().put("days", recent(35)).put("others", host.others()).put("last", d.opt("last") == null ? JSONObject.NULL : d.get("last")).put("prices", p).put("call", CALL).put("month", month());
    }
}

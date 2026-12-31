package dev.ofir.companion;

import java.text.*;
import java.util.*;
import java.util.regex.*;
import org.json.*;

/** Everything ever said, kept by month and searchable. Months merge by exchange id, in any order. The same rules as history.js. */
public final class History {
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}]+");
    private static final Set<String> STOP = new HashSet<>(Arrays.asList(("the and for you that this with are was what when did about from have how can our your not but "
            + "של את על לא מה זה אני עם יש איך האם אם גם הוא היא").split(" ")));
    public final TreeMap<String, Map<String, JSONObject>> months = new TreeMap<>();
    public final Set<String> dirty = new HashSet<>();

    private Set<String> deleted = new HashSet<>();
    public synchronized void setDeleted(Set<String> ids) { deleted = new HashSet<>(ids); for (Map.Entry<String, Map<String, JSONObject>> e : months.entrySet()) for (String id : deleted) if (e.getValue().remove(id) != null) dirty.add(e.getKey()); }
    static String month(long t) { SimpleDateFormat f = new SimpleDateFormat("yyyy-MM", Locale.US); f.setTimeZone(TimeZone.getTimeZone("UTC")); return f.format(new Date(t)); }

    /** Lower case; Hebrew words with and without attached prefixes, English ones without common endings. */
    static List<String> words(String s) {
        List<String> out = new ArrayList<>();
        Matcher m = WORD.matcher(Normalizer.normalize(s, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[\\u0591-\\u05c7]", ""));
        while (m.find()) {
            String w = m.group();
            if (w.length() < 2 || STOP.contains(w)) continue;
            if (w.matches("[\\u05d0-\\u05ea]+")) { String r = w; for (int i = 0; i < 2 && r.length() > 3 && "והבלכמש".indexOf(r.charAt(0)) >= 0; i++) out.add(r = r.substring(1)); }
            else if (w.length() > 4 && w.matches("[a-z]+")) w = w.replaceAll("(?:ing|ed|es|s)$", "");
            out.add(w);
        }
        return out;
    }

    public synchronized int add(List<JSONObject> turns, long wiped) {
        int n = 0;
        for (JSONObject x : turns) {
            if (x == null || x.optString("id").isEmpty() || deleted.contains(x.optString("id")) || x.optLong("t") <= wiped) continue;
            String m = month(x.optLong("t"));
            Map<String, JSONObject> b = months.get(m);
            if (b == null) months.put(m, b = new HashMap<>());
            if (!b.containsKey(x.optString("id"))) { b.put(x.optString("id"), x); dirty.add(m); n++; }
        }
        return n;
    }
    public synchronized void wipe(long until) {
        for (Map.Entry<String, Map<String, JSONObject>> e : months.entrySet())
            for (Iterator<JSONObject> i = e.getValue().values().iterator(); i.hasNext(); ) if (i.next().optLong("t") <= until) { i.remove(); dirty.add(e.getKey()); }
    }
    public synchronized int size() { int n = 0; for (Map<String, JSONObject> b : months.values()) n += b.size(); return n; }
    public synchronized List<JSONObject> doc(String m) {
        List<JSONObject> l = new ArrayList<>(months.containsKey(m) ? months.get(m).values() : new ArrayList<JSONObject>());
        Collections.sort(l, new Comparator<JSONObject>() { public int compare(JSONObject a, JSONObject b) { int c = Long.compare(a.optLong("t"), b.optLong("t")); return c != 0 ? c : a.optString("id").compareTo(b.optString("id")); } });
        return l;
    }

    /** One page for the user to read, newest first. before: only older than this; 0 for the newest. device: only from there. query: only what matches. */
    public synchronized JSONObject page(String query, long before, String device, int max) throws JSONException {
        List<JSONObject> all = new ArrayList<>(), found = new ArrayList<>(); TreeSet<String> devices = new TreeSet<>();
        for (Map<String, JSONObject> b : months.values()) for (JSONObject x : b.values()) { all.add(x); if (!x.optString("d").isEmpty()) devices.add(x.optString("d")); }
        for (JSONObject x : query.trim().isEmpty() ? all : search(Collections.singletonList(query), 0, Long.MAX_VALUE, Integer.MAX_VALUE)) if ((before <= 0 || x.optLong("t") < before) && (device.isEmpty() || x.optString("d").equals(device))) found.add(x);
        Collections.sort(found, (a, b) -> Long.compare(b.optLong("t"), a.optLong("t")));
        JSONArray l = new JSONArray(); for (JSONObject x : found.subList(0, Math.min(max, found.size()))) l.put(x);
        return new JSONObject().put("list", l).put("more", found.size() > max).put("devices", new JSONArray(devices)).put("total", all.size());
    }

    private static final class Hit { JSONObject x; Map<String, Integer> n = new HashMap<>(); int len; double s; }

    /** Best matches for any of the queries (BM25), newest first among equals. */
    public synchronized List<JSONObject> search(List<String> queries, long after, long before, int max) {
        List<Hit> docs = new ArrayList<>();
        double total = 0;
        for (Map<String, JSONObject> b : months.values()) for (JSONObject x : b.values()) {
            if (x.optLong("t") < after || x.optLong("t") >= before) continue;
            Hit h = new Hit();
            h.x = x;
            for (String w : words(x.optString("q") + " " + x.optString("q") + " " + x.optString("a"))) { Integer c = h.n.get(w); h.n.put(w, c == null ? 1 : c + 1); h.len++; }
            total += h.len;
            docs.add(h);
        }
        Set<String> wanted = new LinkedHashSet<>();
        for (String q : queries) wanted.addAll(words(q));
        double avg = docs.isEmpty() || total == 0 ? 1 : total / docs.size();
        for (String w : wanted) {
            int df = 0;
            for (Hit h : docs) if (h.n.containsKey(w)) df++;
            double idf = Math.log(1 + (docs.size() - df + .5) / (df + .5));
            for (Hit h : docs) { Integer f = h.n.get(w); if (f != null) h.s += idf * f * 2.4 / (f + 1.4 * (.4 + .6 * h.len / avg)); }
        }
        if (!wanted.isEmpty()) for (Iterator<Hit> i = docs.iterator(); i.hasNext(); ) if (i.next().s <= 0) i.remove();
        Collections.sort(docs, new Comparator<Hit>() { public int compare(Hit a, Hit b) { int c = Double.compare(b.s, a.s); return c != 0 ? c : Long.compare(b.x.optLong("t"), a.x.optLong("t")); } });
        List<JSONObject> out = new ArrayList<>();
        for (Hit h : docs.subList(0, Math.min(max, docs.size()))) out.add(h.x);
        return out;
    }
}

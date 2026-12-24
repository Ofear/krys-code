package dev.ofir.companion;

import org.json.*;

/** What Krys did on this phone, newest last, with a way back where one exists. Encrypted, and only here. The same as receipts.js. */
public final class Receipts {
    public interface Way { void back(String way, Object value) throws Exception; }
    private final Permits.Store store; private final Way way; private JSONArray l;
    public Receipts(Permits.Store s, Way w) { store = s; way = w; try { String x = s.get(); l = x == null || x.isEmpty() ? new JSONArray() : new JSONArray(x); } catch (JSONException e) { l = new JSONArray(); } }

    public synchronized void add(String what, String how, Object value, String asked) {
        try {
            JSONObject r = new JSONObject().put("id", String.format("%06x", new java.security.SecureRandom().nextInt(1 << 24))).put("t", System.currentTimeMillis()).put("what", what.length() > 300 ? what.substring(0, 300) : what).put("asked", asked);
            if (how != null && value != null) r.put("way", how).put("value", value);
            l.put(r);
            JSONArray o = new JSONArray();
            for (int i = Math.max(0, l.length() - 300); i < l.length(); i++) o.put(l.get(i));
            store.set((l = o).toString());
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    public synchronized JSONArray view(int n) throws JSONException {
        JSONArray o = new JSONArray();
        for (int i = l.length() - 1; i >= 0 && o.length() < n; i--) { JSONObject r = l.getJSONObject(i), c = new JSONObject().put("id", r.optString("id")).put("t", r.optLong("t")).put("what", r.optString("what")).put("asked", r.optString("asked")).put("can", r.has("way") && !r.has("undone")); if (r.has("undone")) c.put("undone", r.optLong("undone")); o.put(c); }
        return o;
    }
    /** Without an id, the last thing that can be undone. */
    public synchronized String undo(String id) throws Exception {
        JSONObject r = null;
        for (int i = l.length() - 1; i >= 0 && r == null; i--) { JSONObject x = l.getJSONObject(i); if (id.isEmpty() ? x.has("way") && !x.has("undone") : x.optString("id").equals(id)) r = x; }
        if (r == null) return id.isEmpty() ? "Nothing I did lately can be undone." : "There is no such entry.";
        if (r.has("undone")) return "That was already undone.";
        if (!r.has("way")) return "That can't be undone: " + r.optString("what");
        way.back(r.getString("way"), r.get("value"));
        r.put("undone", System.currentTimeMillis());
        store.set(l.toString());
        return "Undone: " + r.optString("what");
    }
}

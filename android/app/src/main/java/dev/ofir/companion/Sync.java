package dev.ofir.companion;

import java.io.*;
import java.net.*;
import java.security.*;
import java.text.Normalizer;
import java.util.Arrays;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.json.*;

/** Keeps a Mind in step through one file in the user's own Google Drive or a secret GitHub gist, in the same format as sync.js. Either only ever sees ciphertext. Blocking. */
public final class Sync {
    private static final String FILE = "krys-sync.json", OLD = "krys-history-", SEEN = "krys-seen-";
    private static final int ROUNDS = 600000;

    /** What connecting yields and the phone stores: the token, the gist, and the key made from the passphrase. */
    public static final class Link {
        final String token, id;
        final byte[] key, salt;
        Link(String token, String id, byte[] key, byte[] salt) { this.token = token; this.id = id; this.key = key; this.salt = salt; }
        String json() throws JSONException {
            return new JSONObject().put("token", token).put("id", id).put("key", WebSocket.Base64.encode(key)).put("salt", WebSocket.Base64.encode(salt)).toString();
        }
        static Link from(String s) throws JSONException {
            JSONObject o = new JSONObject(s);
            return new Link(o.getString("token"), o.getString("id"), WebSocket.Base64.decode(o.getString("key")), WebSocket.Base64.decode(o.getString("salt")));
        }
    }

    public static final class Failure extends IOException {
        public final int status;
        Failure(int status, String m) { super(m); this.status = status; }
    }

    /** Where the locked copy lives. */
    private interface Place {
        String find() throws IOException, JSONException;
        String[] read(String id, String tag) throws IOException, JSONException; // text and tag, or null when nothing changed
        String create(String text) throws IOException, JSONException;
        void write(String id, String text) throws IOException, JSONException;
        void erase(String id) throws IOException, JSONException;
    }
    private static final class Reply { int status; String body = "", etag; }
    private static final String DAMAGED = "The synced copy is damaged. Erase it and connect again.";

    public final Link link;
    private final Place place;
    private String tag = "", remote;

    /** @param base null for the real services */
    public Sync(Link link, String base) { this.link = link; place = place(link.token, base); }
    Google drive() { return (Google) place; }
    boolean google() { return place instanceof Google; }
    private static Place place(String token, String base) { return token.startsWith("{") ? new Google(token, base) : new GitHub(token, base == null ? "https://api.github.com" : base); }

    static byte[] derive(String pass, byte[] salt) throws GeneralSecurityException {
        PBEKeySpec spec = new PBEKeySpec(Normalizer.normalize(pass, Normalizer.Form.NFKC).trim().toCharArray(), salt, ROUNDS, 256);
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
    }

    static String seal(String doc, byte[] key, byte[] salt) throws GeneralSecurityException, JSONException, UnsupportedEncodingException {
        byte[] iv = new byte[12];
        new SecureRandom().nextBytes(iv);
        return new JSONObject().put("krys", 1).put("salt", WebSocket.Base64.encode(salt)).put("iv", WebSocket.Base64.encode(iv))
                .put("data", WebSocket.Base64.encode(cipher(Cipher.ENCRYPT_MODE, key, iv).doFinal(doc.getBytes("UTF-8")))).toString();
    }

    static JSONObject open(String text, byte[] key) throws IOException, JSONException {
        JSONObject e = new JSONObject(text);
        try { return new JSONObject(new String(cipher(Cipher.DECRYPT_MODE, key, WebSocket.Base64.decode(e.getString("iv"))).doFinal(WebSocket.Base64.decode(e.getString("data"))), "UTF-8")); }
        catch (GeneralSecurityException x) { throw new IOException("That passphrase doesn't match the one on your other devices."); }
    }

    private static Cipher cipher(int mode, byte[] key, byte[] iv) throws GeneralSecurityException, UnsupportedEncodingException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        c.updateAAD("krys-sync-v1".getBytes("UTF-8"));
        return c;
    }

    /** One HTTPS exchange. Errors come back as replies; only an unreachable server throws. */
    private static Reply http(String who, String method, String url, byte[] body, String type, String... headers) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            try { c.setRequestMethod(method); }
            catch (ProtocolException e) { c.setRequestMethod("POST"); c.setRequestProperty("X-HTTP-Method-Override", method); } // desktop Java, in tests
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(8000);
            c.setReadTimeout(20000);
            c.setRequestProperty("User-Agent", "Krys");
            for (int i = 0; i < headers.length; i += 2) c.setRequestProperty(headers[i], headers[i + 1]);
            Reply r = new Reply();
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", type);
                OutputStream o = c.getOutputStream();
                o.write(body);
                o.close();
            }
            r.status = c.getResponseCode();
            r.etag = c.getHeaderField("ETag");
            InputStream in = r.status == 204 || r.status == 304 ? null : r.status >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            if (in != null) { byte[] buf = new byte[8192]; for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n); }
            r.body = b.toString("UTF-8");
            return r;
        } catch (IOException e) { throw new IOException("I can't reach " + who + " right now."); }
        finally { c.disconnect(); }
    }

    private static final class GitHub implements Place {
        private final String token, base;
        GitHub(String token, String base) { this.token = token; this.base = base; }

        private Reply q(String method, String path, JSONObject body, String tag) throws IOException {
            String[] h = {"Authorization", "Bearer " + token, "Accept", "application/vnd.github+json", "X-GitHub-Api-Version", "2026-03-10", "If-None-Match", tag};
            Reply r = http("GitHub", method, base + path, body == null ? null : body.toString().getBytes("UTF-8"), "application/json", tag.isEmpty() ? Arrays.copyOf(h, 6) : h);
            if (r.status == 304 || r.status / 100 == 2) return r;
            throw new Failure(r.status, r.status == 401 ? "GitHub didn't accept that token. It may have expired."
                    : r.status == 404 && !method.equals("POST") ? "The synced copy is gone." : r.status == 403 || r.status == 404 ? "GitHub refused. The token needs permission for gists."
                    : "GitHub returned error " + r.status + ".");
        }
        private static JSONObject file(String content) throws JSONException { return new JSONObject().put("files", new JSONObject().put(FILE, new JSONObject().put("content", content))); }

        public String find() throws IOException, JSONException {
            JSONObject found = null;
            for (int page = 1; page <= 10; page++) {
                JSONArray list = new JSONArray(q("GET", "/gists?per_page=100&page=" + page, null, "").body);
                for (int i = 0; i < list.length(); i++) {
                    JSONObject g = list.getJSONObject(i);
                    if (g.getJSONObject("files").has(FILE) && (found == null || g.getString("created_at").compareTo(found.getString("created_at")) < 0)) found = g;
                }
                if (list.length() < 100) break;
            }
            return found == null ? null : found.getString("id");
        }
        public String[] read(String id, String tag) throws IOException, JSONException {
            Reply r = q("GET", "/gists/" + id, null, tag);
            if (r.status == 304) return null;
            JSONObject f = new JSONObject(r.body).getJSONObject("files").optJSONObject(FILE);
            if (f == null || f.optBoolean("truncated")) throw new IOException(DAMAGED);
            return new String[]{f.getString("content"), r.etag == null ? "" : r.etag};
        }
        public String create(String text) throws IOException, JSONException { return new JSONObject(q("POST", "/gists", file(text).put("description", "Krys (encrypted)").put("public", false), "").body).getString("id"); }
        public void write(String id, String text) throws IOException, JSONException { q("PATCH", "/gists/" + id, file(text), ""); }
        public void erase(String id) throws IOException { q("DELETE", "/gists/" + id, null, ""); }
    }

    /** The user's own Google Drive, in the hidden folder only this app can open. The token is JSON: client, secret, refresh. */
    interface Tokens { String get(String account) throws IOException; void drop(String token); }
    static volatile Tokens tokens;
    /** Whose Drive a token opens. */
    static String owner(String token) throws IOException, JSONException {
        Reply r = http("Google", "GET", "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", null, null, "Authorization", "Bearer " + token);
        if (r.status != 200) throw new IOException(r.body.contains("SERVICE_DISABLED") || r.body.contains("accessNotConfigured") ? "Google Drive isn't switched on for Krys yet." : "Google Drive returned error " + r.status + ".");
        return new JSONObject(r.body).getJSONObject("user").getString("emailAddress");
    }

    static final class Google implements Place {
        private final JSONObject c;
        private final String api, auth;
        private String access = "";
        private long until;

        Google(String token, String base) {
            try { c = new JSONObject(token); } catch (JSONException e) { throw new IllegalArgumentException("Sign in to Google again."); }
            api = base == null ? "https://www.googleapis.com" : base;
            auth = auth(base);
        }
        private static String auth(String base) { return base == null ? "https://oauth2.googleapis.com" : base; }

        private static JSONObject form(String url, String... kv) throws IOException, JSONException {
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < kv.length; i += 2) b.append(i == 0 ? "" : "&").append(kv[i]).append('=').append(URLEncoder.encode(kv[i + 1], "UTF-8"));
            Reply r = http("Google", "POST", url, b.toString().getBytes("UTF-8"), "application/x-www-form-urlencoded");
            JSONObject o;
            try { o = new JSONObject(r.body); } catch (JSONException e) { o = new JSONObject(); }
            return o.put("status", r.status);
        }
        private static String why(JSONObject r) { return "Google said no: " + r.optString("error_description", r.optString("error", String.valueOf(r.optInt("status")))); }

        Reply q(String method, String path, String body, String type) throws IOException, JSONException {
            for (boolean again = false; ; again = true) {
                if (c.has("account")) { // on the phone, Android itself holds the sign-in
                    if (access.isEmpty() || System.currentTimeMillis() > until) { access = tokens.get(c.getString("account")); until = System.currentTimeMillis() + 1800000; }
                } else if (access.isEmpty() || System.currentTimeMillis() > until) {
                    JSONObject t = form(auth + "/token", "client_id", c.getString("client"), "client_secret", c.getString("secret"), "refresh_token", c.getString("refresh"), "grant_type", "refresh_token");
                    if (!t.has("access_token")) throw new Failure(t.optInt("status"), t.optString("error").equals("invalid_grant") ? "Google signed Krys out. Disconnect and sign in again." : why(t));
                    access = t.getString("access_token");
                    until = System.currentTimeMillis() + (t.optLong("expires_in", 3600) - 60) * 1000;
                }
                Reply r = http("Google", method, api + path, body == null ? null : body.getBytes("UTF-8"), type, "Authorization", "Bearer " + access);
                if (r.status / 100 == 2) return r;
                if (r.status == 401 && !again) { if (c.has("account")) tokens.drop(access); access = ""; continue; }
                throw new Failure(r.status, r.status == 404 ? "The synced copy is gone."
                        : r.body.contains("accessNotConfigured") || r.body.contains("SERVICE_DISABLED") ? "The Google Drive API is still off in your Google Cloud project. Turn it on, wait a minute and try again."
                        : r.body.contains("storageQuota") ? "Your Google Drive is full." : "Google Drive returned error " + r.status + ".");
            }
        }
        public String find() throws IOException, JSONException {
            JSONArray f = new JSONObject(q("GET", "/drive/v3/files?spaces=appDataFolder&orderBy=createdTime&fields=files(id)&q=" + URLEncoder.encode("name='" + FILE + "'", "UTF-8"), null, null).body).optJSONArray("files");
            return f == null || f.length() == 0 ? null : f.getJSONObject(0).getString("id");
        }
        public String[] read(String id, String tag) throws IOException, JSONException {
            String now = new JSONObject(q("GET", "/drive/v3/files/" + id + "?fields=md5Checksum", null, null).body).optString("md5Checksum");
            return !now.isEmpty() && now.equals(tag) ? null : new String[]{q("GET", "/drive/v3/files/" + id + "?alt=media", null, null).body, now};
        }
        public String create(String text) throws IOException, JSONException { return create(text, FILE); }
        JSONArray files() throws IOException, JSONException { return files(OLD); }
        JSONArray files(String start) throws IOException, JSONException {
            JSONArray f = new JSONObject(q("GET", "/drive/v3/files?spaces=appDataFolder&orderBy=createdTime&pageSize=1000&fields=files(id,name,md5Checksum)&q=" + URLEncoder.encode("name contains '" + start + "'", "UTF-8"), null, null).body).optJSONArray("files");
            return f == null ? new JSONArray() : f;
        }
        String create(String text, String name) throws IOException, JSONException {
            String b = "krys" + Long.toHexString(new SecureRandom().nextLong()) + Long.toHexString(new SecureRandom().nextLong()), part = "Content-Type: application/json; charset=UTF-8\r\n\r\n";
            return new JSONObject(q("POST", "/upload/drive/v3/files?uploadType=multipart&fields=id", "--" + b + "\r\n" + part + new JSONObject().put("name", name).put("parents", new JSONArray().put("appDataFolder"))
                    + "\r\n--" + b + "\r\n" + part + text + "\r\n--" + b + "--", "multipart/related; boundary=" + b).body).getString("id");
        }
        public void write(String id, String text) throws IOException, JSONException { q("PATCH", "/upload/drive/v3/files/" + id + "?uploadType=media&fields=id", text, "application/json"); }
        public void erase(String id) throws IOException, JSONException {
            JSONArray f = files("krys-");
            for (int i = 0; i < f.length(); i++) if (!f.getJSONObject(i).getString("id").equals(id)) q("DELETE", "/drive/v3/files/" + f.getJSONObject(i).getString("id"), null, null);
            q("DELETE", "/drive/v3/files/" + id, null, null);
        }
    }

    // ---- joining without a passphrase, the same as sync.js ----

    private static final String JOIN = "krys-join-", KEYS = "krys-keys.json";
    interface Waiting { void code(String digits); boolean stopped(); }
    public static final class Request { String id, name, code; JSONObject j; }

    static String digits(String pub) throws GeneralSecurityException {
        byte[] b = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new PBEKeySpec(pub.toCharArray(), "krys-code-v1".getBytes(), 200000, 32)).getEncoded();
        long n = ((b[0] & 255L) << 24 | (b[1] & 255) << 16 | (b[2] & 255) << 8 | b[3] & 255) % 1000000;
        String s = String.format(java.util.Locale.US, "%06d", n);
        return s.substring(0, 3) + " " + s.substring(3);
    }
    private static KeyPair pair() throws GeneralSecurityException { KeyPairGenerator g = KeyPairGenerator.getInstance("EC"); g.initialize(new java.security.spec.ECGenParameterSpec("secp256r1")); return g.generateKeyPair(); }
    private static byte[] wrapKey(PrivateKey mine, String theirs, String a, String b) throws GeneralSecurityException, UnsupportedEncodingException {
        KeyAgreement k = KeyAgreement.getInstance("ECDH");
        k.init(mine);
        k.doPhase(KeyFactory.getInstance("EC").generatePublic(new java.security.spec.X509EncodedKeySpec(WebSocket.Base64.decode(theirs))), true);
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        d.update("krys-join-v1".getBytes("UTF-8"));
        d.update(k.generateSecret());
        d.update(a.getBytes("UTF-8"));
        return d.digest(b.getBytes("UTF-8"));
    }
    private static byte[] random(int n) { byte[] b = new byte[n]; new SecureRandom().nextBytes(b); return b; }

    /** Joins the user's other devices, or is the first. The first makes the key; the others get it from a device the user already has, once they say yes there. */
    static Link join(String token, String name, Mind mind, String base, boolean fresh, long every, Waiting w) throws IOException, JSONException, GeneralSecurityException, InterruptedException {
        Google at = new Google(token, base);
        String found = at.find();
        if (found != null && fresh) { at.erase(found); found = null; }
        if (found == null) {
            byte[] key = random(32), salt = random(16);
            String id = at.create(seal(mind.json(), key, salt));
            found = at.find();
            if (id.equals(found)) return new Link(token, id, key, salt);
            at.q("DELETE", "/drive/v3/files/" + id, null, null); // another device was first after all
        }
        KeyPair me = pair();
        String pub = WebSocket.Base64.encode(me.getPublic().getEncoded()), id = at.create(new JSONObject().put("v", 1).put("name", name).put("t", System.currentTimeMillis()).put("pub", pub).toString(), JOIN + Long.toHexString(new SecureRandom().nextLong()) + ".json");
        try {
            w.code(digits(pub));
            for (long end = System.currentTimeMillis() + 900000; System.currentTimeMillis() < end; ) {
                Thread.sleep(every);
                if (w.stopped()) throw new IOException("Joining was cancelled.");
                JSONObject a;
                try { a = new JSONObject(at.read(id, "")[0]); }
                catch (Failure e) { if (e.status == 404) throw new IOException("The request was removed. Try again."); continue; }
                catch (IOException | JSONException e) { continue; }
                if (a.has("no")) throw new IOException("The other device said no.");
                if (!a.has("key")) continue;
                byte[] key = WebSocket.Base64.decode(open(a.getString("key"), wrapKey(me.getPrivate(), a.getString("pub2"), a.getString("pub2"), pub)).getString("k"));
                String text = at.read(found, "")[0];
                open(text, key);
                return new Link(token, found, key, WebSocket.Base64.decode(new JSONObject(text).getString("salt")));
            }
            throw new IOException("No other device answered. Open Krys on one and try again.");
        } finally { try { at.q("DELETE", "/drive/v3/files/" + id, null, null); } catch (IOException e) { /* it runs out by itself */ } }
    }

    /** Devices waiting to be let in. */
    java.util.List<Request> joins() throws IOException, JSONException, GeneralSecurityException {
        java.util.List<Request> out = new java.util.ArrayList<>();
        if (!google()) return out;
        Google g = (Google) place;
        JSONArray f = g.files(JOIN);
        for (int i = 0; i < f.length(); i++) {
            Request r = new Request();
            r.id = f.getJSONObject(i).getString("id");
            try { r.j = new JSONObject(g.read(r.id, "")[0]); } catch (IOException | JSONException e) { continue; }
            long age = System.currentTimeMillis() - r.j.optLong("t");
            if (age > 86400000) { try { g.q("DELETE", "/drive/v3/files/" + r.id, null, null); } catch (IOException e) { /* later */ } continue; }
            if (r.j.has("key") || r.j.has("no") || age > 3600000) continue;
            r.name = r.j.optString("name", "A device");
            if (r.name.length() > 40) r.name = r.name.substring(0, 40);
            r.code = digits(r.j.getString("pub"));
            out.add(r);
        }
        return out;
    }
    void answer(Request r, boolean yes) throws IOException, JSONException, GeneralSecurityException {
        if (!yes) { place.write(r.id, r.j.put("no", 1).toString()); return; }
        KeyPair e = pair();
        String pub = r.j.getString("pub"), pub2 = WebSocket.Base64.encode(e.getPublic().getEncoded());
        place.write(r.id, r.j.put("pub2", pub2).put("key", seal(new JSONObject().put("k", WebSocket.Base64.encode(link.key)).toString(), wrapKey(e.getPrivate(), pub, pub2, pub), link.salt)).toString());
    }

    private String keysTag = "", keysMine = "";
    /** AI keys and chosen models, shared between approved devices only. mine: name to { t, v }. Returns whatever is newer elsewhere. */
    JSONObject secrets(JSONObject mine) throws IOException, JSONException, GeneralSecurityException {
        JSONObject news = new JSONObject();
        if (!google()) return news;
        Google g = (Google) place;
        JSONArray l = g.files(KEYS);
        JSONObject f = l.length() == 0 ? null : l.getJSONObject(0);
        if (f != null && f.optString("md5Checksum").equals(keysTag) && mine.toString().equals(keysMine)) return news;
        JSONObject all = f == null ? new JSONObject() : open(g.read(f.getString("id"), "")[0], link.key);
        boolean send = f == null && mine.length() > 0;
        for (java.util.Iterator<String> i = mine.keys(); i.hasNext(); ) { String k = i.next(); if (!all.has(k) || mine.getJSONObject(k).optLong("t") > all.getJSONObject(k).optLong("t")) { all.put(k, mine.getJSONObject(k)); send = true; } }
        for (java.util.Iterator<String> i = all.keys(); i.hasNext(); ) { String k = i.next(); if (!mine.has(k) || all.getJSONObject(k).optLong("t") > mine.getJSONObject(k).optLong("t")) news.put(k, all.getJSONObject(k)); }
        String tag = f == null ? "" : f.optString("md5Checksum");
        if (send) {
            String text = seal(all.toString(), link.key, link.salt);
            if (f == null) g.create(text, KEYS); else g.write(f.getString("id"), text);
            StringBuilder b = new StringBuilder();
            for (byte x : MessageDigest.getInstance("MD5").digest(text.getBytes("UTF-8"))) b.append(String.format("%02x", x));
            tag = b.toString();
        }
        keysTag = tag;
        keysMine = mine.toString();
        return news;
    }

    static void checkPass(String pass) throws IOException { if (pass.trim().length() < 12) throw new IOException("Use a passphrase of at least 12 characters, such as four random words."); }

    /** Joins the copy the other devices use, or starts it. */
    public static Link connect(String token, String pass, Mind mind, String base) throws IOException, JSONException, GeneralSecurityException {
        token = token.trim();
        checkPass(pass);
        Place at = place(token, base);
        String found = at.find();
        if (found != null) {
            String text = at.read(found, "")[0];
            byte[] salt;
            try { salt = WebSocket.Base64.decode(new JSONObject(text).getString("salt")); } catch (JSONException e) { throw new IOException(DAMAGED); }
            byte[] key = derive(pass, salt);
            open(text, key);
            return new Link(token, found, key, salt);
        }
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        byte[] key = derive(pass, salt);
        return new Link(token, at.create(seal(mind.json(), key, salt)), key, salt);
    }

    /** Pull, merge, and push only when the shared copy lacks something. True if the mind changed. */
    public boolean run(Mind mind) throws IOException, JSONException, GeneralSecurityException {
        String[] r = place.read(link.id, tag);
        boolean changed = false;
        if (r != null) {
            JSONObject doc = open(r[0], link.key);
            Mind m = new Mind(null);
            m.merge(doc);
            remote = m.mark();
            tag = r[1];
            changed = mind.merge(doc);
        }
        String mark, json;
        synchronized (mind) { mark = mind.mark(); json = mind.json(); }
        if (!mark.equals(remote)) {
            place.write(link.id, seal(json, link.key, link.salt));
            remote = mark;
            tag = "";
        }
        return changed;
    }

    /** The full history, one file a month, Google Drive only. seen: month to what the shared copy looked like last time. */
    public boolean history(History h, JSONObject seen, long wiped) throws IOException, JSONException, GeneralSecurityException {
        if (!google()) return false;
        Google g = (Google) place;
        java.util.TreeMap<String, java.util.List<JSONObject>> months = new java.util.TreeMap<>();
        JSONArray all = g.files();
        for (int i = 0; i < all.length(); i++) {
            JSONObject f = all.getJSONObject(i);
            String m = f.getString("name").substring(OLD.length(), OLD.length() + 7);
            if (!months.containsKey(m)) months.put(m, new java.util.ArrayList<JSONObject>());
            months.get(m).add(f);
        }
        java.util.Set<String> names = new java.util.TreeSet<>(months.keySet());
        synchronized (h) { names.addAll(h.dirty); }
        int changed = 0;
        for (String m : names) {
            java.util.List<JSONObject> fs = months.containsKey(m) ? months.get(m) : new java.util.ArrayList<JSONObject>();
            StringBuilder t = new StringBuilder();
            for (JSONObject f : fs) t.append(t.length() > 0 ? "," : "").append(f.optString("md5Checksum"));
            if (seen.has(m) && seen.optString(m).equals(t.toString()) && !h.dirty.contains(m)) continue;
            java.util.Set<String> there = new java.util.HashSet<>();
            for (JSONObject f : fs) {
                JSONArray a = open(g.read(f.getString("id"), "")[0], link.key).getJSONArray("turns");
                java.util.List<JSONObject> l = new java.util.ArrayList<>();
                for (int i = 0; i < a.length(); i++) { l.add(a.getJSONObject(i)); there.add(a.getJSONObject(i).optString("id")); }
                changed += h.add(l, wiped);
            }
            java.util.List<JSONObject> mine;
            synchronized (h) { mine = h.doc(m); h.dirty.remove(m); }
            boolean write = mine.size() != there.size() || fs.size() > 1;
            JSONArray a = new JSONArray();
            for (JSONObject x : mine) { a.put(x); write |= !there.contains(x.optString("id")); }
            String now = t.toString();
            if (write) try {
                String text = seal(new JSONObject().put("v", 1).put("turns", a).toString(), link.key, link.salt);
                if (fs.isEmpty()) g.create(text, OLD + m + ".json");
                else { g.write(fs.get(0).getString("id"), text); for (JSONObject f : fs.subList(1, fs.size())) g.q("DELETE", "/drive/v3/files/" + f.getString("id"), null, null); }
                StringBuilder b = new StringBuilder();
                for (byte x : MessageDigest.getInstance("MD5").digest(text.getBytes("UTF-8"))) b.append(String.format("%02x", x));
                now = b.toString();
            } catch (IOException e) { synchronized (h) { h.dirty.add(m); } throw e; }
            seen.put(m, now);
        }
        return changed > 0;
    }

    private static String md5(String text) throws GeneralSecurityException, UnsupportedEncodingException { StringBuilder b = new StringBuilder(); for (byte x : MessageDigest.getInstance("MD5").digest(text.getBytes("UTF-8"))) b.append(String.format("%02x", x)); return b.toString(); }
    /** Screen memory, one file per day and device, Google Drive only. A device that has it off still erases what the user erased. */
    void screens(Seen s, boolean on) throws IOException, JSONException, GeneralSecurityException {
        if (!google()) return;
        Google g = (Google) place; java.util.Map<String, JSONObject> there = new java.util.TreeMap<>(); JSONArray all = g.files(SEEN);
        for (int i = 0; i < all.length(); i++) { JSONObject f = all.getJSONObject(i); String n = f.getString("name"); n = n.substring(SEEN.length(), n.length() - 5); if (there.containsKey(n)) g.q("DELETE", "/drive/v3/files/" + f.getString("id"), null, null); else there.put(n, f); }
        for (java.util.Map.Entry<String, JSONObject> e : there.entrySet()) { String n = e.getKey(), t = e.getValue().optString("md5Checksum"); if (!s.tags.optString(n).equals(t) && !s.dirty.contains(n)) { s.take(n, open(g.read(e.getValue().getString("id"), "")[0], link.key)); s.tags.put(n, t); } }
        s.tidy();
        for (String n : new java.util.ArrayList<>(s.dirty)) {
            JSONObject doc = s.doc(n), f = there.get(n);
            if (doc == null) { if (f != null) g.q("DELETE", "/drive/v3/files/" + f.getString("id"), null, null); s.tags.remove(n); }
            else if (on || f != null) { String text = seal(doc.toString(), link.key, link.salt); if (f != null) g.write(f.getString("id"), text); else g.create(text, SEEN + n + ".json"); s.tags.put(n, md5(text)); }
            s.dirty.remove(n);
        }
        s.state();
    }
    public void erase() throws IOException, JSONException { place.erase(link.id); }
}

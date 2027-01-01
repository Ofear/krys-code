package dev.ofir.companion;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.regex.*;
import org.json.*;

/** Signs in to a connected service in the user's browser (OAuth 2.1 with PKCE), and keeps the sign-in fresh. The same as signin.js. All calls block. */
final class SignIn {
    interface Browser { void open(String address) throws Exception; boolean stopped(); }
    /** The user has to sign in again. */
    static final class Ended extends IOException { Ended() { super("The sign-in has ended. Press Sign in."); } }
    private static final class Answer { int status; String head = ""; JSONObject body; boolean ok() { return status / 100 == 2; } }
    private static final class Look { JSONObject as; String resource, scope; }

    private static Answer ask(String url, String type, String body, String basic) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(15000); c.setReadTimeout(20000); c.setUseCaches(false);
            c.setRequestProperty("Accept", body != null && type.endsWith("json") ? "application/json, text/event-stream" : "application/json");
            if (!basic.isEmpty()) c.setRequestProperty("Authorization", "Basic " + Base64.getEncoder().encodeToString(basic.getBytes(StandardCharsets.UTF_8)));
            if (body != null) { c.setDoOutput(true); c.setRequestProperty("Content-Type", type); try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); } }
            Answer a = new Answer(); a.status = c.getResponseCode(); a.head = String.valueOf(c.getHeaderField("WWW-Authenticate"));
            InputStream in = a.status >= 400 ? c.getErrorStream() : c.getInputStream(); if (in == null) return a;
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
            try { a.body = new JSONObject(o.toString("UTF-8")); } catch (JSONException e) { /* no JSON */ }
            return a;
        } catch (IOException e) { throw new IOException("The service did not answer."); }
        finally { c.disconnect(); }
    }
    private static JSONObject first(String... urls) { for (String u : urls) if (!u.isEmpty()) try { Answer a = ask(u, "", null, ""); if (a.ok() && a.body != null) return a.body; } catch (IOException e) { /* the next one */ } return null; }
    private static String origin(String u) throws IOException { URL x = new URL(u); return x.getProtocol() + "://" + x.getAuthority(); }
    private static String known(String u, String name) throws IOException { return origin(u) + "/.well-known/" + name + new URL(u).getPath().replaceAll("/$", ""); }
    private static String said(String head, String k) { Matcher m = Pattern.compile(k + "=\"?([^\",]+)").matcher(head); return m.find() ? m.group(1).trim() : ""; }
    private static String enc(String s) { try { return URLEncoder.encode(s, "UTF-8"); } catch (UnsupportedEncodingException e) { throw new IllegalStateException(e); } }
    private static String form(Map<String, String> m) { StringBuilder b = new StringBuilder(); for (Map.Entry<String, String> e : m.entrySet()) if (!e.getValue().isEmpty()) b.append(b.length() > 0 ? "&" : "").append(enc(e.getKey())).append('=').append(enc(e.getValue())); return b.toString(); }
    private static String code(int n) { byte[] b = new byte[n]; new SecureRandom().nextBytes(b); return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }

    private static Look look(String url) throws IOException, JSONException {
        String hello = new JSONObject().put("jsonrpc", "2.0").put("id", 1).put("method", "initialize").put("params", new JSONObject().put("protocolVersion", "2025-11-25").put("capabilities", new JSONObject()).put("clientInfo", new JSONObject().put("name", "Krys").put("version", "1"))).toString();
        Answer a = ask(url, "application/json", hello, ""); Look l = new Look();
        JSONObject res = first(said(a.head, "resource_metadata"), known(url, "oauth-protected-resource"), origin(url) + "/.well-known/oauth-protected-resource"); if (res == null) res = new JSONObject();
        JSONArray at = res.optJSONArray("authorization_servers"); String s = at == null || at.length() == 0 ? origin(url) : at.getString(0);
        l.as = first(known(s, "oauth-authorization-server"), known(s, "openid-configuration"), s.replaceAll("/$", "") + "/.well-known/openid-configuration");
        if (l.as == null || l.as.optString("authorization_endpoint").isEmpty() || l.as.optString("token_endpoint").isEmpty()) throw new IOException("This service has no sign-in that an app can use.");
        l.resource = res.optString("resource", url); l.scope = said(a.head, "scope");
        JSONArray sc = res.optJSONArray("scopes_supported"); if (l.scope.isEmpty() && sc != null) { StringBuilder b = new StringBuilder(); for (int i = 0; i < sc.length(); i++) b.append(i > 0 ? " " : "").append(sc.getString(i)); l.scope = b.toString(); }
        JSONArray can = l.as.optJSONArray("scopes_supported"); if (can != null && can.toString().contains("\"offline_access\"") && !(" " + l.scope + " ").contains(" offline_access ")) l.scope = (l.scope + " offline_access").trim(); // without it some give no way to renew
        return l;
    }
    private static String text(JSONObject o, String k) { return o.isNull(k) ? "" : o.optString(k); }
    private static Answer token(String at, JSONObject client, Map<String, String> o) throws IOException {
        Map<String, String> m = new LinkedHashMap<>(o); String id = client.optString("id"), secret = client.optString("secret"); boolean basic = !secret.isEmpty() && client.optString("how").equals("client_secret_basic");
        m.put("client_id", id); if (!basic) m.put("client_secret", secret);
        return ask(at, "application/x-www-form-urlencoded", form(m), basic ? enc(id) + ":" + enc(secret) : "");
    }
    private static JSONObject kept(JSONObject j, JSONObject was) throws JSONException {
        return new JSONObject(was.toString()).put("token", j.getString("access_token")).put("refresh", text(j, "refresh_token").isEmpty() ? was.optString("refresh") : text(j, "refresh_token")).put("until", j.optLong("expires_in") > 0 ? System.currentTimeMillis() + j.optLong("expires_in") * 1000 : 0);
    }

    /** client: { id, secret } for a service that does not let apps register themselves, or null. extra: more words for the address; resource "" leaves that one out. */
    static JSONObject signIn(String url, JSONObject client, String scope, Map<String, String> extra, Browser browser) throws Exception {
        Look l = look(url); String verifier = code(48), state = code(16), want = scope.isEmpty() ? l.scope : scope, resource = extra.containsKey("resource") ? extra.get("resource") : l.resource;
        try (ServerSocket s = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"))) {
            String back = "http://127.0.0.1:" + s.getLocalPort() + "/callback"; JSONObject c = client == null ? null : new JSONObject(client.toString()).put("how", "client_secret_post");
            if (c == null) {
                if (l.as.optString("registration_endpoint").isEmpty()) throw new IOException("This service takes only apps that were registered with it by hand.");
                JSONArray ways = l.as.optJSONArray("token_endpoint_auth_methods_supported"); String how = ways == null || ways.length() == 0 || ways.toString().contains("\"none\"") ? "none" : ways.getString(0);
                JSONObject me = new JSONObject().put("client_name", "Krys").put("application_type", "native").put("redirect_uris", new JSONArray().put(back)).put("grant_types", new JSONArray().put("authorization_code").put("refresh_token")).put("response_types", new JSONArray().put("code")).put("token_endpoint_auth_method", how); if (!want.isEmpty()) me.put("scope", want);
                Answer r = ask(l.as.getString("registration_endpoint"), "application/json", me.toString(), ""); if (r.body == null || r.body.optString("client_id").isEmpty()) throw new IOException("This service does not take Krys.");
                c = new JSONObject().put("id", r.body.getString("client_id")).put("secret", text(r.body, "client_secret")).put("how", text(r.body, "token_endpoint_auth_method").isEmpty() ? "client_secret_post" : text(r.body, "token_endpoint_auth_method"));
            }
            Map<String, String> q = new LinkedHashMap<>(); q.put("response_type", "code"); q.put("client_id", c.getString("id")); q.put("redirect_uri", back); q.put("code_challenge", Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)))); q.put("code_challenge_method", "S256"); q.put("state", state); q.put("scope", want); q.putAll(extra); q.put("resource", resource);
            String a = l.as.getString("authorization_endpoint"); browser.open(a + (a.contains("?") ? "&" : "?") + form(q));
            Map<String, String> got = answer(s, browser);
            if (got.containsKey("error") || !state.equals(got.get("state"))) throw new IOException("access_denied".equals(got.get("error")) ? "You did not allow it, so nothing was connected." : "The sign-in was not finished" + (got.containsKey("error_description") ? ": " + got.get("error_description") : "."));
            Map<String, String> t = new LinkedHashMap<>(); t.put("grant_type", "authorization_code"); t.put("code", got.get("code")); t.put("redirect_uri", back); t.put("code_verifier", verifier); t.put("resource", resource);
            Answer r = token(l.as.getString("token_endpoint"), c, t); if (r.body == null || r.body.optString("access_token").isEmpty()) throw new IOException("The service did not finish the sign-in" + (r.body != null && r.body.has("error_description") ? ": " + r.body.optString("error_description") : "."));
            return kept(r.body, new JSONObject().put("at", l.as.getString("token_endpoint")).put("client", c).put("resource", resource));
        }
    }
    /** The browser comes back to a door only this phone can reach. */
    private static Map<String, String> answer(ServerSocket s, Browser browser) throws IOException {
        s.setSoTimeout(500);
        for (long until = System.currentTimeMillis() + 600000; System.currentTimeMillis() < until; ) {
            if (browser.stopped()) throw new IOException("Signing in was cancelled.");
            try (Socket c = s.accept()) {
                c.setSoTimeout(5000); String line = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8)).readLine(); Map<String, String> m = new HashMap<>();
                String path = line == null || line.split(" ").length < 2 ? "/" : line.split(" ")[1]; int at = path.indexOf('?');
                if (at > 0) for (String p : path.substring(at + 1).split("&")) { int e = p.indexOf('='); if (e > 0) m.put(URLDecoder.decode(p.substring(0, e), "UTF-8"), URLDecoder.decode(p.substring(e + 1), "UTF-8")); }
                boolean ours = path.startsWith("/callback") && (m.containsKey("code") || m.containsKey("error"));
                c.getOutputStream().write(((ours ? "HTTP/1.1 200 OK" : "HTTP/1.1 404 Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n\r\n" + (ours ? "<meta name=viewport content='width=device-width'><body style='background:#000;color:#eef4ff;font:20px sans-serif;text-align:center;padding-top:35vh'>You can go back to Krys." : "")).getBytes(StandardCharsets.UTF_8));
                if (ours) return m;
            } catch (SocketTimeoutException e) { /* nobody yet, or a browser keeping a line open */ }
        }
        throw new IOException("Nobody finished signing in.");
    }
    /** A new token for a sign-in that ran out. */
    static JSONObject renew(JSONObject a) throws IOException, JSONException {
        if (a.optString("refresh").isEmpty()) throw new Ended(); Map<String, String> t = new LinkedHashMap<>(); t.put("grant_type", "refresh_token"); t.put("refresh_token", a.getString("refresh")); t.put("resource", a.optString("resource"));
        Answer r = token(a.getString("at"), a.getJSONObject("client"), t); if (r.body != null && !r.body.optString("access_token").isEmpty()) return kept(r.body, a);
        if (r.status == 400 || r.status == 401) throw new Ended(); throw new IOException("The service did not answer.");
    }
    private SignIn() { }
}

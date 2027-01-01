package dev.ofir.companion;

import java.io.*;
import java.net.*;
import java.util.*;
import org.json.*;

/** The user's MCP servers and other agents, reached over the web. The same behaviour as mcp.js and a2a.js. All calls block. */
public final class Links {
    private static final String NOW = "2026-07-28", OLD = "2025-11-25", P = "io.modelcontextprotocol/";

    static final class Said extends IOException { final int code, status; Said(int code, int status, String m) { super(m); this.code = code; this.status = status; } }
    private static final class Reply { int status; String type = "", session; JSONObject body; }

    static void checkUrl(String u) throws IOException {
        URL x = new URL(u);
        if (!x.getProtocol().equals("https") && !(x.getProtocol().equals("http") && x.getHost().matches("localhost|127\\..*|10\\..*|192\\.168\\..*|172\\.(1[6-9]|2\\d|3[01])\\..*"))) throw new IOException("Use https for addresses outside your own network.");
    }
    private static String header(String v) throws IOException { return v.matches("[\\x21-\\x7e]([\\x20-\\x7e]*[\\x21-\\x7e])?") && !v.matches("=\\?base64\\?.*\\?=") ? v : "=?base64?" + WebSocket.Base64.encode(v.getBytes("UTF-8")) + "?="; }

    /** What to tell a service that asks something before it goes on: { action, content }. */
    interface Asked { JSONObject answer(JSONObject question) throws JSONException; }
    private interface Heard { void message(JSONObject m) throws IOException, JSONException; }

    /** One JSON exchange; an event stream is read until the answer to this id comes. */
    private static Reply http(String url, JSONObject body, Map<String, String> headers, int ms, Heard heard) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(ms);
            c.setRequestProperty("Accept", "application/json, text/event-stream");
            for (Map.Entry<String, String> h : headers.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                OutputStream o = c.getOutputStream();
                o.write(body.toString().getBytes("UTF-8"));
                o.close();
            }
            Reply r = new Reply();
            r.status = c.getResponseCode();
            r.type = String.valueOf(c.getContentType());
            r.session = c.getHeaderField("Mcp-Session-Id");
            InputStream raw = r.status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (raw == null) return r;
            BufferedReader in = new BufferedReader(new InputStreamReader(raw, "UTF-8"));
            StringBuilder b = new StringBuilder();
            boolean events = r.type.contains("event-stream");
            for (String l; (l = in.readLine()) != null; ) {
                if (!events) { b.append(l).append('\n'); if (b.length() > 8 << 20) throw new IOException("too long"); continue; }
                if (l.startsWith("data:")) b.append(l.substring(5).trim());
                else if (l.isEmpty() && b.length() > 0) {
                    JSONObject m = parse(b.toString());
                    b.setLength(0);
                    if (m != null && (m.has("result") || m.has("error")) && body != null && m.optString("id").equals(body.optString("id"))) { r.body = m; return r; }
                    if (m != null && m.has("method") && m.has("id") && heard != null) try { heard.message(m); } catch (JSONException e) { throw new IOException(e); }
                }
            }
            r.body = parse(b.toString());
            return r;
        } catch (SocketTimeoutException e) { throw new IOException("It did not answer in time."); }
        catch (IOException e) { throw new IOException("It can't be reached."); }
        finally { c.disconnect(); }
    }
    static JSONObject post(String url, JSONObject body) throws IOException { JSONObject b = http(url, body, new HashMap<String, String>(), 20000, null).body; return b == null ? new JSONObject() : b; }
    private static JSONObject parse(String s) { try { return new JSONObject(s); } catch (JSONException e) { return null; } }

    // ---- MCP ----

    public static final class Tool { public String name, title, about; public boolean reads, destroys; public JSONObject schema; public Server server; String raw; Map<String, String[]> heads = new LinkedHashMap<>(); }

    public static final class Server {
        public final String name, url;
        public volatile String ask, error = "";
        private final String key;
        public volatile List<Tool> tools = new ArrayList<>();
        public volatile boolean ready, signin;
        /** The list's name for it, or "" when the user added it by its address. */
        public String service = "";
        /** What a sign-in in the browser gave, or null. */
        JSONObject auth;
        Runnable saved = () -> { };
        private boolean old;
        private String version, session;
        private int n;

        public Server(String name, String url, String key, String ask) throws IOException { checkUrl(url); this.name = name; this.url = url; this.key = key == null ? "" : key; this.ask = ask == null || ask.isEmpty() ? "changes" : ask; }

        private JSONObject meta() throws JSONException { return new JSONObject().put(P + "protocolVersion", NOW).put(P + "clientInfo", new JSONObject().put("name", "Krys").put("version", "3.2")).put(P + "clientCapabilities", new JSONObject().put("elicitation", new JSONObject().put("form", new JSONObject()))); }

        private synchronized void renew(String used) throws IOException, JSONException { if (!auth.optString("token").equals(used)) return; auth = SignIn.renew(auth); saved.run(); }
        private JSONObject send(String method, JSONObject params, int ms, Map<String, String> extra, boolean note) throws IOException, JSONException { return send(method, params, ms, extra, note, null); }
        private JSONObject send(String method, JSONObject params, int ms, Map<String, String> extra, boolean note, final Asked asked) throws IOException, JSONException {
            if (auth != null && auth.optLong("until") > 0 && auth.optLong("until") < System.currentTimeMillis() + 60000) renew(auth.optString("token"));
            Map<String, String> h = new LinkedHashMap<>();
            if (!key.isEmpty()) h.put("Authorization", key.contains(" ") ? key : "Bearer " + key);
            if (auth != null) h.put("Authorization", "Bearer " + auth.optString("token"));
            h.put("MCP-Protocol-Version", old ? version : NOW);
            if (old && session != null) h.put("Mcp-Session-Id", session);
            if (!old) { params.put("_meta", meta()); h.put("Mcp-Method", method); if (params.has("name")) h.put("Mcp-Name", header(params.getString("name"))); }
            if (extra != null) h.putAll(extra);
            JSONObject b = new JSONObject().put("jsonrpc", "2.0").put("method", method);
            if (!note) b.put("id", ++n).put("params", params);
            final Map<String, String> with = h;
            Heard heard = m -> { if (m.optString("method").equals("elicitation/create")) http(url, new JSONObject().put("jsonrpc", "2.0").put("id", m.get("id")).put("result", asked == null ? new JSONObject().put("action", "cancel") : asked.answer(m.optJSONObject("params"))), with, 20000, null); };
            Reply r = http(url, b, h, ms, heard);
            if (r.status == 401 && auth != null) { renew(h.get("Authorization").substring(7)); h.put("Authorization", "Bearer " + auth.optString("token")); r = http(url, b, h, ms, heard); }
            if (note) return null;
            if (method.equals("initialize")) session = r.session;
            if (r.body != null && r.body.optJSONObject("error") != null) throw new Said(r.body.getJSONObject("error").optInt("code"), r.status, r.body.getJSONObject("error").optString("message", "error"));
            if (r.status == 401 || r.status == 403) throw new Said(0, r.status, "It wants you to sign in.");
            if (r.status / 100 != 2 || r.body == null) throw new Said(0, r.status, "It returned error " + r.status + ".");
            return r.body.getJSONObject("result");
        }

        public synchronized void connect() throws IOException, JSONException {
            if (ready) return;
            try {
                old = false;
                session = null;
                try {
                    JSONArray v = send("server/discover", new JSONObject(), 15000, null, false).optJSONArray("supportedVersions");
                    if (v != null && !v.toString().contains(NOW)) old = true;
                } catch (Said e) { if (e.status == 401 || e.status == 403 || e.code <= -32020 && e.code >= -32099 && e.code != -32022) throw e; old = true; }
                if (old) {
                    version = OLD;
                    version = send("initialize", new JSONObject().put("protocolVersion", OLD).put("capabilities", new JSONObject().put("elicitation", new JSONObject().put("form", new JSONObject()))).put("clientInfo", new JSONObject().put("name", "Krys").put("version", "3.2")), 20000, null, false).optString("protocolVersion", OLD);
                    send("notifications/initialized", null, 10000, null, true);
                }
                List<Tool> l = new ArrayList<>();
                String cursor = "";
                do {
                    JSONObject q = new JSONObject();
                    if (!cursor.isEmpty()) q.put("cursor", cursor);
                    JSONObject r = send("tools/list", q, 20000, null, false);
                    JSONArray a = r.getJSONArray("tools");
                    for (int i = 0; i < a.length(); i++) {
                        JSONObject t = a.getJSONObject(i), notes = t.optJSONObject("annotations"), s = t.optJSONObject("inputSchema");
                        Tool x = new Tool();
                        x.server = this;
                        x.raw = t.getString("name");
                        x.name = (name + "__" + x.raw).replaceAll("[^A-Za-z0-9_-]", "_");
                        if (x.name.length() > 60) x.name = x.name.substring(0, 60);
                        x.title = t.optString("title", notes == null ? "" : notes.optString("title"));
                        if (x.title.isEmpty()) x.title = x.raw.replaceAll("[_-]", " ");
                        x.about = "[" + name + "] " + t.optString("description", x.title);
                        x.reads = notes != null && notes.optBoolean("readOnlyHint"); x.destroys = notes != null && notes.optBoolean("destructiveHint") && notes.has("destructiveHint");
                        x.schema = s != null && s.has("type") ? s : new JSONObject().put("type", "object").put("properties", new JSONObject());
                        if (old || heads(x.schema, new String[0], x.heads)) l.add(x);
                    }
                    cursor = r.optString("nextCursor");
                } while (!cursor.isEmpty() && l.size() < 500);
                tools = l;
                error = "";
                ready = true; signin = false;
            } catch (IOException | JSONException e) { trouble(e); throw e; }
        }

        private void trouble(Exception e) { error = String.valueOf(e.getMessage()); int s = e instanceof Said ? ((Said) e).status : 0; signin = e instanceof SignIn.Ended || s == 401 || s == 403 && auth == null; }
        /** Arguments a server wants copied into headers. False when the definition breaks the rules. */
        private static boolean heads(JSONObject s, String[] path, Map<String, String[]> out) {
            JSONObject ps = s.optJSONObject("properties");
            if (ps != null) for (Iterator<String> i = ps.keys(); i.hasNext(); ) {
                String k = i.next();
                JSONObject v = ps.optJSONObject(k);
                if (v == null) continue;
                String[] at = Arrays.copyOf(path, path.length + 1);
                at[path.length] = k;
                if (v.has("x-mcp-header")) {
                    String h = v.optString("x-mcp-header").toLowerCase(Locale.ROOT);
                    if (!h.matches("[!#$%&'*+.^_`|~0-9a-z-]+") || !Arrays.asList("string", "integer", "boolean").contains(v.optString("type")) || out.containsKey(h)) return false;
                    out.put(h, at);
                }
                if (!heads(v, at, out)) return false;
            }
            return true;
        }

        public synchronized JSONObject call(Tool t, JSONObject args, Asked asked) throws IOException, JSONException {
            connect();
            Map<String, String> extra = new LinkedHashMap<>();
            if (!old) for (Map.Entry<String, String[]> e : t.heads.entrySet()) {
                Object v = args;
                for (String k : e.getValue()) v = v instanceof JSONObject ? ((JSONObject) v).opt(k) : null;
                if (v != null && v != JSONObject.NULL) extra.put("Mcp-Param-" + e.getKey(), header(String.valueOf(v)));
            }
            try {
                JSONObject r = send("tools/call", new JSONObject().put("name", t.raw).put("arguments", args), 120000, extra, false, asked);
                for (int i = 0; asked != null && r.optString("resultType").equals("input_required") && i < 5; i++) {
                    JSONObject q = r.optJSONObject("inputRequests"), said = new JSONObject();
                    if (q != null) for (Iterator<String> k = q.keys(); k.hasNext(); ) { String n = k.next(); JSONObject one = q.getJSONObject(n); said.put(n, one.optString("method").equals("elicitation/create") ? asked.answer(one.optJSONObject("params")) : new JSONObject().put("action", "cancel")); }
                    JSONObject p = new JSONObject().put("name", t.raw).put("arguments", args).put("inputResponses", said); if (r.has("requestState")) p.put("requestState", r.get("requestState"));
                    r = send("tools/call", p, 120000, extra, false, asked);
                }
                return r;
            } catch (SignIn.Ended e) { ready = false; trouble(e); throw e; }
            catch (Said e) { if (e.status == 404) ready = false; if (e.status == 401) { ready = false; trouble(e); } throw e; }
        }
    }

    // ---- A2A ----

    private static String text(JSONObject m) {
        StringBuilder b = new StringBuilder();
        JSONArray p = m == null ? null : m.optJSONArray("parts");
        for (int i = 0; p != null && i < p.length(); i++) { JSONObject x = p.optJSONObject(i); if (x == null) continue; String s = x.has("text") ? x.optString("text") : x.has("data") ? String.valueOf(x.opt("data")) : x.has("url") ? "(file: " + x.optString("url") + ")" : ""; if (!s.isEmpty()) b.append(b.length() > 0 ? "\n" : "").append(s); }
        return b.toString();
    }

    public static final class Agent {
        public String name = "", about = "";
        public final String url;
        public volatile String ask = "ask";
        private final String token;
        private String at, version = "1.0", context = "";
        public Agent(String url, String token) throws IOException { checkUrl(url); this.url = url; this.token = token == null ? "" : token; }

        private JSONObject get(String u, JSONObject body) throws IOException {
            Map<String, String> h = new LinkedHashMap<>();
            if (!token.isEmpty()) h.put("Authorization", "Bearer " + token);
            h.put("A2A-Version", version);
            Reply r = http(u, body, h, 120000, null);
            if (r.status == 401 || r.status == 403) throw new IOException("That agent refused the token.");
            if (r.body == null) throw new IOException("That agent returned error " + r.status + ".");
            if (r.status / 100 != 2 && body == null) throw new IOException("There is no agent at that address.");
            return r.body;
        }
        public void meet() throws IOException {
            if (at != null) return;
            URL u = new URL(url);
            JSONObject c = get(u.getPath().endsWith(".json") ? url : new URL(u, "/.well-known/agent-card.json").toString(), null);
            if (c.optString("name").isEmpty()) throw new IOException("There is no agent at that address.");
            String to = null, older = c.has("url") ? c.optString("url") : null;
            JSONArray l = c.optJSONArray("supportedInterfaces");
            for (int i = 0; l != null && i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (!"JSONRPC".equals(x.optString("protocolBinding"))) continue; if (x.optString("protocolVersion").startsWith("1")) { if (to == null) to = x.optString("url"); } else older = x.optString("url"); }
            if (to == null) { to = older; version = "0.3"; }
            if (to == null) throw new IOException("That agent doesn't offer JSON-RPC, the kind Krys speaks.");
            if (!new URL(to).getAuthority().equals(u.getAuthority())) throw new IOException("That agent sends messages to a different server, so Krys refused."); // the token must not travel elsewhere
            name = c.optString("name");
            about = c.optString("description");
            at = to;
        }
        private JSONObject rpc(String method, JSONObject params) throws IOException, JSONException {
            JSONObject r = get(at, new JSONObject().put("jsonrpc", "2.0").put("id", UUID.randomUUID().toString()).put("method", method).put("params", params));
            if (r.optJSONObject("error") != null) throw new IOException("The agent said: " + r.getJSONObject("error").optString("message"));
            return r.getJSONObject("result");
        }
        private static String state(JSONObject t) { return t.optJSONObject("status").optString("state").toUpperCase(Locale.ROOT).replace("TASK_STATE_", "").replace('-', '_'); }
        public synchronized String ask(String words) throws IOException, JSONException, InterruptedException {
            meet();
            boolean one = version.equals("1.0");
            JSONObject part = new JSONObject().put("text", words), m = new JSONObject().put("messageId", UUID.randomUUID().toString()).put("role", one ? "ROLE_USER" : "user");
            if (!one) { part.put("kind", "text"); m.put("kind", "message"); } else m.put("metadata", new JSONObject().put("agent", "Krys"));
            if (!context.isEmpty()) m.put("contextId", context);
            JSONObject r = rpc(one ? "SendMessage" : "message/send", new JSONObject().put("message", m.put("parts", new JSONArray().put(part)))), t = one ? r.optJSONObject("task") : "task".equals(r.optString("kind")) ? r : null;
            if (t == null) { JSONObject x = one ? r.optJSONObject("message") : r; if (x != null) context = x.optString("contextId", context); return text(x); }
            context = t.optString("contextId");
            for (int i = 0; i < 60 && (state(t).equals("WORKING") || state(t).equals("SUBMITTED")); i++) { Thread.sleep(Math.min(5000, 500 + i * 300)); t = rpc(one ? "GetTask" : "tasks/get", new JSONObject().put("id", t.getString("id"))); }
            StringBuilder b = new StringBuilder();
            JSONArray a = t.optJSONArray("artifacts");
            for (int i = 0; a != null && i < a.length(); i++) { String s = text(a.optJSONObject(i)); if (!s.isEmpty()) b.append(b.length() > 0 ? "\n" : "").append(s); }
            String out = b.length() > 0 ? b.toString() : text(t.getJSONObject("status").optJSONObject("message"));
            return state(t).equals("COMPLETED") ? out.isEmpty() ? "(it finished without saying anything)" : out : "It is NOT finished (" + state(t).toLowerCase(Locale.ROOT).replace('_', ' ') + "). " + out;
        }
    }

    // ---- what the user connected ----

    public final List<Server> servers = Collections.synchronizedList(new ArrayList<Server>());
    public final List<Agent> agents = Collections.synchronizedList(new ArrayList<Agent>());

    /** A sign-in was renewed, and has to be kept. */
    Runnable saved = () -> { };
    public Server add(Server s) { s.saved = () -> saved.run(); servers.add(s); return s; }

    public static Links from(String json) {
        Links l = new Links();
        JSONObject o = json == null ? null : parse(json);
        if (o == null) return l;
        JSONArray s = o.optJSONArray("servers"), a = o.optJSONArray("agents");
        for (int i = 0; s != null && i < s.length(); i++) try { JSONObject x = s.getJSONObject(i); Server v = l.add(new Server(x.getString("name"), x.getString("url"), x.optString("key"), x.optString("ask"))); v.service = x.optString("service"); v.auth = x.optJSONObject("auth"); } catch (Exception e) { /* skipped */ }
        for (int i = 0; a != null && i < a.length(); i++) try { JSONObject x = a.getJSONObject(i); Agent g = new Agent(x.getString("url"), x.optString("token")); g.name = x.getString("name"); g.about = x.optString("about"); g.ask = x.optString("ask", "ask"); l.agents.add(g); } catch (Exception e) { /* skipped */ }
        return l;
    }
    public String json() throws JSONException {
        JSONArray s = new JSONArray(), a = new JSONArray();
        for (Server x : new ArrayList<>(servers)) s.put(new JSONObject().put("name", x.name).put("url", x.url).put("key", x.key).put("ask", x.ask).put("service", x.service).putOpt("auth", x.auth));
        for (Agent x : new ArrayList<>(agents)) a.put(new JSONObject().put("name", x.name).put("about", x.about).put("url", x.url).put("token", x.token).put("ask", x.ask));
        return new JSONObject().put("servers", s).put("agents", a).toString();
    }
    public void warm() { for (Server s : new ArrayList<>(servers)) try { s.connect(); } catch (Exception e) { /* its error is kept */ } }
    public List<Tool> tools() { List<Tool> l = new ArrayList<>(); for (Server s : new ArrayList<>(servers)) l.addAll(s.tools); return l; }
}

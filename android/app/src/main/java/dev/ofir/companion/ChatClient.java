package dev.ofir.companion;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import org.json.*;

/** Streaming client for one conversation with one provider. Blocking: call ask() off the main thread. */
public final class ChatClient {
    public interface Listener { void onText(String delta); void onSearch(); }

    /** Things the model may do. run() blocks, and its answer goes back to the model. */
    public interface Tools { JSONArray specs() throws JSONException; Result run(String name, JSONObject args); }
    public static final class Result {
        public final String text, jpeg; // jpeg: base64 picture or null
        public Result(String text, String jpeg) { this.text = text; this.jpeg = jpeg; }
    }
    private static final int MAX_STEPS = 24;
    private Tools tools;
    private boolean acted;

    public static final class ApiException extends IOException {
        public final int status;
        ApiException(int status, String m) { super(m); this.status = status; }
    }

    private static final int MAX_HISTORY = 24;
    public final Provider provider;
    public final String base;
    private final List<JSONObject> history;
    private volatile HttpURLConnection connection;
    private volatile boolean cancelled;

    public ChatClient(Provider provider, String base) { this(provider, base, new ArrayList<JSONObject>()); }
    private ChatClient(Provider provider, String base, List<JSONObject> history) {
        this.provider = provider; this.base = base; this.history = history;
    }

    /** Continues a conversation held elsewhere. */
    public void seed(List<JSONObject> messages) { synchronized (history) { history.clear(); history.addAll(messages); } }
    /** Whether the last answer counts as part of the conversation; a refused turn doesn't. */
    public boolean kept(String question) {
        synchronized (history) { int n = history.size(); return n > 1 && question.equals(history.get(n - 2).opt("content")); }
    }

    /** One question's client: shares this conversation's history but is cancelled on its own. */
    public ChatClient fork() { return new ChatClient(provider, base, history); }

    public void clear() { synchronized (history) { history.clear(); } }
    public int historySize() { synchronized (history) { return history.size(); } }

    public void cancel() {
        cancelled = true;
        final HttpURLConnection c = connection;
        if (c != null) new Thread(new Runnable() { public void run() { c.disconnect(); } }).start();
    }

    /** What goes along with this question only; the conversation keeps the question alone. */
    String extra = ""; List<String> images = new ArrayList<>();
    private Object shown(String q) throws JSONException {
        if (images.isEmpty()) return q;
        JSONArray a = new JSONArray(); int f = provider.format; JSONObject t = new JSONObject().put("type", f == Provider.RESPONSES ? "input_text" : "text").put("text", q);
        if (f != Provider.MESSAGES) a.put(t);
        for (String j : images) a.put(f == Provider.RESPONSES ? new JSONObject().put("type", "input_image").put("detail", "high").put("image_url", "data:image/jpeg;base64," + j)
                : f == Provider.MESSAGES ? new JSONObject().put("type", "image").put("source", new JSONObject().put("type", "base64").put("media_type", "image/jpeg").put("data", j))
                : new JSONObject().put("type", "image_url").put("image_url", new JSONObject().put("url", "data:image/jpeg;base64," + j)));
        if (f == Provider.MESSAGES) a.put(t);
        return a;
    }

    /** Returns the whole answer. The turn is only remembered once it has completed. */
    public String ask(String key, String model, String system, boolean search, String question, Listener l)
            throws IOException, JSONException { return ask(key, model, system, search, question, null, l); }

    /** Gets the numbers of every answer, also of one that failed. */
    interface Meter { void add(String what, String provider, String model, long[] n, long ms, long first, boolean failed, int pictures, JSONObject parts); }
    static volatile Meter meter;
    /** What this answer is for, and how much of the instructions is about the user, in characters. */
    String what = "other"; int known;
    private final long[] used = new long[8];
    /** One request's own count, in whichever words this provider uses. */
    private void count(JSONObject u) {
        long took = sentAt == 0 ? 0 : (System.nanoTime() - sentAt) / 1000000;
        used[0]++; if (u == null) { step(new JSONObject(), "ai", took); return; }
        JSONObject c = u.optJSONObject("input_tokens_details"), o = u.optJSONObject("output_tokens_details"); if (c == null) c = u.optJSONObject("prompt_tokens_details"); if (o == null) o = u.optJSONObject("completion_tokens_details");
        long read = u.optLong("cache_read_input_tokens"), in = u.optLong("input_tokens", u.optLong("prompt_tokens")) + read + u.optLong("cache_creation_input_tokens");
        used[1] += in; used[2] += read + (c == null ? 0 : c.optLong("cached_tokens")); used[3] += u.optLong("output_tokens", u.optLong("completion_tokens")); used[4] += o == null ? 0 : o.optLong("reasoning_tokens"); if (used[5] == 0) used[5] = in; used[6] = Math.max(used[6], in);
        try { step(new JSONObject().put("in", in).put("cached", read + (c == null ? 0 : c.optLong("cached_tokens"))).put("out", u.optLong("output_tokens", u.optLong("completion_tokens"))).put("think", o == null ? 0 : o.optLong("reasoning_tokens")), "ai", took); } catch (JSONException e) { /* never */ }
    }
    /** Where the time of this answer went, one line for each request to the AI and each tool: the numbers only, never what was said. */
    private JSONArray steps = new JSONArray(); private long sentAt; private int webs;
    private void step(JSONObject s, String key, long ms) { try { if (key.equals("ai") && webs > 0) { s.put("web", webs); webs = 0; } if (steps.length() < 80) steps.put(s.put(key, ms)); } catch (JSONException e) { /* never */ } }

    public String ask(String key, String model, String system, boolean search, String question, Tools t, final Listener l)
            throws IOException, JSONException {
        final long began = System.nanoTime(); final long[] first = {0}; Arrays.fill(used, 0); steps = new JSONArray(); sentAt = 0; webs = 0; boolean ok = false; int sent = 0; synchronized (history) { for (JSONObject m : history) sent += m.toString().length(); }
        try { String r = ask_(key, model, system, search, question, t, new Listener() { public void onText(String d) { if (first[0] == 0) first[0] = (System.nanoTime() - began) / 1000000; l.onText(d); } public void onSearch() { webs++; l.onSearch(); } }); ok = true; return r; }
        finally { Meter m = meter; if (m != null && (used[0] > 0 || !ok && !cancelled)) try { m.add(what, provider.id, model, used.clone(), (System.nanoTime() - began) / 1000000, first[0], !ok, images.size(), new JSONObject().put("instructions", Math.max(0, system.length() - known)).put("memory", known).put("abilities", t == null ? 0 : t.specs().toString().length()).put("conversation", sent).put("question", question.length() + extra.length() + images.size() * 4000).put("steps", steps)); } catch (RuntimeException e) { /* counting must never break an answer */ } }
    }
    private String ask_(String key, String model, String system, boolean search, String question, Tools t, Listener l)
            throws IOException, JSONException {
        tools = t;
        try { return turn(key, model, system, search, question, l); }
        catch (ApiException e) {
            // some models, mostly small local ones, can't use tools: answer without them
            if (tools == null || acted || e.status == 401 || !e.getMessage().toLowerCase(Locale.ROOT).matches("(?s).*(tool|function).*")) throw e;
            tools = null;
            return turn(key, model, system, search, question, l);
        }
    }

    private String turn(String key, String model, String system, boolean search, String question, Listener l)
            throws IOException, JSONException {
        JSONArray messages = new JSONArray();
        synchronized (history) { for (JSONObject m : history) messages.put(m); }
        JSONObject user = new JSONObject().put("role", "user").put("content", question);
        messages.put(extra.isEmpty() && images.isEmpty() ? user : new JSONObject().put("role", "user").put("content", shown(question + extra)));

        StringBuilder answer = new StringBuilder();
        String stop = provider.format == Provider.MESSAGES ? messages(key, model, system, search, messages, answer, l)
                : provider.format == Provider.RESPONSES ? responses(key, model, system, search, messages, answer, l)
                : chat(key, model, system, search, messages, answer, l);
        if (cancelled) throw new InterruptedIOException("cancelled");
        String text = answer.toString().trim();
        if ("refusal".equals(stop)) {
            // a refused turn isn't kept, or it would affect every later question
            return text.isEmpty() ? "Sorry, I can't help with that one." : text;
        }
        if (text.isEmpty() && acted) text = "steps".equals(stop) ? "I stopped, because this was taking too many steps." : "I went through the steps, but I have nothing to confirm the result with.";
        if (text.isEmpty()) throw new IOException("The answer came back empty. Try asking again.");
        synchronized (history) {
            if (cancelled) throw new InterruptedIOException("cancelled");
            history.add(user);
            history.add(new JSONObject().put("role", "assistant").put("content", text));
            while (history.size() > MAX_HISTORY) { history.remove(0); history.remove(0); }
        }
        return text;
    }

    // ---- Anthropic Messages ----

    private String messages(String key, String model, String system, boolean search, JSONArray messages,
                            StringBuilder answer, Listener l) throws IOException, JSONException {
        String stop = "";
        JSONArray content = new JSONArray(); // kept across pause_turn continuations
        for (int round = 0; round < MAX_STEPS; round++) {
            JSONArray sent = new JSONArray();
            for (int i = 0; i < messages.length(); i++) sent.put(messages.get(i));
            if (content.length() > 0) sent.put(new JSONObject().put("role", "assistant").put("content", content));
            JSONObject body = new JSONObject().put("model", model).put("max_tokens", 4096).put("stream", true)
                    .put("system", system).put("messages", sent);
            JSONArray ts = new JSONArray();
            if (search) ts.put(new JSONObject().put("type", "web_search_20250305").put("name", "web_search").put("max_uses", 3));
            JSONArray specs = specs();
            for (int i = 0; i < specs.length(); i++) {
                JSONObject s = specs.getJSONObject(i);
                ts.put(new JSONObject().put("name", s.get("name")).put("description", s.get("description")).put("input_schema", s.get("parameters")));
            }
            if (ts.length() > 0) body.put("tools", ts);
            stop = messagesRound(key, body, content, answer, l);
            if ("tool_use".equals(stop)) {
                JSONArray results = new JSONArray();
                for (int i = 0; i < content.length(); i++) {
                    JSONObject b = content.getJSONObject(i);
                    if (!b.optString("type").equals("tool_use")) continue;
                    Result r = run(b.getString("name"), b.optJSONObject("input"));
                    JSONArray parts = new JSONArray().put(new JSONObject().put("type", "text").put("text", r.text));
                    if (r.jpeg != null) parts.put(new JSONObject().put("type", "image").put("source",
                            new JSONObject().put("type", "base64").put("media_type", "image/jpeg").put("data", r.jpeg)));
                    results.put(new JSONObject().put("type", "tool_result").put("tool_use_id", b.getString("id")).put("content", parts));
                }
                messages.put(new JSONObject().put("role", "assistant").put("content", content)).put(new JSONObject().put("role", "user").put("content", results));
                content = new JSONArray();
                gap(answer, l);
            } else if (!"pause_turn".equals(stop)) return stop;
        }
        return "steps";
    }

    private String messagesRound(String key, JSONObject body, JSONArray content, StringBuilder answer, Listener l)
            throws IOException, JSONException {
        HttpURLConnection c = open(key, "/messages", json(body), JSON);
        try {
            Map<Integer, JSONObject> blocks = new TreeMap<>();
            Map<Integer, StringBuilder> buffers = new HashMap<>(); JSONObject use = null;
            String stop = null;
            boolean done = false;
            BufferedReader in = reader(c);
            String data;
            while (!done && (data = next(in)) != null) {
                JSONObject e = new JSONObject(data);
                String type = e.optString("type");
                int i = e.optInt("index");
                if (type.equals("message_start")) { JSONObject m = e.optJSONObject("message"); if (m != null) use = m.optJSONObject("usage"); }
                else if (type.equals("content_block_start")) {
                    JSONObject b = e.getJSONObject("content_block");
                    blocks.put(i, b);
                    buffers.put(i, new StringBuilder());
                    if (b.optString("type").equals("server_tool_use")) l.onSearch();
                    // text split around a search needs a gap between the parts
                    if (b.optString("type").equals("text") && answer.length() > 0 && i > 0
                            && !isText(blocks.get(i - 1))) { answer.append(' '); l.onText(" "); }
                } else if (type.equals("content_block_delta")) {
                    JSONObject d = e.getJSONObject("delta"), b = blocks.get(i);
                    String dt = d.optString("type");
                    if (dt.equals("text_delta")) {
                        String s = d.getString("text");
                        buffers.get(i).append(s);
                        answer.append(s);
                        l.onText(s);
                    } else if (dt.equals("input_json_delta")) buffers.get(i).append(d.getString("partial_json"));
                    else if (dt.equals("thinking_delta")) buffers.get(i).append(d.getString("thinking"));
                    else if (dt.equals("signature_delta")) b.put("signature", d.getString("signature"));
                    else if (dt.equals("citations_delta")) {
                        JSONArray a = b.optJSONArray("citations");
                        if (a == null) b.put("citations", a = new JSONArray());
                        a.put(d.getJSONObject("citation"));
                    }
                } else if (type.equals("message_delta")) {
                    JSONObject d = e.getJSONObject("delta");
                    if (!d.isNull("stop_reason")) stop = d.getString("stop_reason");
                    if (use != null && e.optJSONObject("usage") != null) use.put("output_tokens", e.getJSONObject("usage").optLong("output_tokens"));
                } else if (type.equals("message_stop")) done = true;
                else if (type.equals("error")) throw new IOException(message(e));
            }
            if (!done) throw new IOException("The connection dropped mid-answer.");
            count(use);
            for (Map.Entry<Integer, JSONObject> en : blocks.entrySet()) {
                JSONObject b = en.getValue();
                String s = buffers.get(en.getKey()).toString(), t = b.optString("type");
                if (t.equals("text")) { if (s.isEmpty()) continue; b.put("text", s); }
                else if (t.equals("thinking")) b.put("thinking", s);
                else if (t.endsWith("tool_use") && !s.isEmpty()) b.put("input", new JSONObject(s));
                content.put(b);
            }
            return stop == null ? "" : stop;
        } finally { close(c); }
    }

    private JSONArray specs() throws JSONException { return tools == null ? new JSONArray() : tools.specs(); }

    private Result run(String name, JSONObject args) throws IOException {
        if (cancelled) throw new InterruptedIOException("cancelled");
        acted = true; used[7]++;
        long from = System.nanoTime();
        Result r = tools == null ? new Result("Not available.", null) : tools.run(name, args == null ? new JSONObject() : args);
        try { step(new JSONObject().put("tool", name.length() > 40 ? name.substring(0, 40) : name), "ms", (System.nanoTime() - from) / 1000000); } catch (JSONException e) { /* never */ }
        if (cancelled) throw new InterruptedIOException("cancelled");
        return r;
    }

    private static JSONObject args(String s) { try { return new JSONObject(s); } catch (JSONException e) { return new JSONObject(); } }

    /** Keeps words said before and after an action apart. */
    private static void gap(StringBuilder answer, Listener l) {
        if (answer.length() > 0 && !Character.isWhitespace(answer.charAt(answer.length() - 1))) add(" ", answer, l);
    }

    private static boolean isText(JSONObject b) { return b != null && b.optString("type").equals("text"); }

    // ---- OpenAI Responses ----

    private String responses(String key, String model, String system, boolean search, JSONArray messages,
                             StringBuilder answer, Listener l) throws IOException, JSONException {
        JSONArray input = new JSONArray(), ts = new JSONArray(), specs = specs();
        for (int i = 0; i < messages.length(); i++) input.put(messages.get(i));
        if (search) ts.put(new JSONObject().put("type", "web_search"));
        for (int i = 0; i < specs.length(); i++) {
            JSONObject s = specs.getJSONObject(i);
            ts.put(new JSONObject().put("type", "function").put("name", s.get("name")).put("description", s.get("description"))
                    .put("parameters", s.get("parameters")).put("strict", false));
        }
        boolean thinks = model.matches("(gpt-[5-9]|o\\d).*");
        for (int round = 0; round < MAX_STEPS; round++) {
            JSONObject body = new JSONObject().put("model", model).put("instructions", system).put("input", input).put("stream", true).put("store", false);
            if (ts.length() > 0) body.put("tools", ts);
            if (model.startsWith("gpt-6")) body.put("reasoning", new JSONObject().put("effort", "low")); // quicker spoken replies
            if (thinks) body.put("include", new JSONArray().put("reasoning.encrypted_content")); // lets it keep its train of thought between steps
            JSONArray items = responsesRound(key, body, answer, l);
            List<JSONObject> calls = new ArrayList<>();
            for (int i = 0; i < items.length(); i++) {
                JSONObject it = items.getJSONObject(i);
                if (it.optString("type").equals("function_call")) calls.add(it);
                if (!it.optString("type").equals("reasoning") || !it.isNull("encrypted_content")) input.put(it);
            }
            if (calls.isEmpty()) return "end";
            for (JSONObject call : calls) {
                Result r = run(call.getString("name"), args(call.optString("arguments")));
                Object out = r.text;
                if (r.jpeg != null) out = new JSONArray().put(new JSONObject().put("type", "input_text").put("text", r.text))
                        .put(new JSONObject().put("type", "input_image").put("detail", "high").put("image_url", "data:image/jpeg;base64," + r.jpeg));
                input.put(new JSONObject().put("type", "function_call_output").put("call_id", call.getString("call_id")).put("output", out));
            }
            trim(input);
            gap(answer, l);
        }
        return "steps";
    }

    /** Keeps only the three newest screenshots, so that long tasks stay quick and cheap. */
    private static void trim(JSONArray input) throws JSONException {
        int n = 0;
        for (int i = input.length() - 1; i >= 0; i--) { JSONObject x = input.optJSONObject(i); JSONArray o = x == null ? null : x.optJSONArray("output"); if (o != null && x.optString("type").equals("function_call_output") && ++n > 3) x.put("output", o.getJSONObject(0).getString("text")); }
    }

    /** One request. Returns the finished output items. */
    private JSONArray responsesRound(String key, JSONObject body, StringBuilder answer, Listener l) throws IOException, JSONException {
        HttpURLConnection c = open(key, "/responses", json(body), JSON);
        try {
            BufferedReader in = reader(c);
            JSONArray items = new JSONArray();
            String data;
            while ((data = next(in)) != null) {
                if (data.equals("[DONE]")) break;
                JSONObject e = new JSONObject(data);
                String type = e.optString("type");
                if (type.equals("response.output_text.delta") || type.equals("response.refusal.delta"))
                    add(e.getString("delta"), answer, l);
                else if (type.equals("response.web_search_call.in_progress")) l.onSearch();
                else if (type.equals("response.output_item.done")) items.put(e.getJSONObject("item"));
                else if (type.equals("response.completed") || type.equals("response.incomplete")) { JSONObject r = e.optJSONObject("response"); count(r == null ? null : r.optJSONObject("usage")); return type.equals("response.completed") ? items : new JSONArray(); }
                else if (type.equals("response.failed")) throw new IOException(message(e.getJSONObject("response")));
                else if (type.equals("error")) throw new IOException(message(e));
            }
            throw new IOException("The connection dropped mid-answer.");
        } finally { close(c); }
    }

    // ---- OpenAI-style chat completions: Gemini, OpenRouter, local servers ----

    private String chat(String key, String model, String system, boolean search, JSONArray messages,
                        StringBuilder answer, Listener l) throws IOException, JSONException {
        JSONArray sent = new JSONArray().put(new JSONObject().put("role", "system").put("content", system));
        for (int i = 0; i < messages.length(); i++) sent.put(messages.get(i));
        JSONArray ts = new JSONArray(), specs = specs();
        if (search && provider.id.equals("openrouter")) ts.put(new JSONObject().put("type", "openrouter:web_search"));
        for (int i = 0; i < specs.length(); i++) ts.put(new JSONObject().put("type", "function").put("function", specs.get(i)));
        for (int round = 0; round < MAX_STEPS; round++) {
            JSONObject body = new JSONObject().put("model", model).put("messages", sent).put("stream", true);
            if (!noCount) body.put("stream_options", new JSONObject().put("include_usage", true));
            if (ts.length() > 0) body.put("tools", ts);
            List<JSONObject> calls = new ArrayList<>();
            int from = answer.length();
            String finish;
            try { finish = chatRound(key, body, calls, answer, l); }
            catch (ApiException e) { if (noCount || !String.valueOf(e.getMessage()).matches("(?is).*(stream_options|include_usage).*")) throw e; noCount = true; body.remove("stream_options"); finish = chatRound(key, body, calls, answer, l); } // some local servers can't count
            if (calls.isEmpty()) return finish;
            JSONArray list = new JSONArray(), pictures = new JSONArray();
            for (JSONObject call : calls) list.put(call);
            String said = answer.substring(from);
            sent.put(new JSONObject().put("role", "assistant").put("content", said.isEmpty() ? JSONObject.NULL : said).put("tool_calls", list));
            for (JSONObject call : calls) {
                JSONObject f = call.getJSONObject("function");
                Result r = run(f.getString("name"), args(f.optString("arguments")));
                sent.put(new JSONObject().put("role", "tool").put("tool_call_id", call.optString("id")).put("content", r.text));
                if (r.jpeg != null) pictures.put(new JSONObject().put("type", "image_url")
                        .put("image_url", new JSONObject().put("url", "data:image/jpeg;base64," + r.jpeg)));
            }
            // tool answers are text only in this format, so a picture follows as its own message
            if (pictures.length() > 0) sent.put(new JSONObject().put("role", "user").put("content",
                    pictures.put(new JSONObject().put("type", "text").put("text", "The screenshot you asked for."))));
            gap(answer, l);
        }
        return "steps";
    }

    private boolean noCount;
    private String chatRound(String key, JSONObject body, List<JSONObject> calls, StringBuilder answer, Listener l)
            throws IOException, JSONException {
        HttpURLConnection c = open(key, "/chat/completions", json(body), JSON);
        try {
            BufferedReader in = reader(c);
            Map<Integer, JSONObject> open = new HashMap<>();
            String data, finish = null; JSONObject use = null;
            while ((data = next(in)) != null) {
                if (data.equals("[DONE]")) { count(use); return finish == null ? "end" : finish; }
                JSONObject e = new JSONObject(data);
                if (e.optJSONObject("usage") != null) use = e.getJSONObject("usage");
                if (e.has("error") && !e.isNull("error")) throw new IOException(message(e));
                JSONArray choices = e.optJSONArray("choices");
                if (choices == null || choices.length() == 0) continue;
                JSONObject ch = choices.getJSONObject(0), d = ch.optJSONObject("delta");
                if (d != null && !d.isNull("content")) add(d.getString("content"), answer, l);
                JSONArray part = d == null ? null : d.optJSONArray("tool_calls");
                for (int i = 0; part != null && i < part.length(); i++) merge(part.getJSONObject(i), i, open, calls);
                if (!ch.isNull("finish_reason"))
                    finish = ch.getString("finish_reason").equals("content_filter") ? "refusal" : "end";
            }
            if (finish == null) throw new IOException("The connection dropped mid-answer.");
            count(use);
            return finish;
        } finally { close(c); }
    }

    /** Joins streamed pieces of a call. Unknown fields are kept, because Gemini needs its signature sent back. */
    private static void merge(JSONObject d, int at, Map<Integer, JSONObject> open, List<JSONObject> calls) throws JSONException {
        int i = d.optInt("index", at);
        JSONObject call = open.get(i), f = d.optJSONObject("function");
        String id = d.isNull("id") ? "" : d.optString("id");
        if (call == null || !id.isEmpty() && !call.optString("id").isEmpty() && !id.equals(call.optString("id"))) {
            call = new JSONObject().put("id", id.isEmpty() ? "call_" + calls.size() : id).put("type", "function")
                    .put("function", new JSONObject().put("name", "").put("arguments", ""));
            open.put(i, call);
            calls.add(call);
        }
        for (Iterator<String> k = d.keys(); k.hasNext(); ) {
            String n = k.next();
            if (!n.equals("index") && !n.equals("id") && !n.equals("type") && !n.equals("function")) call.put(n, d.get(n));
        }
        if (f == null) return;
        JSONObject g = call.getJSONObject("function");
        if (!f.isNull("name") && g.getString("name").isEmpty()) g.put("name", f.getString("name"));
        if (!f.isNull("arguments")) g.put("arguments", g.getString("arguments") + f.getString("arguments"));
    }

    // ---- models ----

    /** Ids of the provider's chat models, newest first where it gives dates. */
    public List<String> models(String key) throws IOException, JSONException {
        HttpURLConnection c = open(key, provider.format == Provider.MESSAGES ? "/models?limit=100" : "/models", null, null);
        try {
            StringBuilder b = new StringBuilder();
            BufferedReader in = reader(c);
            for (String line; (line = in.readLine()) != null; ) b.append(line);
            JSONArray a = new JSONObject(b.toString()).getJSONArray("data");
            List<JSONObject> all = new ArrayList<>();
            for (int i = 0; i < a.length(); i++) all.add(a.getJSONObject(i));
            Collections.sort(all, new Comparator<JSONObject>() {
                public int compare(JSONObject x, JSONObject y) { return Long.compare(y.optLong("created"), x.optLong("created")); }
            });
            List<String> ids = new ArrayList<>();
            for (JSONObject m : all) {
                String id = m.getString("id").replaceFirst("^models/", "");
                if (!id.matches("(?i).*(embed|whisper|tts|dall-e|image|moderation|transcribe|realtime|audio|sora|veo|imagen|rerank).*"))
                    ids.add(id);
            }
            return ids;
        } finally { close(c); }
    }

    // ---- speech to text ----

    /** OpenAI only. Returns {text, language code}; the code is "" when the language isn't certain. */
    public String[] transcribe(String key, byte[] wav) throws IOException, JSONException {
        String b = "----companion" + Long.toHexString(System.nanoTime()), part = "--" + b + "\r\nContent-Disposition: form-data; name=";
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write((part + "\"model\"\r\n\r\ngpt-transcribe\r\n"
                + part + "\"response_format\"\r\n\r\njson\r\n"
                + part + "\"prompt\"\r\n\r\nA question to an assistant called Krys (כריס), in any language, most often English or Hebrew.\r\n"
                + part + "\"file\"; filename=\"question.wav\"\r\nContent-Type: audio/wav\r\n\r\n").getBytes("UTF-8"));
        body.write(wav);
        body.write(("\r\n--" + b + "--\r\n").getBytes("UTF-8"));
        HttpURLConnection c = open(key, "/audio/transcriptions", body.toByteArray(), "multipart/form-data; boundary=" + b);
        try {
            StringBuilder s = new StringBuilder();
            BufferedReader in = reader(c);
            for (String line; (line = in.readLine()) != null; ) s.append(line);
            if (cancelled) throw new InterruptedIOException("cancelled");
            JSONObject r = new JSONObject(s.toString());
            JSONArray l = r.optJSONArray("languages");
            return new String[]{r.optString("text").trim(), l == null || l.length() == 0 ? "" : l.getJSONObject(0).optString("code")};
        } finally { close(c); }
    }

    // ---- plumbing ----

    private static final String JSON = "application/json";
    private static byte[] json(JSONObject o) throws IOException { return o.toString().getBytes("UTF-8"); }

    /** Sends the request (GET when body is null) and returns once the server has accepted it. */
    private HttpURLConnection open(String key, String path, byte[] body, String type) throws IOException {
        if (cancelled) throw new InterruptedIOException("cancelled");
        sentAt = System.nanoTime();
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
        connection = c;
        boolean ok = false;
        try {
            c.setInstanceFollowRedirects(false); // never carry a key to another address
            c.setConnectTimeout(15000);
            c.setReadTimeout(90000);
            if (provider.format == Provider.MESSAGES) {
                c.setRequestProperty("x-api-key", key);
                c.setRequestProperty("anthropic-version", "2023-06-01");
            } else if (!key.isEmpty()) c.setRequestProperty("Authorization", "Bearer " + key);
            if (body != null) {
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("content-type", type);
                OutputStream out = c.getOutputStream();
                out.write(body);
                out.close();
            }
            int status = c.getResponseCode();
            if (status != 200) throw new ApiException(status, errorText(c.getErrorStream(), status));
            ok = true;
            return c;
        } finally { if (!ok) close(c); }
    }

    private void close(HttpURLConnection c) { connection = null; c.disconnect(); }

    private static BufferedReader reader(HttpURLConnection c) throws IOException {
        return new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"));
    }

    /** The next server-sent data payload, or null at the end of the stream. */
    private String next(BufferedReader in) throws IOException {
        for (String line; (line = in.readLine()) != null; ) {
            if (cancelled) throw new InterruptedIOException("cancelled");
            if (line.startsWith("data:")) return line.substring(5).trim();
        }
        return null;
    }

    private static void add(String s, StringBuilder answer, Listener l) {
        if (s.isEmpty()) return;
        answer.append(s);
        l.onText(s);
    }

    /** Finds the readable text in the providers' different error shapes. */
    private static String message(JSONObject e) {
        JSONObject x = e.optJSONObject("error");
        String m = x != null ? x.optString("message") : e.optString("message", e.optString("error"));
        return m.isEmpty() ? "The request failed." : m;
    }

    private String errorText(InputStream in, int status) {
        if (status == 401) return provider.name + " didn't accept that API key. Check it in the app.";
        if (status == 529) return provider.name + " is overloaded right now. Try again shortly.";
        String raw = "";
        try {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; in != null && (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            raw = b.toString("UTF-8").trim();
            return message(raw.startsWith("[") ? new JSONArray(raw).getJSONObject(0) : new JSONObject(raw));
        } catch (Exception e) {
            return status == 429 ? "Rate limit reached. Give it a minute." : provider.name + " returned error " + status + ".";
        }
    }
}

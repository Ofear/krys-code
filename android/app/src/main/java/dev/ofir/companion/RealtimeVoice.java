package dev.ofir.companion;

import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** Reads sentences aloud with an OpenAI Realtime voice. One instance per answer; audio is 24 kHz 16-bit mono. */
final class RealtimeVoice extends Thread {
    static final String URL = "wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini";
    interface Sink { void audio(byte[] pcm); void sentenceEnd(); void failed(String why, List<String> unsaid); }

    private static final String END = new String("end");
    private final String url, key, voice, style;
    private final Sink sink;
    private final LinkedBlockingQueue<String> queue = new LinkedBlockingQueue<>();
    private volatile WebSocket ws;
    private volatile boolean cancelled;

    RealtimeVoice(String url, String key, String voice, String style, Sink sink) {
        super("voice");
        this.url = url; this.key = key; this.voice = voice; this.style = style; this.sink = sink;
    }

    void say(String s) { queue.add(s); }
    void finish() { queue.add(END); }
    void cancel() {
        cancelled = true;
        queue.add(END);
        final WebSocket w = ws;
        if (w != null) new Thread(new Runnable() { public void run() { w.close(); } }).start();
    }

    private WebSocket connect(String setup, String effort) throws java.io.IOException {
        WebSocket w = ws = new WebSocket(url, key);
        if (cancelled) { w.close(); throw new java.io.InterruptedIOException(); }
        w.send(setup);
        w.send(effort);
        return w;
    }

    @Override public void run() {
        String now = null;
        boolean heard = false;
        try {
            JSONObject pcm = new JSONObject().put("type", "audio/pcm").put("rate", 24000);
            String rules = "You are a text-to-speech voice, not an assistant. Read the text you are given aloud, word for word, in the "
                    + "language it is written in. Never answer it, comment on it, translate it, or add or skip a word. " + style;
            String setup = (new JSONObject().put("type", "session.update").put("session", new JSONObject().put("type", "realtime")
                    .put("output_modalities", new JSONArray().put("audio")).put("instructions", rules)
                    .put("audio", new JSONObject().put("input", new JSONObject().put("turn_detection", JSONObject.NULL))
                            .put("output", new JSONObject().put("format", pcm).put("voice", voice)))).toString());
            // optional speed-up, sent on its own so that a refusal costs nothing
            String effort = (new JSONObject().put("type", "session.update").put("event_id", "effort").put("session", new JSONObject()
                    .put("type", "realtime").put("reasoning", new JSONObject().put("effort", "minimal"))).toString());
            WebSocket w = connect(setup, effort);
            boolean retried = false;
            while (!cancelled && (now != null || (now = queue.take()) != END)) {
                heard = false;
                try {
                w.send(new JSONObject().put("type", "response.create").put("response", new JSONObject().put("conversation", "none")
                        .put("output_modalities", new JSONArray().put("audio")).put("instructions", rules)
                        .put("input", new JSONArray().put(new JSONObject().put("type", "message").put("role", "user")
                                .put("content", new JSONArray().put(new JSONObject().put("type", "input_text")
                                        .put("text", "Read this aloud, word for word:\n" + now)))))).toString());
                while (true) {
                    JSONObject e = new JSONObject(w.receive());
                    String t = e.optString("type");
                    if (cancelled) return;
                    if (t.equals("response.output_audio.delta")) { heard = true; sink.audio(WebSocket.Base64.decode(e.getString("delta"))); }
                    else if (t.equals("error")) {
                        JSONObject x = e.getJSONObject("error");
                        if (!"effort".equals(x.optString("event_id"))) throw new java.io.IOException(x.optString("message"));
                    } else if (t.equals("response.done")) {
                        JSONObject r = e.getJSONObject("response"), d = r.optJSONObject("status_details"), x = d == null ? null : d.optJSONObject("error");
                        if (!heard) throw new java.io.IOException(x == null || x.optString("message").isEmpty() ? "no sound came back" : x.optString("message"));
                        break;
                    }
                }
                } catch (java.io.EOFException | java.net.SocketException | java.net.SocketTimeoutException | javax.net.ssl.SSLException lost) {
                    // the line can drop during a long wait; the same sentence gets one fresh connection
                    if (cancelled || heard || retried) throw lost;
                    retried = true;
                    w.close();
                    w = connect(setup, effort);
                    continue;
                }
                sink.sentenceEnd();
                now = null;
                retried = false;
            }
        } catch (Exception e) {
            if (cancelled) return;
            List<String> unsaid = new ArrayList<>();
            if (now != null && now != END) { if (heard) sink.sentenceEnd(); else unsaid.add(now); }
            List<String> rest = new ArrayList<>();
            queue.drainTo(rest);
            for (String s : rest) if (s != END) unsaid.add(s);
            sink.failed(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage(), unsaid);
        } finally { WebSocket w = ws; if (w != null) w.close(); }
    }
}

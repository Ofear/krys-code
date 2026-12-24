package dev.ofir.companion;

import java.util.*;
import java.util.concurrent.TimeUnit;
import okhttp3.*;
import org.json.*;

/** A live conversation: GPT-Live hears and speaks at the same time, and hands every task to Krys' own mind. Audio both ways is 24 kHz 16-bit mono. Callbacks arrive on the network thread. */
final class LiveLine {
    interface Ear { void ready(); void audio(byte[] pcm); void heard(String words); void said(String words); void task(String id); void ended(String why, boolean began); }
    static final String URL = "wss://api.openai.com/v1/live/sessions";
    private static final OkHttpClient CLIENT = new OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).pingInterval(20, TimeUnit.SECONDS).build();
    private final String url, key, instructions;
    private final Ear ear;
    private final List<byte[]> waiting = new ArrayList<>();
    private okhttp3.WebSocket socket;
    private boolean started, ended;
    private int n;
    volatile long stirred = System.nanoTime();

    LiveLine(String url, String key, String voice, String instructions, Ear ear) { this.url = url; this.key = key; this.instructions = instructions; this.ear = ear; connect(voice); }

    private synchronized void connect(final String voice) {
        if (!url.startsWith("wss:") && !url.startsWith("ws://127.0.0.1") && !url.startsWith("ws://10.0.2.2")) throw new IllegalArgumentException("Needs a secure address");
        socket = CLIENT.newWebSocket(new Request.Builder().url(url).header("Authorization", "Bearer " + key).build(), new WebSocketListener() {
            @Override public void onOpen(okhttp3.WebSocket w, Response r) {
                try {
                    w.send(new JSONObject().put("type", "session.start").put("event_id", "start").put("session", new JSONObject().put("model", "gpt-live-1.1").put("instructions", instructions)
                            .put("audio", new JSONObject().put("format", new JSONObject().put("type", "audio/pcm").put("rate", 24000)).put("output", new JSONObject().put("voice", voice)))
                            .put("delegation", new JSONObject().put("type", "client").put("acknowledgement_delay_ms", 600))).toString());
                } catch (JSONException e) { end("Something went wrong."); }
            }
            @Override public void onMessage(okhttp3.WebSocket w, String text) { if (w == socket) try { message(new JSONObject(text), voice); } catch (JSONException e) { /* not for us */ } }
            @Override public void onClosing(okhttp3.WebSocket w, int code, String why) { w.close(1000, null); if (w == socket) end("The line dropped."); }
            @Override public void onFailure(okhttp3.WebSocket w, Throwable t, Response r) {
                if (w != socket) return;
                int c = r == null ? 0 : r.code();
                end(c == 401 ? "OpenAI refused the key." : c == 403 || c == 404 ? "This OpenAI account can't use live conversations yet." : c == 429 ? "OpenAI says the limit was reached. Check the credit on your account."
                        : c > 0 && c != 101 ? "OpenAI answered with error " + c + "." : "The line dropped.");
            }
        });
    }

    private void message(JSONObject e, String voice) throws JSONException {
        String type = e.optString("type");
        if (!type.equals("session.output_audio.delta")) stirred = System.nanoTime();
        switch (type) {
            case "session.started":
                synchronized (this) { started = true; for (byte[] a : waiting) append(a); waiting.clear(); }
                ear.ready(); break;
            case "session.output_audio.delta": ear.audio(WebSocket.Base64.decode(e.getString("delta"))); break;
            case "session.input_transcript.delta": ear.heard(e.getString("delta")); break;
            case "session.output_transcript.delta": ear.said(e.getString("delta")); break;
            case "session.delegation.created": ear.task(e.getJSONObject("delegation").getString("id")); break;
            case "session.closed": { String r = e.optString("reason"); end(r.equals("expired") ? "The conversation reached its time limit." : r.equals("content") ? "OpenAI ended the conversation." : ""); break; }
            case "error": {
                JSONObject x = e.optJSONObject("error");
                String m = x == null ? "" : x.optString("message");
                if (!started && !voice.equals("marin") && (m + (x == null ? "" : x.optString("param"))).toLowerCase(Locale.ROOT).contains("voice")) { okhttp3.WebSocket old = socket; connect("marin"); old.cancel(); } // a withdrawn voice must not end the conversation
                else if (!started) end(m.isEmpty() ? "OpenAI refused to start." : m);
                break;
            }
            default: break;
        }
    }

    private void append(byte[] pcm) { try { socket.send(new JSONObject().put("type", "session.input_audio.append").put("audio", WebSocket.Base64.encode(pcm)).toString()); } catch (JSONException e) { /* never */ } }
    /** Microphone sound. What is said before the line is open is kept, not lost. */
    synchronized void hear(byte[] pcm) { if (ended) return; if (started) append(pcm); else { waiting.add(pcm); if (waiting.size() > 400) waiting.remove(0); } }

    /** kind: commentary is spoken, thinking is only known. One message holds 500 tokens, so long ones are cut between sentences. */
    void tell(String kind, String text, String id) {
        stirred = System.nanoTime();
        List<String> parts = new ArrayList<>();
        StringBuilder p = new StringBuilder();
        for (String s : text.split("(?<=[.!?\\n])\\s+")) for (int i = 0; i == 0 || i < s.length(); i += 900) {
            String c = s.substring(i, Math.min(s.length(), i + 900));
            if (p.length() > 0 && p.length() + c.length() > 900) { parts.add(p.toString()); p.setLength(0); }
            p.append(p.length() > 0 ? " " : "").append(c);
        }
        parts.add(p.toString());
        for (String c : parts) try { socket.send(new JSONObject().put("type", "session." + kind + ".append").put("event_id", "k" + ++n).put("delegation_id", id == null ? JSONObject.NULL : id).put("content", c).toString()); } catch (JSONException e) { /* never */ }
    }

    void close() { synchronized (this) { if (ended) return; ended = true; } socket.send("{\"type\":\"session.close\",\"event_id\":\"close\"}"); socket.close(1000, null); }
    private void end(String why) { boolean b; synchronized (this) { if (ended) return; ended = true; b = started; } if (!why.isEmpty()) socket.cancel(); ear.ended(why, b); }

    private static final Set<String> YES = new HashSet<>(Arrays.asList("yes go ahead", "yes sure", "it's ok", "it's okay", "its ok", "that's ok", "that's fine", "it's fine", "yes it's ok", "yes it's okay", "approved", "i approve", "continue", "זה בסדר", "כן זה בסדר", "בסדר", "מאשר", "מאשרת", "אני מאשר", "אני מאשרת", "תמשיך", "תמשיכי", "קדימה", "סבבה", "יאללה", "yes", "yeah", "yep", "yes please", "yes do it", "do it", "go ahead", "sure", "okay", "ok", "כן", "כן בבקשה", "כן תעשה", "כן תעשי", "תעשה את זה", "תעשי את זה", "בטח", "אוקיי", "אישור"));
    private static final Set<String> NO = new HashSet<>(Arrays.asList("no", "nope", "no thanks", "no don't", "don't", "don't do it", "stop", "cancel", "wait", "לא", "לא תודה", "אל תעשה", "אל תעשי", "עצור", "עצרי", "תעצור", "תעצרי", "בטל", "בטלי", "רגע"));
    private static final Set<String> ALWAYS = new HashSet<>(Arrays.asList("always", "always allow", "always allow it", "always allow this", "always allow that", "yes always", "yes always allow", "yes always allow it", "תמיד", "כן תמיד", "תאשר תמיד", "תאשרי תמיד", "תמיד תאשר", "תמיד תאשרי", "מותר תמיד"));
    /** Only a short, plain answer counts for "shall I do it?": 0 no, 1 yes, 2 always. Anything longer is conversation, and gives null. */
    static Integer yesNo(String t) { String w = t.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\s']", " ").trim().replaceAll("\\s+", " "); return ALWAYS.contains(w) ? (Integer) 2 : YES.contains(w) ? (Integer) 1 : NO.contains(w) ? (Integer) 0 : null; }
}

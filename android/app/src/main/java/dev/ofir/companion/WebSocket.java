package dev.ofir.companion;

import java.io.*;
import java.util.concurrent.*;
import okhttp3.*;

/** The live voice connection, on OkHttp, as a plain blocking exchange of JSON messages. */
final class WebSocket implements Closeable {
    private static final OkHttpClient CLIENT = new OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).pingInterval(20, TimeUnit.SECONDS).build();
    private static final Object OPEN = new Object();
    private final BlockingQueue<Object> in = new LinkedBlockingQueue<>();
    private final okhttp3.WebSocket socket;

    WebSocket(String url, String bearer) throws IOException {
        if (!url.startsWith("wss:") && !url.startsWith("ws://127.0.0.1")) throw new IOException("Needs a secure address");
        socket = CLIENT.newWebSocket(new Request.Builder().url(url).header("Authorization", "Bearer " + bearer).build(), new WebSocketListener() {
            @Override public void onOpen(okhttp3.WebSocket w, Response r) { in.add(OPEN); }
            @Override public void onMessage(okhttp3.WebSocket w, String text) { in.add(text); }
            @Override public void onClosing(okhttp3.WebSocket w, int code, String why) { w.close(1000, null); in.add(new EOFException(why.isEmpty() ? "Connection closed" : why)); }
            @Override public void onFailure(okhttp3.WebSocket w, Throwable t, Response r) {
                String m = null;
                if (r != null && r.code() != 101) try { m = new org.json.JSONObject(r.body().string()).getJSONObject("error").getString("message"); } catch (Exception e) { m = "The voice service answered " + r.code(); }
                in.add(m != null ? new IOException(m) : new EOFException(t.getMessage() == null ? "Connection closed" : t.getMessage()));
            }
        });
        try { take(20); } catch (IOException e) { close(); throw e; }
    }

    private Object take(int seconds) throws IOException {
        Object o;
        try { o = in.poll(seconds, TimeUnit.SECONDS); } catch (InterruptedException e) { throw new InterruptedIOException(); }
        if (o == null) throw new java.net.SocketTimeoutException("The voice service went quiet");
        if (o instanceof EOFException) { in.add(o); throw new EOFException(((EOFException) o).getMessage()); }
        if (o instanceof IOException) throw (IOException) o;
        return o;
    }
    void send(String text) throws IOException { if (!socket.send(text)) throw new EOFException("Connection closed"); }
    /** The next message; throws when the connection ends. */
    String receive() throws IOException { return (String) take(20); }
    @Override public void close() { in.clear(); in.add(new EOFException("Connection closed")); socket.cancel(); } // whoever is waiting is released at once

    static final class Base64 {
        static String encode(byte[] d) { return java.util.Base64.getEncoder().encodeToString(d); }
        static byte[] decode(String s) { return java.util.Base64.getDecoder().decode(s); }
    }
}

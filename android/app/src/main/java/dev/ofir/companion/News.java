package dev.ofir.companion;

import android.content.Context;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

/** What changed in each version. The settings page shows it, and Krys knows it, so "what's new?" is not taken for a question about the AI model. The same on the computer, in version.js. */
final class News {
    private static final int TOLD = 3;
    private static JSONArray all;

    static synchronized JSONArray all(Context c) {
        if (all != null) return all;
        try (InputStream in = c.getAssets().open("ui/news.json")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] part = new byte[8192];
            for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n);
            return all = new JSONArray(new String(out.toByteArray(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException e) { return new JSONArray(); }
    }

    static String prompt(JSONArray news, String version) {
        StringBuilder b = new StringBuilder(" You are the app Krys, version ").append(version).append("; the AI model is only what you think with, and has its own versions. When the user asks what is new, what changed, or about \"this version\" or \"the update\", they mean you, the app, unless they name the model. ")
                .append("Answer from this list, in your own words, and don't search the web for it. Older changes are in the Krys app, under About Krys.\n\nWHAT CHANGED IN YOU, newest first:\n");
        for (int i = 0; i < Math.min(TOLD, news.length()); i++) {
            JSONArray one = news.optJSONArray(i), changes = one.optJSONArray(2);
            b.append(one.optString(0)).append(" (").append(one.optString(1)).append("): ");
            for (int k = 0; k < changes.length(); k++) b.append(changes.optString(k)).append(". ");
            b.append("\n");
        }
        return b.append("\n").toString();
    }
}

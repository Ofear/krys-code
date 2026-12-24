package dev.ofir.companion;

import java.net.URI;

/** The services the crystal can ask. */
public final class Provider {
    /** Request formats: Anthropic Messages, OpenAI Responses, and OpenAI-style chat completions. */
    public static final int MESSAGES = 0, RESPONSES = 1, CHAT = 2;

    public final String id, name, maker, base, keyHint, defaultModel;
    public final int format;
    public final boolean search;

    private Provider(String id, String name, String maker, String base, int format, boolean search, String keyHint, String model) {
        this.id = id; this.name = name; this.maker = maker; this.base = base; this.format = format;
        this.search = search; this.keyHint = keyHint; this.defaultModel = model;
    }

    public static final Provider[] ALL = {
        new Provider("anthropic", "Claude", "Anthropic", "https://api.anthropic.com/v1", MESSAGES, true, "sk-ant-…", "claude-opus-5-6"),
        new Provider("openai", "OpenAI", "OpenAI", "https://api.openai.com/v1", RESPONSES, true, "sk-…", ""),
        new Provider("gemini", "Gemini", "Google", "https://generativelanguage.googleapis.com/v1beta/openai", CHAT, false, "Google AI Studio key", ""),
        new Provider("openrouter", "OpenRouter", null, "https://openrouter.ai/api/v1", CHAT, true, "sk-or-…", ""),
        new Provider("custom", "Custom", null, "", CHAT, false, "Leave empty if it needs none", ""),
    };

    public boolean custom() { return base.isEmpty(); }

    /** Tidies a typed address. Throws with a readable message if it isn't safe to use. */
    public static String checkBase(String s) {
        s = s.trim().replaceAll("/+$", "").replaceAll("/chat/completions$", "");
        URI u;
        try { u = new URI(s); } catch (Exception e) { u = null; }
        if (u == null || u.getHost() == null || !("https".equals(u.getScheme()) || "http".equals(u.getScheme())))
            throw new IllegalArgumentException("Enter a full address, such as http://192.168.1.20:11434/v1");
        if ("http".equals(u.getScheme()) && !local(u.getHost()))
            throw new IllegalArgumentException("Use https for addresses outside your own network");
        return s;
    }

    private static boolean local(String h) {
        return h.equals("localhost") || h.endsWith(".local")
                || h.matches("(127|10)(\\.\\d{1,3}){3}|192\\.168(\\.\\d{1,3}){2}|172\\.(1[6-9]|2\\d|3[01])(\\.\\d{1,3}){2}");
    }
}

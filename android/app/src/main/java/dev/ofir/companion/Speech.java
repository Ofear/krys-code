package dev.ofir.companion;

/** Text helpers: strips markdown and cuts a stream into speakable sentences. */
public final class Speech {
    private final StringBuilder pending = new StringBuilder();

    /** Adds streamed text; returns whole sentences that are ready to speak, or null. */
    public String push(String delta) {
        pending.append(delta);
        int cut = -1;
        for (int i = 0; i < pending.length() - 1; i++) {
            char c = pending.charAt(i);
            boolean end = c == '\n' || ((c == '.' || c == '!' || c == '?' || c == ':')
                    && Character.isWhitespace(pending.charAt(i + 1)));
            if (end && i >= 12) cut = i + 1;
        }
        if (cut < 0) return null;
        String s = pending.substring(0, cut);
        pending.delete(0, cut);
        return clean(s);
    }

    public String rest() { String s = clean(pending.toString()); pending.setLength(0); return s; }

    public static String clean(String s) {
        return s.replaceAll("[\\x{e200}-\\x{e206}]?cite(?:[\\x{e200}-\\x{e206}]?turn\\d+[a-z]+\\d+)+[\\x{e200}-\\x{e206}]?", "").replaceAll("\\[([^\\[\\]]+)\\]\\(https?://[^)]+\\)", "$1").replaceAll("[*`#]+", "").trim();
    }

    /** Its name sounds like Chris, and that is how it gets written when the user says hello to it. */
    static String hello(String s) { return s.replaceFirst("(?i)^(\\W*(?:hi|hey|hello|ok|okay|good (?:morning|evening|afternoon))\\W+)(?:Chris|Kris|Cris)(?=[\\s,.!?])", "$1Krys"); }

    public static boolean isHebrew(String s) {
        int he = 0, latin = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= 0x05D0 && c <= 0x05EA) he++;
            else if ((c | 32) >= 'a' && (c | 32) <= 'z') latin++;
        }
        return he > latin;
    }
}

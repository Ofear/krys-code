package dev.ofir.companion;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.*;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Settings. API keys are encrypted with a key held in the phone's Keystore. */
final class Prefs {
    static final String[] LANGS = {"", "en-US", "he-IL", ""};
    static final String[] LANG_NAMES = {"Phone language", "English", "Hebrew", "Automatic (uses OpenAI)"};
    private static final String ALIAS = "api_key";
    final SharedPreferences sp;

    Prefs(Context c) {
        sp = c.getSharedPreferences("companion", Context.MODE_PRIVATE);
        if (sp.contains("key_openai") && !sp.contains("autoSet")) // automatic detection is on by default once it can work
            sp.edit().putInt("lang", 3).putBoolean("autoSet", true).apply();
        if (sp.contains("key")) { // version 1 kept a single Claude key and model
            String[] old = {"claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"};
            sp.edit().putString("key_anthropic", sp.getString("key", "")).putString("iv_anthropic", sp.getString("iv", ""))
                    .putString("model_anthropic", old[Math.max(0, Math.min(sp.getInt("model", 0), 2))])
                    .remove("key").remove("iv").remove("model").apply();
        }
    }

    /** Any language, recognised by OpenAI. Needs an OpenAI key, whichever provider answers. */
    boolean auto() { return sp.getInt("lang", 0) == 3 && hasKey(Provider.ALL[1]); }
    void nextLang() {
        int l = auto() ? 1 : hebrew() ? (hasKey(Provider.ALL[1]) ? 3 : 1) : 2;
        sp.edit().putInt("lang", l).apply();
    }

    // ---- the crystal itself ----

    static final String PHONE = "phone";
    static final String[] GENDERS = {"Neutral", "Female", "Male"};
    static final String[] STYLES = {"Natural", "Calm and warm", "Futuristic"};
    private static final String[] FEMALE = {"marin", "coral", "sage", "shimmer", "alloy"}, MALE = {"cedar", "ash", "ballad", "echo", "verse"};
    static final int SIZE_MIN = 64, SIZE_MAX = 240;

    int gender() { return sp.getInt("gender", 0); }
    int style() { return sp.getInt("style", 0); }
    int size() { return Math.max(SIZE_MIN, Math.min(SIZE_MAX, sp.getInt("size", 128))); }

    /** Voices on offer for the chosen gender, the phone's own first. */
    String[] voiceChoices() {
        java.util.List<String> v = new java.util.ArrayList<>();
        v.add(PHONE);
        if (gender() != 2) v.addAll(java.util.Arrays.asList(FEMALE));
        if (gender() != 1) v.addAll(java.util.Arrays.asList(MALE));
        return v.toArray(new String[0]);
    }

    /** An OpenAI voice name, or PHONE. */
    String voice() {
        String v = sp.getString("voice", PHONE);
        return hasKey(Provider.ALL[1]) && java.util.Arrays.asList(voiceChoices()).contains(v) ? v : PHONE;
    }

    private static final String[] LIVE_F = {"marin", "gleam", "halo", "willow", "pearl"}, LIVE_M = {"meridian", "vesper", "ripple", "stone"};
    String[] liveVoices() { java.util.List<String> v = new java.util.ArrayList<>(); if (gender() != 2) v.addAll(java.util.Arrays.asList(LIVE_F)); if (gender() != 1) v.addAll(java.util.Arrays.asList(LIVE_M)); return v.toArray(new String[0]); }
    String liveVoice() { String v = sp.getString("liveVoice", ""), l[] = liveVoices(); return java.util.Arrays.asList(l).contains(v) ? v : l[0]; }
    String talk() { return sp.getString("talk", "live"); }
    boolean liveTalk() { return talk().equals("live") && hasKey(Provider.ALL[1]); }

    void setGender(int g) {
        boolean phone = voice().equals(PHONE);
        sp.edit().putInt("gender", g).apply();
        if (!phone && voice().equals(PHONE)) sp.edit().putString("voice", g == 2 ? MALE[0] : FEMALE[0]).apply();
    }

    String voiceStyle() {
        String g = gender() == 1 ? "Speak with a female voice. " : gender() == 2 ? "Speak with a male voice. " : "";
        return g + (style() == 1 ? "Sound calm, warm and unhurried, close to the microphone."
                : style() == 2 ? "Sound like a poised, highly advanced artificial intelligence: clear, smooth, precise, quietly confident."
                : "Sound natural and friendly, at a brisk conversational pace.");
    }

    String persona() {
        if (gender() == 0) return "";
        return gender() == 1 ? " Your voice and persona are female. In languages with grammatical gender, such as Hebrew, always speak about "
                + "yourself in the feminine (for example אני יכולה, אני שמחה)."
                : " Your voice and persona are male. In languages with grammatical gender, such as Hebrew, always speak about "
                + "yourself in the masculine (for example אני יכול, אני שמח).";
    }

    /** The text window can only be off while answers are spoken; otherwise there would be no answer at all. */
    boolean captions() { return on("captions", true) || !on("speak", true); }

    static final String[] VIDEO = {"Stay as it is", "Shrink to a faint spark", "Hide completely"};
    int video() { return sp.getInt("video", 2); }
    boolean actions() { return on("actions", true); }

    // ---- who answers ----

    Provider provider() {
        String id = sp.getString("provider", "");
        for (Provider p : Provider.ALL) if (p.id.equals(id)) return p;
        return Provider.ALL[0];
    }
    void setProvider(Provider p) { sp.edit().putString("provider", p.id).apply(); }
    String model(Provider p) { return sp.getString("model_" + p.id, p.defaultModel); }
    String base(Provider p) { return p.custom() ? sp.getString("base_" + p.id, "") : p.base; }

    /** What is still missing before this provider can be asked, or null when it's ready. */
    String missing(Provider p) {
        if (p.custom()) {
            try { Provider.checkBase(base(p)); } catch (IllegalArgumentException e) { return e.getMessage(); }
        } else if (!hasKey(p)) return "Add your " + p.name + " API key first";
        return model(p).isEmpty() ? "Choose a model for " + p.name + " first" : null;
    }

    /** The next provider that is ready to use, after this one; the same one if there is no other. */
    Provider next(Provider p) {
        int at = java.util.Arrays.asList(Provider.ALL).indexOf(p);
        for (int i = 1; i < Provider.ALL.length; i++) {
            Provider q = Provider.ALL[(at + i) % Provider.ALL.length];
            if (missing(q) == null) return q;
        }
        return p;
    }

    String lang() { return LANGS[Math.min(sp.getInt("lang", 0), LANGS.length - 1)]; }
    /** Whether questions are heard as Hebrew: the chosen language, or else the phone's. */
    boolean hebrew() {
        String l = lang().isEmpty() ? java.util.Locale.getDefault().getLanguage() : lang();
        return l.startsWith("he") || l.startsWith("iw");
    }
    boolean on(String k, boolean def) { return sp.getBoolean(k, def); }
    String about() { return sp.getString("about", ""); }
    boolean hasKey(Provider p) { return sp.contains("key_" + p.id); }

    void setKey(Provider p, String key) throws Exception { setSecret(p.id, key); touch("key_" + p.id, System.currentTimeMillis()); }
    void touch(String k, long t) { sp.edit().putLong("t_" + k, t).apply(); }

    /** What approved devices share: AI keys, and which model goes with each. */
    org.json.JSONObject shared() throws org.json.JSONException {
        org.json.JSONObject o = new org.json.JSONObject();
        for (Provider p : Provider.ALL) {
            if (p.custom()) continue;
            String k = "key_" + p.id, m = "model_" + p.id, v = hasKey(p) ? key(p) : "";
            if (v != null && !v.isEmpty()) o.put(k, new org.json.JSONObject().put("t", sp.getLong("t_" + k, 1)).put("v", v));
            else if (v != null && sp.contains("t_" + k)) o.put(k, new org.json.JSONObject().put("t", sp.getLong("t_" + k, 1)).put("v", ""));
            String c = sp.getString(m, "");
            if (!c.isEmpty()) o.put(m, new org.json.JSONObject().put("t", sp.getLong("t_" + m, 1)).put("v", c));
        }
        return o;
    }
    void takeShared(org.json.JSONObject news) throws Exception {
        for (Provider p : Provider.ALL) {
            if (p.custom()) continue;
            org.json.JSONObject k = news.optJSONObject("key_" + p.id), m = news.optJSONObject("model_" + p.id);
            if (k != null) { String v = k.optString("v"); if (v.isEmpty()) dropSecret(p.id); else setSecret(p.id, v); touch("key_" + p.id, k.optLong("t")); }
            if (m != null) { sp.edit().putString("model_" + p.id, m.optString("v")).apply(); touch("model_" + p.id, m.optLong("t")); }
        }
        if (missing(provider()) != null) for (Provider p : Provider.ALL) if (missing(p) == null) { sp.edit().putString("provider", p.id).apply(); break; }
    }
    String key(Provider p) { return secret(p.id); }
    void dropSecret(String id) { sp.edit().remove("key_" + id).remove("iv_" + id).apply(); }

    void setSecret(String id, String key) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(ALIAS)) {
            KeyGenerator g = KeyGenerator.getInstance("AES", "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
            g.generateKey();
        }
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, (SecretKey) ks.getKey(ALIAS, null));
        sp.edit().putString("key_" + id, b64(c.doFinal(key.getBytes("UTF-8")))).putString("iv_" + id, b64(c.getIV())).apply();
    }

    /** The decrypted key, "" when none is saved, or null if it can't be read. */
    String secret(String id) {
        if (!sp.contains("key_" + id)) return "";
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, (SecretKey) ks.getKey(ALIAS, null),
                    new GCMParameterSpec(128, Base64.decode(sp.getString("iv_" + id, ""), Base64.NO_WRAP)));
            return new String(c.doFinal(Base64.decode(sp.getString("key_" + id, ""), Base64.NO_WRAP)), "UTF-8");
        } catch (Exception e) { return null; }
    }

    private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.NO_WRAP); }
}

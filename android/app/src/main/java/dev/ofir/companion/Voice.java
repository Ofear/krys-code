package dev.ofir.companion;

import android.content.Context;
import android.media.AudioManager;
import android.os.*;
import android.speech.tts.*;
import java.util.*;

/** The crystal's voice: the phone's own, or an OpenAI one that falls back to the phone's. Call from the main thread. */
final class Voice {
    interface Listener {
        void onStart();
        void onLevel(float level); // OpenAI voices only
        void onIdle();             // everything handed over so far has been spoken
        void onNotice(String text);
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Prefs prefs;
    private final Listener listener;
    private final AudioManager audio;
    private final TextToSpeech tts;
    private boolean ready;
    private int gen, pending;
    private String heard = "";
    private RealtimeVoice live;
    private Player player;
    private Runnable whenReady;
    private final AudioManager.OnAudioFocusChangeListener focus = new AudioManager.OnAudioFocusChangeListener() {
        public void onAudioFocusChange(int c) { if (c == AudioManager.AUDIOFOCUS_LOSS && pending > 0) { stop(); listener.onIdle(); } }
    };

    Voice(Context c, Prefs p, Listener l) {
        prefs = p;
        listener = l;
        audio = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        tts = new TextToSpeech(c, new TextToSpeech.OnInitListener() {
            public void onInit(final int s) { main.post(new Runnable() { public void run() {
                ready = s == TextToSpeech.SUCCESS;
                if (whenReady != null) { Runnable r = whenReady; whenReady = null; r.run(); }
            } }); }
        });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            public void onStart(final String id) { from(id, new Runnable() { public void run() { listener.onStart(); } }); }
            public void onDone(String id) { from(id, spoken); }
            public void onError(String id) { from(id, spoken); }
        });
    }

    /** Runs r once the phone's voices can be listed. */
    void ready(Runnable r) { if (ready) r.run(); else whenReady = r; }

    private void from(String id, Runnable r) { in(Integer.parseInt(id.substring(0, id.indexOf(':'))), r); }
    private void in(final int g, final Runnable r) { main.post(new Runnable() { public void run() { if (g == gen) r.run(); } }); }
    private final Runnable spoken = new Runnable() { public void run() {
        if (pending > 0) pending--;
        if (pending == 0) { audio.abandonAudioFocus(focus); listener.onIdle(); }
    } };

    boolean busy() { return pending > 0; }

    /** Gets ready for an answer, opening the OpenAI connection while the model is still thinking. */
    void prepare(String language) {
        stop();
        heard = language;
        final int g = gen;
        String name = prefs.voice(), key = name.equals(Prefs.PHONE) ? null : prefs.key(Provider.ALL[1]);
        if (key == null) return;
        final Player out = player = new Player(prefs.style() == 2, new Player.Listener() {
            public void onStart() { in(g, new Runnable() { public void run() { listener.onStart(); } }); }
            public void onLevel(final float l) { in(g, new Runnable() { public void run() { listener.onLevel(l); } }); }
            public void onSentencePlayed() { in(g, spoken); }
        });
        out.start();
        live = new RealtimeVoice(RealtimeVoice.URL, key, name, prefs.voiceStyle(), new RealtimeVoice.Sink() {
            public void audio(byte[] pcm) { out.add(pcm); }
            public void sentenceEnd() { out.mark(); }
            public void failed(final String why, final List<String> unsaid) { in(g, new Runnable() { public void run() {
                live = null;
                listener.onNotice("OpenAI voice unavailable, using the phone's. " + why);
                for (String s : unsaid) if (!phone(s)) spoken.run();
            } }); }
        });
        live.start();
    }

    /** Queues a sentence. False when there is no voice for its language. */
    boolean say(String s) {
        s = s.replaceAll("\\bKrys\\b", "Chris"); // read as it should sound
        if (live == null) { if (!phone(s)) return false; }
        else live.say(s);
        if (pending++ == 0) audio.requestAudioFocus(focus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
        return true;
    }

    /** No more sentences are coming for this answer. */
    void end() { if (live != null) live.finish(); }

    void stop() {
        gen++;
        pending = 0;
        whenReady = null;
        if (live != null) { live.cancel(); live = null; }
        if (player != null) { player.quit(); player = null; }
        tts.stop();
        audio.abandonAudioFocus(focus);
    }

    void shutdown() { stop(); tts.shutdown(); }

    private boolean phone(String s) {
        if (!ready) return false;
        Locale l = Speech.isHebrew(s) ? new Locale("he", "IL")
                : !heard.isEmpty() && !heard.matches("en.*|he.*|iw") ? Locale.forLanguageTag(heard)
                : s.matches("(?s).*[a-zA-Z].*") ? Locale.US : Locale.getDefault();
        if (tts.setLanguage(l) < 0) return false;
        String chosen = prefs.sp.getString("phoneVoice_" + lang(l), "");
        boolean own = false;
        if (!chosen.isEmpty()) for (android.speech.tts.Voice v : voices(lang(l)))
            if (v.getName().equals(chosen)) own = tts.setVoice(v) == TextToSpeech.SUCCESS;
        // without a chosen voice, pitch is the only hint of male or female the phone offers
        tts.setPitch(own ? 1 : prefs.gender() == 2 ? 0.78f : prefs.gender() == 1 ? 1.06f : 1);
        return tts.speak(s, TextToSpeech.QUEUE_ADD, null, gen + ":" + System.nanoTime()) == TextToSpeech.SUCCESS;
    }

    static String lang(Locale l) { return l.getLanguage().equals("iw") ? "he" : l.getLanguage(); }

    /** The phone's installed or online voices for a language, in a steady order. */
    List<android.speech.tts.Voice> voices(String language) {
        List<android.speech.tts.Voice> out = new ArrayList<>();
        try {
            for (android.speech.tts.Voice v : tts.getVoices())
                if (lang(v.getLocale()).equals(language) && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) out.add(v);
        } catch (Exception e) { return out; } // some speech engines don't list voices
        Collections.sort(out, new Comparator<android.speech.tts.Voice>() {
            public int compare(android.speech.tts.Voice a, android.speech.tts.Voice b) { return a.getName().compareTo(b.getName()); }
        });
        return out;
    }
}

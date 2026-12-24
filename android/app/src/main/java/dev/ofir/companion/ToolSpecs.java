package dev.ofir.companion;

import org.json.*;

/** What the model is told it can do with the phone, as {name, description, parameters}. */
public final class ToolSpecs {
    private static JSONObject p(String type, String about, String... options) throws JSONException {
        JSONObject o = new JSONObject().put("type", type).put("description", about);
        if (options.length > 0) o.put("enum", new JSONArray(java.util.Arrays.asList(options)));
        return o;
    }

    private static void add(JSONArray a, String name, String about, String required, Object... props) throws JSONException {
        JSONObject ps = new JSONObject();
        for (int i = 0; i < props.length; i += 2) ps.put((String) props[i], props[i + 1]);
        JSONArray req = new JSONArray();
        if (!required.isEmpty()) for (String r : required.split(",")) req.put(r);
        a.put(new JSONObject().put("name", name).put("description", about).put("parameters",
                new JSONObject().put("type", "object").put("properties", ps).put("required", req)));
    }

    /** Adds what the user connected: services' own tools (or a way to look them up when there are many) and other agents. */
    static void links(JSONArray a, Links l) throws JSONException {
        java.util.List<Links.Tool> ts = l.tools();
        if (ts.size() > 40) {
            add(a, "find_tools", "Find tools from the user's connected services. Returns names and arguments for use_tool.", "query", "query", p("string", "What you want to do"));
            add(a, "use_tool", "Use a tool that find_tools returned.", "name,arguments", "name", p("string", "Its exact name"), "arguments", p("object", "Its arguments"));
        } else for (Links.Tool t : ts) a.put(new JSONObject().put("name", t.name).put("description", t.about.length() > 900 ? t.about.substring(0, 900) : t.about).put("parameters", t.schema));
        if (l.agents.isEmpty()) return;
        StringBuilder b = new StringBuilder();
        java.util.List<String> names = new java.util.ArrayList<>();
        for (Links.Agent g : l.agents) { names.add(g.name); b.append(b.length() > 0 ? "; " : "").append(g.name).append(g.about.isEmpty() ? "" : " (" + (g.about.length() > 160 ? g.about.substring(0, 160) : g.about) + ")"); }
        add(a, "ask_agent", "Ask another AI agent and wait for its reply. Send only what it needs. Agents: " + b, "agent,message", "agent", p("string", "Which one", names.toArray(new String[0])), "message", p("string", "What to say to it"));
    }

    /** Standing permissions, and the user's other devices. */
    static void own(JSONArray a, boolean screen, String[] devices) throws JSONException {
        if (screen) add(a, "always_allow", "Only when the user says you may always do something without asking, or to stop asking about it. The app shows them exactly what they would allow. Paying, deleting, installing, publishing and passwords can never be allowed for good.",
                "action,app", "action", p("string", "send: sending messages in one app. save: saving in one app", "send", "save"), "app", p("string", "Which app"));
        if (devices.length > 0) add(a, "use_device", "Do something on another of the user's own devices: " + String.join(", ", devices) + ". The Krys there sees its screen, uses its apps and reports back. Use it whenever they ask for something on that device.",
                "device,task", "device", p("string", "Which one", devices), "task", p("string", "The whole request in plain words, with every detail needed; it knows nothing of this conversation"));
    }

    /** @param screen whether screen access is on, @param pictures whether screenshots work on this Android version */
    public static JSONArray build(boolean screen, boolean pictures) throws JSONException { return build(true, screen, pictures); }

    public static JSONArray build(boolean actions, boolean screen, boolean pictures) throws JSONException {
        JSONArray a = new JSONArray();
        add(a, "remember", "Keep a lasting fact about the user, on all their devices. One short sentence. Never passwords, card numbers or one-off details.", "fact",
                "fact", p("string", "The fact, in the third person"), "replaces", p("string", "Id of an older memory this brings up to date"));
        add(a, "recall", "Search everything ever said with the user, on any device. Give several phrasings, and both English and Hebrew words where they could differ. Leave the words out to browse by date.", "",
                "queries", p("array", "Two to five short searches").put("items", new JSONObject().put("type", "string")), "after", p("string", "Only from this date, YYYY-MM-DD"), "before", p("string", "Only before this date, YYYY-MM-DD"));
        add(a, "forget", "Remove a memory by its id.", "id", "id", p("string", "The id in brackets"));
        if (!actions) return a;
        add(a, "media", "Control whatever is playing: video, music or podcast, in any app.", "action",
                "action", p("string", "What to do", "play", "pause", "next", "previous", "forward", "rewind"));
        add(a, "volume", "Set the media volume, or nudge it. Give level or change.", "", "level", p("integer", "0 to 100"),
                "change", p("integer", "Relative change in percent, such as 15 or -15"));
        add(a, "brightness", "Set the screen brightness.", "level", "level", p("integer", "0 to 100"));
        add(a, "flashlight", "Turn the flashlight on or off.", "on", "on", p("boolean", "true for on"));
        add(a, "phone_status", "Battery, time, volume, brightness, whether something is playing, and the app in front.", "");
        add(a, "open_app", "Open an installed app by its name.", "name", "name", p("string", "App name, such as YouTube"));
        add(a, "open_link", "Open a web page, map (geo:), dialler (tel:), or a prefilled email (mailto:) or text message (sms:). Never sends or calls by itself.",
                "url", "url", p("string", "The full address, with any text URL-encoded"));
        add(a, "set_timer", "Start a countdown timer.", "seconds", "seconds", p("integer", "Length in seconds"), "label", p("string", "Short name"));
        add(a, "set_alarm", "Set an alarm.", "hour,minute", "hour", p("integer", "0 to 23"), "minute", p("integer", "0 to 59"), "label", p("string", "Short name"));
        add(a, "calendar_event", "Open a prefilled new calendar event for the user to check and save.", "title,start", "title", p("string", "Title"),
                "start", p("string", "Local start, as 2026-12-31T18:30"), "minutes", p("integer", "Length, default 60"), "place", p("string", "Location"));
        add(a, "copy_text", "Put text on the clipboard.", "text", "text", p("string", "The text"));
        add(a, "hide_crystal", "Hide yourself. Give minutes, or leave it out to stay hidden until the current video stops.", "", "minutes", p("integer", "How long"));
        if (!screen) return a;
        add(a, "read_screen", "Read the text and controls on the screen now. Each control has a number for tap and type_text. Use this first for anything about the screen.", "");
        if (pictures) add(a, "see_screen", "Look at a screenshot. Use it for pictures, video, maps, charts, or when read_screen lacks what you need.", "");
        add(a, "tap", "Tap a control by its number from the latest screen reading.", "id", "id", p("integer", "The number"), "hold", p("boolean", "true for a long press"));
        if (pictures) add(a, "tap_at", "Tap a point on the latest screenshot. Only when the target has no number.", "x,y",
                "x", p("integer", "Pixels from the left of the screenshot"), "y", p("integer", "Pixels from its top"));
        add(a, "type_text", "Fill a text field, replacing what is there. Never works on password fields.", "id,text", "id", p("integer", "The field's number"),
                "text", p("string", "The full new text"), "submit", p("boolean", "true to press Enter or Search afterwards"));
        add(a, "scroll", "Scroll the main part of the screen.", "direction", "direction", p("string", "Where to go", "down", "up", "left", "right"));
        add(a, "press", "Press a system button.", "button", "button", p("string", "Which one", "back", "home", "recent_apps", "notifications", "quick_settings"));
        add(a, "read_aloud", "Read the page on the screen aloud word for word, scrolling along. Starts once you finish; say nothing else in that turn. "
                + "Use it when the user wants the whole text read, not a summary.", "");
        return a;
    }
}

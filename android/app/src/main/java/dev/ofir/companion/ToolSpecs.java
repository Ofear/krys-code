package dev.ofir.companion;

import org.json.*;

/** What the model is told it can do with the phone, as {name, description, parameters}. */
public final class ToolSpecs {
    private static JSONObject p(String type, String about, String... options) throws JSONException {
        JSONObject o = new JSONObject().put("type", type).put("description", about);
        if (options.length > 0) o.put("enum", new JSONArray(java.util.Arrays.asList(options)));
        return o;
    }

    /** A question that is Krys' own to put. */
    static void ask(JSONArray a) throws JSONException { add(a, "ask_user", "Ask the user a yes-or-no question and wait for the answer. When to ask is your own judgment.", "question", "question", p("string", "The question, complete, in the user's language")); }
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

    /** What makes it a second self. The same as life.js and tools.js. */
    static void self(JSONArray a, boolean screen, boolean notices) throws JSONException {
        add(a, "note_promise", "Keep something the user said they would do for someone, or by some time. Use it whenever they say so, without being asked. You will have a draft or a reminder ready in time.", "what",
                "what", p("string", "What they promised, in a few words"), "to", p("string", "To whom, if anyone"), "due", p("string", "When, as local YYYY-MM-DDTHH:MM. Work out words like \"tomorrow\". Leave out if no time was given"));
        add(a, "note_decision", "Keep a decision the user made and why, so they can ask about it later. Use it whenever they settle something that matters and give a reason.", "what,why",
                "what", p("string", "What was decided"), "why", p("string", "Their reasons, in their own terms"), "instead", p("string", "What they decided against"));
        add(a, "decision_outcome", "Note how an earlier decision turned out.", "id,outcome", "id", p("string", "Id of the decision"), "outcome", p("string", "What happened"), "regret", p("boolean", "true if they would choose differently now"));
        add(a, "watch_for", "Keep an eye on something and tell the user when it happens, for example a price, a page or a reply. Give check to look every so often, or notification to wait for a notification on the phone.", "what,how",
                "what", p("string", "What to look for, complete enough to judge it later without this conversation"), "how", p("string", "check: look it up regularly. notification: a message or alert arriving on the phone", "check", "notification"),
                "every_minutes", p("integer", "How often to check, at least 15"), "app", p("string", "For notification: only from this app"), "words", p("string", "For notification: only when it contains this name or word"), "until", p("string", "When to stop, as local YYYY-MM-DDTHH:MM; two weeks if left out"));
        add(a, "do_tonight", "Put something on the list for the night, when the user wants it ready by morning: research, comparing, drafting, summing up. It can look things up and write, but not send or change anything.", "task", "task", p("string", "The whole task, complete without this conversation"));
        add(a, "done_with", "Finish or remove a promise, standing task, night task, routine, skill or decision.", "id", "id", p("string", "Its id"));
        add(a, "use_routine", "Get the steps of a routine the user taught you, then carry them out.", "name", "name", p("string", "Its name"));
        add(a, "ask_future_me", "For a big decision, or when the user asks for it: hear the user as they will be a year from now, built from their own past decisions and how those turned out. Pass on what it says.", "question", "question", p("string", "The decision, with everything relevant that was said"));
        add(a, "start_goal", "Take on something big that takes days: you then work on it by yourself, step by step, looking things up and preparing, and report back once a day. Use it when the user wants you to work towards something over time. Not for reminders or one-off questions.", "goal", "goal", p("string", "The whole goal, complete without this conversation"), "done_when", p("string", "How to tell that it is reached"), "by", p("string", "Until when, as YYYY-MM-DD, if they said"));
        add(a, "answer_goal", "The user has answered your question about a goal, or wants it paused, continued or done differently.", "id", "id", p("string", "Its id"), "answer", p("string", "What they said"), "pause", p("boolean", "true to pause it"));
        add(a, "note_aim", "Keep what matters most to the user in this time of their life, when they say so, such as finishing a project or being home for dinner. Used to tell them kindly when their days drift from it.", "what", "what", p("string", "What matters, in their words"));
        add(a, "answer_hint", "Only when the user has reacted to something you noticed or warned of by yourself: whether it was wanted.", "id,yes", "id", p("string", "Its id"), "yes", p("boolean", "true if they want it or thank you for it; then also do what you offered. false if not"));
        add(a, "change_routine", "Bring a routine up to date after its steps no longer fitted, for example because the app has changed. First finish the job another way and see that it worked; then give the complete new steps.", "name,steps,why", "name", p("string", "Its name"), "steps", p("string", "All the steps, numbered, as they work now"), "why", p("string", "What had changed, in a few words"));
        add(a, "note_slip", "Note that you could not do something the user wanted, or did it badly, so you can work on it later.", "what", "what", p("string", "What was wanted and what went wrong, in one sentence"));
        add(a, "use_idea", "Only when the user has answered one of your ideas for getting better: whether to use it.", "id,yes", "id", p("string", "Its id"), "yes", p("boolean", "true to use it, false to drop it"));
        add(a, "write_skill", "Keep a way of doing something as a skill of your own, so that you can do it again on any of the user's devices. Use it after you worked out how to do something that took several tries and is likely to come back, or when the user asks you to learn it. It is kept at once, and the user can see and forget it in the settings. To change a skill, write it again under the same name.", "name,when,steps",
                "name", p("string", "A short name"), "when", p("string", "When to use it, in one sentence"), "steps", p("string", "All the steps, numbered, complete without this conversation"),
                "script", p("string", "Optional, for the exact part such as counting, converting, sorting or putting text together: the body of an async JavaScript function. It gets input (a string) and krys.tool(name, arguments), which uses one of your other tools and gives back its text, asking the user exactly as it would from you. It returns the result. It runs in a worker of its own: it can use fetch for addresses that let any page read them (CORS), and it gets everything else through krys.tool"));
        add(a, "use_skill", "Use one of your own skills: get its steps, and run its script if it has one.", "name", "name", p("string", "Its name"), "input", p("string", "For a skill with a script: what to hand it"));
        add(a, "my_usage", "How much of the AI you used: tokens, context size, estimated cost, speed, per purpose, model and device, and which tools fail. For when the user asks what you cost, how full your context is or how you are doing.", "", "days", p("integer", "How many days back, 1 to 35. 7 if left out"));
        add(a, "brief_me", "What to know before meeting or talking to someone: promises, facts, the last things said about them.", "person", "person", p("string", "Their name"));
        add(a, "find_time", "Agree on a time with someone who also has Krys, without either side seeing the other's calendar. open: give the user's free half-hour starts and get a code to send them. answer: the user pasted an opening code; give the user's free times and get a code to send back. finish: the user pasted the reply; get the times that suit both. Ask the user for their free times or read them from a connected calendar; never guess them.", "step",
                "step", p("string", "Which step", "open", "answer", "finish"), "times", p("array", "Free half-hour starts, local YYYY-MM-DDTHH:MM, at most 48. For open and answer").put("items", new JSONObject().put("type", "string")), "code", p("string", "The code that was pasted. For answer and finish"));
        add(a, "what_i_did", "List what you did on this device lately, with ids for undo.", "");
        add(a, "undo", "Take back something you did. Without an id, the last thing that can be taken back.", "", "id", p("string", "Its id"));
        add(a, "queue_task", "Put a request in the queue. You then do it by yourself when its turn comes and tell the user how it went. Use it when they say to do something afterwards, later or when you are done, when they give you several separate jobs at once (do the first now and queue the others), or when another device should do it once it is on.", "task",
                "task", p("string", "The whole request in plain words, with every detail needed; it knows nothing of this conversation"), "device", p("string", "Name of another of their devices, if it has to be done there. Leave out for this one"));
        add(a, "my_tasks", "See what is being done, what waits in the queue or for the user, and how earlier tasks ended; or take one off the list, or start one again.", "", "action", p("string", "Default list", "list", "remove", "again"), "id", p("string", "Its id, for remove and again"));
        if (screen) add(a, "teach_me", "Only when the user wants to show you how to do something. You then follow what they do until they tap the crystal, and keep the steps as a routine.", "name", "name", p("string", "A short name for the routine"));
        add(a, "hold_notifications", "Guard the user's attention: hold back notifications for a while, when they ask for quiet or focus. Calls and alarms always come through. Afterwards they are shown everything that was held." + (notices ? "" : " Notification access is off; tell them it is under Second self in the Krys app."), "minutes",
                "minutes", p("integer", "How long, up to 480; 0 to stop holding new ones"), "except", p("array", "Names or apps that still come through").put("items", new JSONObject().put("type", "string")));
        add(a, "held_notifications", "What has been held back so far.", "");
    }

    /** Standing permissions, and the user's other devices. */
    static void own(JSONArray a, boolean screen, String[] devices) throws JSONException {
        if (screen) add(a, "always_allow", "Only when the user says you may always do something without asking, or to stop asking about it. The app shows them exactly what they would allow. Paying, deleting, installing, publishing and passwords can never be allowed for good.",
                "action", "action", p("string", "everything: when they want you to work on your own from now on and ask only about what matters. send: sending messages in one app. save: saving in one app", "send", "save", "everything"), "app", p("string", "Which app"));
        add(a, "show_user", "Show the user a picture or a video: from the web, or this phone's screen. For a well-known place, person, animal or thing, give just its name as the source, and its picture is found for you. Use it whenever they ask to see something, such as a place, a person, a product or a clip. For the web, first search, then give an address you really found: a direct picture or video file, a YouTube link, or a page whose main picture fits. Never invent one. For a screenshot of another device, use use_device and ask it to show its screen.", "source",
                "source", p("string", "The name of a well-known thing, an https address, or the word screen for a screenshot of this phone"), "title", p("string", "A short caption"));
        if (devices.length > 0) add(a, "use_device", "Do something on another of the user's own devices: " + String.join(", ", devices) + ". The Krys there sees its screen, uses its apps and reports back.",
                "device,task", "device", p("string", "Which one", devices), "task", p("string", "The whole request in plain words, with every detail needed; it knows nothing of this conversation"));
    }

    /** What was on the user's screens before. */
    static void screens(JSONArray a) throws JSONException {
        add(a, "search_screen_memory", "Search the words that were on the user's screens, on any device, in the past. For \"what was that page\", \"where did I see\", \"what did I do on Tuesday\". Give several phrasings, in English and Hebrew where they could differ. Leave the words out to go through a stretch of time.", "",
                "queries", p("array", "Two to five short searches").put("items", new JSONObject().put("type", "string")), "after", p("string", "Only from this local time: YYYY-MM-DD or YYYY-MM-DDTHH:MM"), "before", p("string", "Only before this local time"));
        add(a, "forget_screens", "Erase what was remembered from the screens, on all devices. Only when the user asks.", "", "minutes", p("integer", "How far back from now. Leave out to erase everything"));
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
        add(a, "calendar_event", "Put an event into the user's calendar. Without calendar access it opens the event filled in, to be saved on the screen.", "title,start", "title", p("string", "Title"),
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
        add(a, "scroll", "Scroll to find what is not in view. You are told when there is nothing further that way.", "direction", "direction", p("string", "Which way to look. left and right are for rows of cards, tabs and wide tables", "down", "up", "left", "right"),
                "until", p("string", "Words to look for: it keeps scrolling that way until they appear or it reaches the end"), "id", p("integer", "The number of something inside the row or list to scroll. Needed for left and right in a row; otherwise the main part of the screen scrolls"));
        add(a, "press", "Press a system button.", "button", "button", p("string", "Which one", "back", "home", "recent_apps", "notifications", "quick_settings"));
        add(a, "read_aloud", "Read the page on the screen aloud word for word, scrolling along. Starts once you finish; say nothing else in that turn. "
                + "Use it when the user wants the whole text read, not a summary.", "");
        return a;
    }
}

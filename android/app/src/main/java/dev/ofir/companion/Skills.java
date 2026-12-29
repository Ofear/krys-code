package dev.ofir.companion;

import java.util.*;
import org.json.*;

/** Skills: what Krys taught itself. A skill is data, not code of the app: a name, when to use it, the steps, and sometimes a small script for the exact part.
 *  It is kept in the shared mind, so every device has it, an update of the app leaves it alone, and whichever AI model does the thinking can use it. The user sees each one and says yes before it is kept. The same as skills.js. */
final class Skills {
    static final int MOST = 40, STEPS = 2000, SCRIPT = 3000, CALLS = 30;
    static final Set<String> NAMES = new HashSet<>(Arrays.asList("write_skill", "use_skill"));
    /** What a script may not reach through krys.tool: the user's screen, which needs eyes, and what changes Krys itself. */
    static final Set<String> NOT_FROM_SCRIPT = new HashSet<>(Arrays.asList("see_screen", "click", "drag", "type_text", "press_keys", "scroll", "tap", "tap_at", "press", "read_screen", "write_skill", "use_skill", "always_allow", "use_idea", "teach_me", "undo"));

    /** One of Krys' other tools, through the same rules as always. */
    interface Door { String tool(String name, JSONObject args) throws Exception; /** The user stopped the work. */ boolean stopped(); }
    /** The closed box a script runs in. */
    interface Box { String run(String code, String input, Door door) throws Exception; }
    interface Host {
        boolean confirm(String question);
        /** Null where scripts can't run. */
        Box box();
        String tool(String name, JSONObject args) throws Exception;
        boolean stopped();
    }

    /** What the AI gave under that name; nothing, when it gave none or an empty value. */
    private static String text(JSONObject a, String key) { return a.isNull(key) ? "" : a.optString(key); }
    private static String cut(String s, int n) { s = s == null ? "" : s.trim(); return s.length() > n ? s.substring(0, n) : s; }
    private static JSONObject named(Mind mind, String name) { for (JSONObject x : mind.items("skill")) if (x.optString("name").equalsIgnoreCase(name)) return x; return null; }
    static JSONObject find(Mind mind, String name) {
        String w = name == null ? "" : name.trim().toLowerCase(Locale.ROOT);
        JSONObject x = named(mind, w);
        if (x != null || w.isEmpty()) return x;
        for (JSONObject s : mind.items("skill")) { String n = s.optString("name").toLowerCase(Locale.ROOT); if (n.contains(w) || w.contains(n)) return s; }
        return null;
    }
    private static String names(Mind mind) { List<String> l = new ArrayList<>(); for (JSONObject x : mind.items("skill")) l.add(x.optString("name")); return l.isEmpty() ? "none" : String.join(", ", l); }

    static String run(String name, JSONObject a, Mind mind, String me, final Host host) throws Exception {
        return name.equals("write_skill") ? write(a, mind, me, host) : use(a, mind, host);
    }

    private static String write(JSONObject a, Mind mind, String me, Host host) throws Exception {
        String n = cut(text(a, "name"), 40), when = cut(text(a, "when"), 200), steps = text(a, "steps").trim(), code = text(a, "script").trim();
        if (n.isEmpty() || when.isEmpty() || steps.length() < 10) return "NOT kept: give a name, when to use it, and all the steps.";
        if (steps.length() > STEPS) return "NOT kept: the steps are too long for the user to check: " + steps.length() + " characters, and " + STEPS + " is the most. Make them shorter, or make two skills.";
        if (code.length() > SCRIPT) return "NOT kept: the script is too long for the user to check: " + code.length() + " characters, and " + SCRIPT + " is the most.";
        JSONObject old = named(mind, n);
        if (old == null && mind.items("skill").size() >= MOST) return "NOT kept: there are " + MOST + " skills already. Ask the user which one to forget.";
        if (old != null && old.optString("steps").equals(steps) && old.optString("script").equals(code) && old.optString("when").equals(when)) return "NOT kept again: that skill is already kept, just like this.";
        String show = (old != null ? "Change my skill" : "Keep this as a skill of mine") + "?\n“" + n + "”: " + when + "\n\n" + steps + (code.isEmpty() ? "" : "\n\nIts script, which runs in a closed box with no internet and no files:\n" + code);
        if (!host.confirm(show)) return "The user said no.";
        if (old != null) mind.change(old.optString("id"), "when", when, "steps", steps, "script", code, "was", old.optString("steps"), "fixed", System.currentTimeMillis());
        else mind.keep("skill", new JSONObject().put("name", n).put("when", when).put("steps", steps).put("script", code).put("by", "krys").put("dev", me));
        return (old != null ? "The skill is up to date" : "Kept as a skill") + ", on all the user's devices. It is under Getting better in the settings, where they can forget it.";
    }

    private static String use(JSONObject a, Mind mind, final Host host) {
        JSONObject x = find(mind, text(a, "name"));
        if (x == null) return "There is no skill by that name. Skills: " + names(mind);
        String title = x.optString("name"), steps = x.optString("steps"), code = x.optString("script");
        String rest = "Your own skill “" + title + "”. Follow it, adapting to what is asked now. Steps that send, pay or delete still ask the user. If a step no longer fits, find the new way, check that it worked, and write the skill again.\n" + steps;
        if (code.isEmpty()) return rest;
        Box box = host.box();
        if (box == null) return "This skill has a script, and scripts can't run here. Do its part yourself.\n" + rest;
        final int[] calls = {0};
        Door door = new Door() { public boolean stopped() { return host.stopped(); } public String tool(String n, JSONObject args) throws Exception {
            if (NOT_FROM_SCRIPT.contains(n)) return "A script can't use " + n + ".";
            if (++calls[0] > CALLS) return "A script can use " + CALLS + " tools in one run, and that was reached.";
            String r = host.tool(n, args == null ? new JSONObject() : args); return r == null ? "" : r;
        } };
        String out;
        try { out = box.run(code, cut(text(a, "input"), 20000), door); }
        catch (Exception e) { return "It FAILED: the script of “" + title + "” stopped: " + cut(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage(), 300) + "\nDo its part yourself, and write the skill again if the script is wrong.\n" + steps; }
        if (out == null) out = "";
        return "What the script of “" + title + "” gave back:\n" + (out.length() > 12000 ? out.substring(0, 12000) + "\n(cut short)" : out) + "\n\nThe rest of the skill:\n" + steps;
    }

    /** What runs inside the worker, around the script: its result, a mistake in it and its calls for a tool all go to the page as messages. The same text as in skillbox.js. */
    static final String WORKER = "var waiting={},n=0;var krys={tool:function(name,a){return new Promise(function(r){var id=String(++n);waiting[id]=r;postMessage({call:id,name:String(name),args:JSON.stringify(a===undefined?{}:a)});});}};onmessage=function(e){var d=e.data;if(d.back){var r=waiting[d.back];delete waiting[d.back];if(r)r(d.text);return;}var f;try{f=new (Object.getPrototypeOf(async function(){}).constructor)('input','krys',d.code);}catch(x){postMessage({fail:String(x&&x.message||x)});return;}f(d.input,krys).then(function(v){var t;try{t=typeof v==='string'?v:v===undefined?'':JSON.stringify(v);}catch(x){postMessage({fail:String(x&&x.message||x)});return;}postMessage({done:t===undefined?'':t});},function(x){postMessage({fail:String(x&&x.message||x)});});};";
    /** What runs in the page: it starts the worker with the script and what it is handed, and passes messages on between the worker and the app. */
    static String wrap(String code, String input) {
        return "(function(){var w;try{w=new Worker(URL.createObjectURL(new Blob([" + JSONObject.quote(WORKER) + "],{type:'text/javascript'})));}catch(e){krysHost.fail('it could not be started here: '+(e&&e.message||e));return;}"
                + "window.__back=function(id,text){w.postMessage({back:id,text:text});};window.__stop=function(){w.terminate();};"
                + "w.onerror=function(e){krysHost.fail(String(e&&e.message||'it has a mistake in it.'));};"
                + "w.onmessage=function(e){var d=e.data;if(d.call)krysHost.call(d.call,d.name,d.args);else if('done' in d)krysHost.done(d.done);else krysHost.fail(d.fail);};"
                + "w.postMessage({code:" + JSONObject.quote(code) + ",input:" + JSONObject.quote(input) + "});})()";
    }

    /** What the AI should know about its skills. */
    static String prompt(Mind mind) {
        StringBuilder b = new StringBuilder("\nYou can teach yourself: when you worked out how to do something that took several tries and is likely to come back, or the user asks you to learn something, keep it with write_skill.");
        List<JSONObject> l = mind.items("skill"); Collections.sort(l, (p, q) -> Long.compare(p.optLong("at"), q.optLong("at")));
        if (!l.isEmpty()) b.append("\nSkills you wrote for yourself, and the user agreed to (use_skill gives the steps and runs the script):");
        for (JSONObject x : l) b.append("\n[").append(x.optString("id")).append("] ").append(x.optString("name")).append(": ").append(x.optString("when")).append(x.optString("script").isEmpty() ? "" : " (has a script)");
        return b.toString();
    }
}

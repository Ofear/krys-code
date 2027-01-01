package dev.ofir.companion;
import java.io.*; import org.json.*;
/** Lets a test drive the phone's own Mind and Sync, one command per line. */
public class SyncCli {
    public static void main(String[] a) throws Exception {
        Mind m = new Mind(null); Sync s = null; JSONObject g = null, seen = new JSONObject(); String t = null; History h = new History(); Links.Server sv = null; Links.Agent ag = null; java.util.List<Sync.Request> waiting = null; Reach reach = null; Seen sn = null;
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8")); PrintStream out = new PrintStream(System.out, true, "UTF-8");
        for (String l; (l = in.readLine()) != null; ) {
            JSONArray c = new JSONArray(l); Object r = null;
            try {
                switch (c.getString(0)) {
                    case "connect": s = new Sync(Sync.Link.from(Sync.connect(c.getString(1), c.getString(2), m, a[0]).json()), a[0]); break;
                    case "connectGoogle": Sync.tokens = new Sync.Tokens() { public String get(String x) { return a.length > 1 ? a[1] : "phone-token"; } public void drop(String x) { } }; t = "{\"account\":\"me@gmail.com\"}"; s = new Sync(Sync.Link.from(Sync.connect(t, c.getString(1), m, a[0]).json()), a[0]); break;
                    case "join": Sync.tokens = new Sync.Tokens() { public String get(String x) { return "phone-token"; } public void drop(String x) { } }; { final PrintStream o2 = out; final Object[] code = {null}; Sync.Link k = Sync.join("{\"account\":\"me@gmail.com\"}", "phone", m, a[0], c.optBoolean(1), 100, new Sync.Waiting() { public void code(String d) { System.err.println("CODE " + d); System.err.flush(); } public boolean stopped() { return false; } }); s = new Sync(Sync.Link.from(k.json()), a[0]); break; }
                    case "joins": { JSONArray o = new JSONArray(); waiting = s.joins(); for (Sync.Request x : waiting) o.put(x.name + " " + x.code); r = o; break; }
                    case "answer": s.answer(waiting.get(0), c.getBoolean(1)); break;
                    case "secrets": r = s.secrets(c.getJSONObject(1)); break;
                    case "run": r = s.run(m); break;
                    case "name": r = Mind.nameIn(c.getString(1)); break;
                    case "about": r = m.about(java.util.Arrays.asList(c.getString(1))).size(); break;
                    case "permit": { Permits.Scope p = Permits.step(c.getString(1), c.getString(2), c.getString(3), false); r = p == null ? "" : p.key + "|" + p.label + "|" + Permits.asked(p, c.getString(4)); break; }
                    case "reach": { final Sync s2 = s; final boolean on = c.getBoolean(1); final java.util.Set<String> did = new java.util.HashSet<>(); reach = new Reach(new Reach.Me() { public Sync sync() { return s2; } public String id() { return "ph"; } public String name() { return "phone"; } public boolean allowed() { return on; } int shots; public boolean canShow() { return true; } public String frame() { return "shot" + ++shots; } public void watched(String by) { System.err.println("WATCHED " + by); } public boolean firstTime(String x) { return did.add(x); }
                        public String work(final Reach.Task t) throws Exception { System.err.println("DID " + t.q() + "|" + t.said() + "|" + t.from()); t.status("Opening WhatsApp"); final java.util.concurrent.SynchronousQueue<Integer> q = new java.util.concurrent.SynchronousQueue<>(); if (t.q().contains("slow")) Thread.sleep(1500); t.ask("Tap Send?", "sending in WhatsApp", v -> { try { q.put(v); } catch (InterruptedException e) { } }); int v = q.take(); t.settled(); if (t.q().contains("screen")) t.pic("cGhvbmU="); if (v == 0) throw new Exception("the user said no."); return "Sent" + (v == 2 ? " for good" : ""); } }); reach.beat = 60; reach.pace = 120; reach.wait = 3000; reach.look(); final Reach rr = reach; if (on) { Thread z = new Thread(() -> { while (true) try { rr.look(); Thread.sleep(60); } catch (Exception e) { } }); z.setDaemon(true); z.start(); } break; }
                    case "sendquiet": case "send": { final boolean look = c.getString(0).equals("send"); final int v = c.getInt(3); final StringBuilder log = new StringBuilder(); r = reach.send(c.getString(1), c.getString(2), "said it", new Reach.Host() { public void status(String x) { log.append(x).append(';'); } public int confirm(String x, String al) { log.append(x).append('[').append(al).append("];"); return v; } public boolean stopped() { return false; } public void pic(String p) { log.append("PIC ").append(p); } public void viewable(Reach.Eye e) { if (e != null && look) e.start(j -> { synchronized (log) { log.append(j == null ? "OVER;" : "FRAME " + j + ";"); } }); } }) + " <" + log + ">"; break; }
                    case "hadd": h.add(java.util.Arrays.asList(new JSONObject().put("id", c.getString(1)).put("t", c.getLong(2)).put("d", "phone").put("q", c.getString(3)).put("a", c.getString(4))), 0); break;
                    case "hsync": r = s.history(h, seen, c.getLong(1)); break;
                    case "hwipe": h.wipe(c.getLong(1)); break;
                    case "hsize": r = h.size(); break;
                    case "hsearch": { java.util.List<String> q = new java.util.ArrayList<>(); JSONArray w = c.getJSONArray(1); for (int i = 0; i < w.length(); i++) q.add(w.getString(i)); JSONArray o = new JSONArray(); for (JSONObject x : h.search(q, 0, Long.MAX_VALUE, 6)) o.put(x.getString("id")); r = o; break; }
                    case "seen": { final Mind m2 = m; sn = new Seen(java.nio.file.Files.createTempDirectory("sn").toFile(), new byte[32], "p1", "phone", new Seen.Host() { public long now() { return System.currentTimeMillis(); } public int days() { return 90; } public java.util.List<String> list() { return new java.util.ArrayList<>(); } public java.util.List<JSONObject> cuts() { return m2.items("cut"); } }); break; }
                    case "sadd": r = sn.add(c.getString(1), "x", c.getString(2), c.getString(3)) != null; break;
                    case "ssync": s.screens(sn, c.getBoolean(1)); break;
                    case "sfind": { JSONArray o = new JSONArray(); for (JSONObject x : sn.search(java.util.Arrays.asList(c.getString(1)), 0, Long.MAX_VALUE, 9)) o.put(x.optString("d") + ": " + x.optString("s")); r = o; break; }
                    case "server": { sv = new Links.Server("x", c.getString(1), c.optString(2), ""); sv.connect(); JSONArray o = new JSONArray(); for (Links.Tool x : sv.tools) o.put(x.raw + (x.reads ? "*" : "")); r = o; break; }
                    case "call": for (Links.Tool x : sv.tools) if (x.raw.equals(c.getString(1))) r = sv.call(x, c.getJSONObject(2), null); break;
                    case "agent": ag = new Links.Agent(c.getString(1), c.optString(2)); r = ag.ask(c.getString(3)); break;
                    case "revise": r = m.remember(c.getString(1), c.getString(2)); break;
                    case "add": m.add(c.getString(1), c.getString(2), "phone"); break;
                    case "remember": r = m.remember(c.getString(1)); break;
                    case "forget": r = m.forget(c.getString(1)); break;
                    case "new": m.newChat(); break;
                    case "set": m.set(c.getString(1), c.get(2), 0); break;
                    case "doc": r = new JSONObject(m.json()); break;
                    case "merge": m.merge(c.getJSONObject(1)); break;
                    case "reset": m = new Mind(null); break;
                    case "prompt": r = m.prompt("phone"); break;
                }
                out.println(new JSONObject().put("r", r == null ? JSONObject.NULL : r));
            } catch (Exception e) { out.println(new JSONObject().put("e", String.valueOf(e.getMessage()))); }
        }
    }
}

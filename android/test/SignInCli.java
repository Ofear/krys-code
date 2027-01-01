package dev.ofir.companion;

import java.net.*;
import java.util.*;
import org.json.*;

/** The phone's sign-in against the stand-in service of the computer's tests: java SignInCli url closed(true or false). One line for each step; the test reads them. */
public class SignInCli {
    public static void main(String[] a) throws Exception {
        boolean closed = a[1].equals("true"); Map<String, String> extra = new HashMap<>(); if (closed) extra.put("resource", "");
        JSONObject auth = SignIn.signIn(a[0], closed ? new JSONObject().put("id", "x.apps.googleusercontent.com").put("secret", "gs") : null, closed ? "mail" : "", extra, new SignIn.Browser() {
            public void open(final String u) { new Thread(() -> { try { ((HttpURLConnection) new URL(u).openConnection()).getResponseCode(); } catch (Exception e) { System.out.println("browser " + e); } }).start(); }
            public boolean stopped() { return false; }
        });
        Links l = new Links(); Links.Server s = new Links.Server("Mail", a[0], "", ""); s.service = "Mail"; s.auth = auth; l.add(s); int[] kept = {0}; l.saved = () -> kept[0]++; s.connect();
        Links again = Links.from(l.json()); System.out.println("kept " + again.servers.get(0).auth.optString("token").equals(auth.optString("token")) + " " + again.servers.get(0).service);
        Scanner in = new Scanner(System.in); System.out.println("ready");
        while (in.hasNextLine()) {
            String c = in.nextLine(); if (c.equals("quit")) return; Links.Tool t = null; for (Links.Tool x : s.tools) if (x.raw.equals(c)) t = x;
            try { System.out.println(s.call(t, new JSONObject().put("text", "hi"), q -> new JSONObject().put("action", "accept").put("content", PhoneAnswers.of(q))).getJSONArray("content").getJSONObject(0).getString("text") + " " + kept[0]); } catch (Exception e) { System.out.println("error " + e.getMessage() + " " + s.signin); }
        }
    }
    static final class PhoneAnswers { static JSONObject of(JSONObject q) throws JSONException { return new JSONObject().put("sure", true); } }
}

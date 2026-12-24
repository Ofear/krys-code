package dev.ofir.companion;

import java.math.BigInteger;
import java.security.*;
import java.util.*;
import java.util.regex.*;
import org.bouncycastle.crypto.ec.CustomNamedCurves;
import org.bouncycastle.math.ec.*;
import org.json.*;

/** Two people find a time without showing each other their calendars. Private set intersection on P-256, the same format as meet.js. */
public final class Meet {
    private static final ECCurve CURVE = CustomNamedCurves.getByName("secp256r1").getCurve();
    private static final BigInteger N = CURVE.getOrder();
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int SIZE = 33, MAX = 48;
    private static final Pattern CODE = Pattern.compile("(?i)krys-meet:([a-z0-9]{6,12}):([123]):([\\w-]+)(?::([\\w-]+))?~");
    public static final class Made { public String code; public JSONObject keep; }

    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); return s.toString(); }
    private static BigInteger scalar() { BigInteger k; do k = new BigInteger(256, RANDOM); while (k.signum() == 0 || k.compareTo(N) >= 0); return k; }
    /** A slot as a point nobody knows the logarithm of: the first hash that is a valid x coordinate. */
    private static ECPoint point(long slot, String salt) throws Exception {
        for (int i = 0; i < 256; i++) {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(("krys-meet-v1|" + salt + "|" + slot + "|" + i).getBytes("UTF-8")), p = new byte[SIZE];
            p[0] = 2; System.arraycopy(h, 0, p, 1, 32);
            try { return CURVE.decodePoint(p); } catch (IllegalArgumentException e) { /* not on the curve */ }
        }
        throw new Exception("no point");
    }
    private static String pack(List<ECPoint> l) { byte[] b = new byte[SIZE * l.size()]; for (int i = 0; i < l.size(); i++) System.arraycopy(l.get(i).normalize().getEncoded(true), 0, b, i * SIZE, SIZE); return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }
    private static List<ECPoint> unpack(String s) throws Exception {
        try {
            byte[] b = Base64.getUrlDecoder().decode(s);
            if (b.length == 0 || b.length % SIZE != 0 || b.length > SIZE * MAX) throw new IllegalArgumentException();
            List<ECPoint> l = new ArrayList<>();
            for (int i = 0; i < b.length; i += SIZE) l.add(CURVE.decodePoint(Arrays.copyOfRange(b, i, i + SIZE)));
            return l;
        } catch (IllegalArgumentException e) { throw new Exception("That code isn't complete. Copy all of it."); }
    }
    /** Half-hour starts, as UTC minutes, so time zones can't cause a mix-up. */
    private static List<Long> slots(List<Long> times) { TreeSet<Long> s = new TreeSet<>(); for (long t : times) s.add(Math.round(t / 18e5) * 30); List<Long> l = new ArrayList<>(s); return l.size() > MAX ? l.subList(0, MAX) : l; }
    private static String[] read(String code) throws Exception { Matcher m = CODE.matcher(code.replaceAll("\\s+", "")); if (!m.find()) throw new Exception("There is no Krys code in that text."); return new String[]{m.group(1), m.group(2), m.group(3), m.group(4)}; }
    public static String id(String code) throws Exception { return read(code)[0]; }

    public static Made start(List<Long> times) throws Exception {
        List<Long> s = slots(times);
        if (s.isEmpty()) throw new Exception("No free times were given.");
        byte[] r = new byte[5]; RANDOM.nextBytes(r);
        String id = hex(r); BigInteger k = scalar();
        List<ECPoint> l = new ArrayList<>();
        for (long x : s) l.add(point(x, id).multiply(k));
        Made m = new Made();
        m.code = "krys-meet:" + id + ":1:" + pack(l) + "~";
        m.keep = new JSONObject().put("id", id).put("k", k.toString(16)).put("s", new JSONArray(s));
        return m;
    }
    public static String answer(String code, List<Long> times) throws Exception {
        String[] c = read(code); List<Long> s = slots(times);
        if (!c[1].equals("1")) throw new Exception("That is not an opening code.");
        if (s.isEmpty()) throw new Exception("No free times were given.");
        BigInteger k = scalar();
        List<ECPoint> both = new ArrayList<>(), mine = new ArrayList<>();
        for (ECPoint p : unpack(c[2])) both.add(p.multiply(k));
        for (long x : s) mine.add(point(x, c[0]).multiply(k));
        Collections.shuffle(mine, RANDOM);
        return "krys-meet:" + c[0] + ":2:" + pack(both) + ":" + pack(mine) + "~";
    }
    /** The first person sees which of their own times fit both. */
    public static List<Long> finish(String code, JSONObject keep) throws Exception {
        String[] c = read(code);
        if (!c[1].equals("2") || c[3] == null || !c[0].equals(keep.optString("id"))) throw new Exception("That code answers a different question.");
        BigInteger k = new BigInteger(keep.getString("k"), 16);
        Set<String> theirs = new HashSet<>();
        for (ECPoint p : unpack(c[3])) theirs.add(hex(p.multiply(k).normalize().getEncoded(true)));
        List<ECPoint> mine = unpack(c[2]);
        JSONArray s = keep.getJSONArray("s");
        if (mine.size() != s.length()) throw new Exception("That code isn't complete. Copy all of it.");
        List<Long> out = new ArrayList<>();
        for (int i = 0; i < mine.size(); i++) if (theirs.contains(hex(mine.get(i).normalize().getEncoded(true)))) out.add(s.getLong(i) * 60000);
        return out;
    }
}

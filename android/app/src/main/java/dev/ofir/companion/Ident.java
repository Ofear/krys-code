package dev.ofir.companion;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.*;
import java.util.Base64;
import org.json.JSONObject;

/** A key of its own for each device, so that a request says which of the user's devices it really came from. The shared key keeps things private; this one says who. The same as ident.js. */
public final class Ident {
    private Ident() { }
    /** A new pair: { public, secret }, both as base64. */
    public static String[] make() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC"); g.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair k = g.generateKeyPair(); return new String[] { Base64.getEncoder().encodeToString(k.getPublic().getEncoded()), Base64.getEncoder().encodeToString(k.getPrivate().getEncoded()) };
    }
    public static String sign(String key, String text) throws GeneralSecurityException {
        Signature s = Signature.getInstance("SHA256withECDSA"); s.initSign(KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(key))));
        s.update(text.getBytes(StandardCharsets.UTF_8)); return Base64.getEncoder().encodeToString(s.sign());
    }
    public static boolean verify(String pub, String text, String sig) {
        try {
            Signature s = Signature.getInstance("SHA256withECDSA"); s.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(pub))));
            s.update(text.getBytes(StandardCharsets.UTF_8)); return s.verify(Base64.getDecoder().decode(sig));
        } catch (GeneralSecurityException | IllegalArgumentException e) { return false; }
    }
    /** What a request, and its answer, are signed over. */
    public static String asked(JSONObject j) { return "ask\n" + j.optString("id") + "\n" + j.optString("to") + "\n" + j.optString("from") + "\n" + j.optLong("t") + "\n" + j.optString("q") + "\n" + j.optString("said"); }
    public static String answered(String id, String state, String text) { return "answer\n" + id + "\n" + state + "\n" + (text == null ? "" : text); }
}

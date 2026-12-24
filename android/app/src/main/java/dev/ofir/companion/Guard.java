package dev.ofir.companion;

import java.util.regex.Pattern;

/** Decides which actions need the user's yes. Kept in code so that no model, and no text on a screen, can talk it round. */
public final class Guard {
    private static final Pattern RISKY = Pattern.compile("(?iu)\\b(send|post|publish|tweet|pay|buy|purchase|order|check ?out|delete|remove|erase|clear|"
            + "discard|transfer|withdraw|confirm|submit|subscribe|install|uninstall|call|dial|book|reserve|donate|block|report|sign out|log out|"
            + "reset|accept|agree|allow|authori[sz]e|approve|grant|enable|disable)\\b"
            + "|שלח|שליח|פרסמ|פרסם|פרסום|תשלום|לתשלום|שלם|לשלם|קנה|קנייה|לקנות|רכיש|הזמנ|הזמן|מחק|מחיק|הסר|העבר|אישור|אשר|לאשר|התקן|התקש|חייג|הירש|התנתק|אפס|אפשר גישה|חסום|מסכים");
    private static final Pattern GUARDED = Pattern.compile("(?i)bank|wallet|\\.pay|pay\\.|paypal|paybox|payment|leumi|hapoalim|bnhp|discount|mizrahi|"
            + "isracard|max\\.|cal\\.|revolut|crypto|coinbase|binance|authenticator|password|bitwarden|\\.settings|packageinstaller|permissioncontroller|vending");
    private static final Pattern SEARCH = Pattern.compile("(?iu)search|find|url|address bar|web address|חיפוש|חפש");

    /** Long labels are usually titles or messages, so only their beginning counts. */
    public static boolean risky(String label) { return RISKY.matcher(label.length() <= 80 ? label : label.substring(0, 40)).find(); }
    /** Banking, payment, password, store and system-settings apps: every tap there is confirmed. */
    public static boolean guarded(String app) { return GUARDED.matcher(app).find(); }
    public static boolean searchBox(String label) { return SEARCH.matcher(label).find(); }
    public static boolean link(String url) { return url.matches("(?i)(https?|mailto|tel|sms|smsto|geo|market):\\S+"); }
}

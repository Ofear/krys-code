package dev.ofir.companion;

import android.Manifest;
import android.content.*;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.CalendarContract;

/** Puts an event into the user's own calendar. */
final class Agenda {
    private static final int MAY_WRITE = 500; // CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR
    private static boolean may(Context c, String p) { return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    /** The calendar's name, or "" when there is no access or no calendar to write to. */
    static String save(Context c, String title, String place, long from, long to) {
        if (!may(c, Manifest.permission.READ_CALENDAR) || !may(c, Manifest.permission.WRITE_CALENDAR)) return "";
        String[] want = {CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME};
        String which = CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL + ">=" + MAY_WRITE + " AND " + CalendarContract.Calendars.VISIBLE + "=1";
        try (Cursor q = c.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, want, which, null, CalendarContract.Calendars.IS_PRIMARY + " DESC, " + CalendarContract.Calendars._ID)) {
            if (q == null || !q.moveToFirst()) return "";
            ContentValues v = new ContentValues();
            v.put(CalendarContract.Events.CALENDAR_ID, q.getLong(0));
            v.put(CalendarContract.Events.TITLE, title);
            v.put(CalendarContract.Events.EVENT_LOCATION, place);
            v.put(CalendarContract.Events.DTSTART, from);
            v.put(CalendarContract.Events.DTEND, to);
            v.put(CalendarContract.Events.EVENT_TIMEZONE, java.util.TimeZone.getDefault().getID());
            return c.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, v) == null ? "" : q.getString(1);
        }
    }
}

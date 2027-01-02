package com.sunocall.app;

import android.content.Context;
import android.database.Cursor;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import java.util.*;

/** The names and numbers in the phone's contacts, read fresh each time the app opens. */
final class People {
    static final class One { String name, number; int rank; boolean star; }
    static List<One> read(Context c) {
        Map<String, One> by = new LinkedHashMap<>();
        String[] want = {Phone.CONTACT_ID, Phone.DISPLAY_NAME_PRIMARY, Phone.NUMBER, Phone.NORMALIZED_NUMBER, Phone.TYPE, Phone.IS_SUPER_PRIMARY, Phone.IS_PRIMARY, Phone.STARRED};
        try (Cursor q = c.getContentResolver().query(Phone.CONTENT_URI, want, null, null, null)) {
            while (q != null && q.moveToNext()) {
                One o = new One(); o.name = q.getString(1); o.number = q.getString(2);
                if (o.name == null || o.number == null || o.name.trim().isEmpty() || o.number.trim().isEmpty()) continue;
                o.star = q.getInt(7) > 0;
                // of several numbers: the one chosen as default, then the mobile, then the first
                o.rank = q.getInt(5) > 0 ? 3 : q.getInt(6) > 0 ? 2 : q.getInt(4) == Phone.TYPE_MOBILE ? 1 : 0;
                One had = by.get(q.getString(0));
                if (had == null || o.rank > had.rank) by.put(q.getString(0), o);
            }
        }
        Map<String, One> no = new LinkedHashMap<>();         // the same person saved twice (phone and SIM)
        for (One o : by.values()) { String d = o.number.replaceAll("\\D", ""); no.putIfAbsent(o.name.trim().toLowerCase(Locale.ROOT) + "|" + d.substring(Math.max(0, d.length() - 9)), o); }
        List<One> all = new ArrayList<>(no.values()); all.sort((a, b) -> Boolean.compare(b.star, a.star)); return all;
    }
}

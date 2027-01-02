package com.sunocall.update;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.util.Log;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/**
 * Brings the installed Suno Call to the new version. The new app file is put together on the phone from the installed
 * one and the few new pieces in this app, checked against the released file, and handed to Android to install over it.
 */
public class MainActivity extends Activity {
    static final String APP = "com.sunocall.app", TAG = "SunoUpdate";
    private static MainActivity self;
    private TextView say;
    private Button go;
    private boolean busy, asked;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); self = this;
        LinearLayout page = new LinearLayout(this); page.setOrientation(LinearLayout.VERTICAL); page.setGravity(Gravity.CENTER); page.setBackgroundColor(Color.BLACK);
        int d = (int) (20 * getResources().getDisplayMetrics().density); page.setPadding(d, 3 * d, d, 3 * d);
        say = new TextView(this); say.setTextColor(Color.WHITE); say.setTextSize(26); say.setGravity(Gravity.CENTER); say.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        page.addView(say, new LinearLayout.LayoutParams(-1, 0, 1));
        go = new Button(this); go.setAllCaps(false); go.setTextSize(28); go.setTextColor(Color.BLACK); go.setMinHeight(6 * d);
        GradientDrawable g = new GradientDrawable(); g.setColor(Color.rgb(255, 214, 0)); g.setCornerRadius(d); go.setBackground(g);
        page.addView(go, new LinearLayout.LayoutParams(-1, -2));
        setContentView(page);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        look();
    }
    @Override protected void onDestroy() { if (self == this) self = null; super.onDestroy(); }
    @Override protected void onResume() { super.onResume(); if (asked && !busy) { asked = false; start(true); } }

    private void tell(String s) { Log.i(TAG, s); say.setText(s); }
    private void button(String s, Runnable r) { go.setText(s); go.setEnabled(true); go.setVisibility(View.VISIBLE); go.setOnClickListener(v -> r.run()); }
    /** The version that the plan makes. */
    private long version() { try (DataInputStream d = new DataInputStream(getAssets().open("plan.bin"))) { return d.readInt(); } catch (IOException e) { return Long.MAX_VALUE; } }
    private PackageInfo app() { try { return getPackageManager().getPackageInfo(APP, 0); } catch (PackageManager.NameNotFoundException e) { return null; } }

    private void look() {
        PackageInfo p = app();
        if (p == null) { go.setVisibility(View.GONE); tell("Is phone mein Suno Call nahi mili."); return; }
        if (p.getLongVersionCode() >= version()) { done(); return; }
        tell("Suno Call ab shor mein behtar sunegi, aur sirf 4 second sunegi. Internet ki zaroorat nahi."); button("Update karein", () -> start(false));
    }
    private void done() {
        tell("Ho gaya. Suno Call nayi ho gayi. Pehle Suno Call kholein, phir yeh chhoti app delete kar dein.");
        button("Yeh chhoti app delete karein", () -> startActivity(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + getPackageName()))));
    }
    /** back: returned from the permission screen. Newer Android may leave it at "Ask every time"; its installer then asks by itself. */
    private void start(boolean back) {
        if (busy) return;
        if (!back && !getPackageManager().canRequestPackageInstalls()) {
            asked = true; tell("Always allow, ya Allow from this source dabayein, phir wapas aayein.");
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); return;
        }
        PackageInfo p = app(); if (p == null) { look(); return; }
        busy = true; go.setEnabled(false); tell("File ban rahi hai. Thora intezar karein.");
        new Thread(() -> {
            String why = null;
            try { make(p.applicationInfo.sourceDir); }
            catch (Missing e) { Log.e(TAG, "missing", e); why = "Is phone mein Suno Call ka version mukhtalif hai. Update is tareeqe se nahi lag sakti."; }
            catch (Exception e) { Log.e(TAG, "make", e); why = getFilesDir().getUsableSpace() < 900_000_000L ? "Phone mein jagah kam hai. Kareeb aik GB khali karein, phir dobara dabayein." : "Masla hua. Dobara dabayein."; }
            String w = why; if (w != null) runOnUiThread(() -> { busy = false; tell(w); button("Dobara koshish karein", () -> start(false)); });
        }).start();
    }

    static final class Missing extends IOException { Missing(String s) { super(s); } }
    private static int u2(byte[] b, int i) { return b[i] & 255 | (b[i + 1] & 255) << 8; }
    private static long u4(byte[] b, int i) { return u2(b, i) | (long) u2(b, i + 2) << 16; }

    /** Where each entry of the installed file begins, and its size, by name and checksum. */
    private static Map<String, long[]> entries(RandomAccessFile f) throws IOException {
        byte[] t = new byte[(int) Math.min(70000, f.length())]; f.seek(f.length() - t.length); f.readFully(t);
        int e = t.length - 22; while (e >= 0 && u4(t, e) != 0x06054b50L) e--;
        if (e < 0) throw new Missing("no contents list");
        byte[] c = new byte[(int) u4(t, e + 12)]; f.seek(u4(t, e + 16)); f.readFully(c);
        Map<String, long[]> m = new HashMap<>();
        for (int p = 0; p + 46 <= c.length && u4(c, p) == 0x02014b50L; p += 46 + u2(c, p + 28) + u2(c, p + 30) + u2(c, p + 32))
            m.put(new String(c, p + 46, u2(c, p + 28), StandardCharsets.UTF_8) + " " + u2(c, p + 10) + " " + u4(c, p + 16) + " " + u4(c, p + 20), new long[]{u4(c, p + 42), u4(c, p + 20)});
        return m;
    }

    private void make(String old) throws Exception {
        PackageInstaller in = getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo s : in.getMySessions()) try { in.abandonSession(s.getSessionId()); } catch (RuntimeException e) { /* already gone */ }
        PackageInstaller.SessionParams how = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        how.setAppPackageName(APP);
        try (RandomAccessFile f = new RandomAccessFile(old, "r"); DataInputStream plan = new DataInputStream(new BufferedInputStream(getAssets().open("plan.bin"))); InputStream news = new BufferedInputStream(getAssets().open("new.bin"))) {
            plan.readInt(); long size = plan.readLong(), sent = 0; byte[] want = new byte[32]; plan.readFully(want); int n = plan.readInt();
            Map<String, long[]> has = entries(f);
            how.setSize(size); int id = in.createSession(how);
            try (PackageInstaller.Session s = in.openSession(id)) {
                MessageDigest sum = MessageDigest.getInstance("SHA-256"); byte[] b = new byte[1 << 18]; int told = 0;
                try (OutputStream out = s.openWrite("base.apk", 0, size)) {
                    for (int i = 0; i < n; i++) {
                        String name = plan.readUTF(); long left = plan.readLong(); boolean copy = !name.isEmpty();
                        if (copy) {
                            long[] at = has.get(name); if (at == null) throw new Missing(name);
                            byte[] h = new byte[30]; f.seek(at[0]); f.readFully(h); f.seek(at[0] + 30 + u2(h, 26) + u2(h, 28));
                        }
                        while (left > 0) {
                            int k = (int) Math.min(left, b.length); k = copy ? f.read(b, 0, k) : news.read(b, 0, k); if (k <= 0) throw new EOFException(name);
                            out.write(b, 0, k); sum.update(b, 0, k); left -= k; sent += k;
                        }
                        int pc = (int) (sent * 4 / size) * 25; if (pc > told && pc < 100) { told = pc; runOnUiThread(() -> tell(pc + " percent ho gaya.")); }
                    }
                    s.fsync(out);
                }
                if (sent != size || !MessageDigest.isEqual(want, sum.digest())) throw new Missing("the result is not the released file");
                Log.i(TAG, "file made and checked, " + size);
                s.commit(PendingIntent.getBroadcast(this, 1, new Intent(this, Answer.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE).getIntentSender());
            } catch (Exception e) { try { in.abandonSession(id); } catch (RuntimeException x) { /* already gone */ } throw e; }
        }
    }

    static void answered(Intent i) { MainActivity a = self; if (a != null) a.runOnUiThread(() -> a.answer(i)); }
    private void answer(Intent i) {
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, 99); Log.i(TAG, "installer " + s + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { tell("Ab Update dabayein."); startActivity(i.getParcelableExtra(Intent.EXTRA_INTENT)); return; }
        busy = false;
        if (s == PackageInstaller.STATUS_SUCCESS) { done(); return; }
        tell(s == PackageInstaller.STATUS_FAILURE_ABORTED ? "Update nahi dabaya gaya. Dobara dabayein." : s == PackageInstaller.STATUS_FAILURE_STORAGE ? "Phone mein jagah kam hai. Kareeb aik GB khali karein, phir dobara dabayein." : "Phone ne update nahi lagayi. Dobara dabayein.");
        button("Dobara koshish karein", () -> start(false));
    }
}

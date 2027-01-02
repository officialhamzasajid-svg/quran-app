package com.sunocall.app;

import android.Manifest;
import android.app.Activity;
import android.app.role.RoleManager;
import android.content.*;
import android.content.pm.*;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.speech.tts.*;
import android.telecom.TelecomManager;
import android.util.Log;
import android.view.*;
import android.widget.*;
import java.io.File;
import java.util.*;
import java.util.concurrent.*;

/**
 * Opens with the microphone on: "Call Hamza Sajid". Sure of the name: it says the name and calls.
 * Not sure: it asks which one. The app has no internet permission, so nothing can leave the phone.
 */
public class MainActivity extends Activity {
    private static final String TAG = "SunoCall";
    private static final String[] NEED = {Manifest.permission.RECORD_AUDIO, Manifest.permission.READ_CONTACTS, Manifest.permission.CALL_PHONE};
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService work = Executors.newSingleThreadExecutor(), brain = Executors.newSingleThreadExecutor();
    private LinearLayout page, list; private TextView text; private Button again, teller, side, copy;
    private TextToSpeech voice; private boolean voiceOk; private Runnable after; private AudioTrack track;
    private Ear ear; private int turn; private boolean front, asked, placing; private File test, reply;  // sound files in place of the microphone, debug build only

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        page = new LinearLayout(this); page.setOrientation(LinearLayout.VERTICAL); page.setBackgroundColor(Color.BLACK);
        int p = dp(20);
        page.setOnApplyWindowInsetsListener((v, i) -> { android.graphics.Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()); v.setPadding(p + s.left, p + s.top, p + s.right, p + s.bottom); return WindowInsets.CONSUMED; });
        ScrollView sc = new ScrollView(this); sc.setFillViewport(true);
        LinearLayout in = new LinearLayout(this); in.setOrientation(LinearLayout.VERTICAL); in.setGravity(Gravity.CENTER_VERTICAL);
        text = new TextView(this); text.setTextColor(Color.WHITE); text.setTextSize(34); text.setGravity(Gravity.CENTER); text.setPadding(0, dp(16), 0, dp(16));
        list = new LinearLayout(this); list.setOrientation(LinearLayout.VERTICAL);
        in.addView(text); in.addView(list); sc.addView(in);
        page.addView(sc, new LinearLayout.LayoutParams(-1, 0, 1));
        side = button("Side button se kholna: chalu karein", Color.rgb(255, 214, 0)); side.setTextSize(20); side.setMinHeight(dp(72)); page.addView(side); side.setOnClickListener(v -> startActivity(new Intent(this, Setup.class)));
        teller = button("", Color.LTGRAY); teller.setTextSize(20); teller.setMinHeight(dp(72)); page.addView(teller); teller.setOnClickListener(v -> tell());
        copy = button("Naamon ki list copy karein", Color.LTGRAY); copy.setTextSize(20); copy.setMinHeight(dp(72)); page.addView(copy); copy.setOnClickListener(v -> copyNames());
        again = button("Dobara bolein", Color.WHITE); again.setMinHeight(dp(110)); page.addView(again);
        setContentView(page);
        voice = new TextToSpeech(this, s -> ui.post(() -> {
            voiceOk = s == TextToSpeech.SUCCESS; if (!voiceOk) return;
            voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                public void onStart(String id) { }
                public void onDone(String id) { ui.post(() -> spoken()); }
                public void onError(String id) { ui.post(() -> spoken()); }
            });
        }));
        brain.execute(() -> { try { long t = SystemClock.elapsedRealtime(); Model.get(this); Log.i(TAG, "model loaded in " + (SystemClock.elapsedRealtime() - t) + " ms"); } catch (Throwable e) { Log.e(TAG, "model", e); } });  // ready by the time the name is said
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); }
    @Override protected void onResume() {
        super.onResume(); front = true; placing = false; tellerText();
        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0; String t = debug ? getIntent().getStringExtra("test") : null;
        test = t == null ? null : new File(getFilesDir(), t); t = debug ? getIntent().getStringExtra("reply") : null; reply = t == null ? null : new File(getFilesDir(), t);
        if (Intent.ACTION_ASSIST.equals(getIntent().getAction())) {
            Log.i(TAG, "opened by the side button"); Setup.came(this);
            if (debug && new File(getFilesDir(), "side.pcm").exists()) test = new File(getFilesDir(), "side.pcm");
        }
        copy.setVisibility(allowed() && !getPreferences(0).getBoolean("copied", false) ? View.VISIBLE : View.GONE);
        side.setVisibility(Setup.ready(this) ? View.GONE : View.VISIBLE);
        begin();
    }
    private void begin() {
        if (allowed()) { VoiceJob.ask(this); if (Setup.first(this)) startActivity(new Intent(this, Setup.class)); else listen(null); }
        else if (!asked) { asked = true; requestPermissions(NEED, 1); }
        else needs();
    }
    @Override protected void onPause() { super.onPause(); front = false; if (!placing) halt(); }   // the name is still being said while the call starts
    @Override protected void onDestroy() { super.onDestroy(); quiet(); voice.shutdown(); work.shutdown(); brain.shutdown(); }
    @Override public void onRequestPermissionsResult(int c, String[] n, int[] g) { if (front && allowed()) begin(); else if (front) needs(); }
    private boolean allowed() { for (String s : NEED) if (checkSelfPermission(s) != PackageManager.PERMISSION_GRANTED) return false; return true; }
    private void needs() {
        show("App ko microphone, contacts aur phone ki ijazat chahiye");
        again.setText("Ijazat dein");
        again.setOnClickListener(v -> {
            boolean ask = false; for (String s : NEED) ask |= shouldShowRequestPermissionRationale(s);
            if (ask) requestPermissions(NEED, 1); else startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        });
    }
    /** Stops listening, speaking and any call that is about to start. */
    private void halt() { turn++; after = null; ui.removeCallbacksAndMessages(null); if (ear != null) ear.stop(); ear = null; if (voiceOk) voice.stop(); quiet(); }
    private void quiet() { if (track != null) { track.release(); track = null; } }

    /* ---- listening ---- */
    private void listen(List<People.One> few) {
        if (ear != null) ear.stop();
        Clips.busy(this); int me = ++turn; Ear mine = ear = new Ear();
        if (few == null) { list.removeAllViews(); long ms = getPreferences(0).getLong("took", 0); show("Naam ya number bolein\n\nCall Hamza" + (ms > 0 ? String.format(Locale.US, "\n\nPichli dafa %.1f second lage", ms / 1000f) : "")); }
        again.setText("Dobara bolein"); again.setOnClickListener(v -> { halt(); listen(null); });
        File from = few != null ? reply : test; if (few != null) reply = null; else test = null;
        work.execute(() -> {
            try {
                long t0 = SystemClock.elapsedRealtime(); List<People.One> who = few != null ? few : People.read(this);
                File crowd = new File(getFilesDir(), "crowd.txt");   // the phone test's made-up names, debug build only
                if (few == null && (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0 && crowd.exists()) for (String n : java.nio.file.Files.readAllLines(crowd.toPath())) { People.One o = new People.One(); o.name = n; o.number = "03110000000"; who.add(o); }
                Log.i(TAG, who.size() + " names read in " + (SystemClock.elapsedRealtime() - t0) + " ms");
                List<String> names = new ArrayList<>(); for (People.One o : who) names.add(o.name);
                Future<Matcher.Names> tree = ready(names, few != null);
                Matcher.Result r = mine.listen(from, () -> ui.post(() -> { if (me == turn) buzz(40); }), brain, x -> {
                    try {
                        Model m = Model.get(this); long t1 = SystemClock.elapsedRealtime(); float[][] l = m.run(x); long t2 = SystemClock.elapsedRealtime();
                        Matcher.Result f = m.matcher.find(l, tree.get(), few != null);
                        Log.i(TAG, "sound " + x.length / 16 + " ms, model " + (t2 - t1) + ", names " + names.size() + " in " + (SystemClock.elapsedRealtime() - t2) + " ms");
                        return f;
                    } catch (Exception e) { throw new RuntimeException(e); }
                }, f -> clear(f, few != null) ? !goesOn(names, f.best.get(0).index) : f.spotted() ? !goesOn(names, f.spot) : few == null && f.isNumber() && f.whole(), f -> few == null && !f.clear() && !f.spotted() && f.begun(), () -> { try { Model.get(this).drop(); } catch (Exception e) { /* not loaded */ } });
                if (r == null) { ui.post(() -> { if (me == turn) { ear = null; if (few == null) silent(); } }); return; }
                spokenAt = mine.ended;
                ui.post(() -> { if (me == turn) { ear = null; decide(r, who, few != null); } });
            } catch (Throwable e) {
                Log.e(TAG, "listen", e);
                ui.post(() -> { if (me == turn) { ear = null; show("mic".equals(e.getMessage()) ? "Mic nahi khul saka. Shayad koi aur app istemal kar rahi hai" : "Kuch ghalat ho gaya. Dobara bolein"); own("mic".equals(e.getMessage()) ? "mic" : "wrong", null); } });
            }
        });
    }
    private static final ExecutorService aside = Executors.newSingleThreadExecutor();
    private static List<String> known; private static Future<Matcher.Names> knownTree;
    /** Hundreds of names take a moment to prepare: done while the speaker is talking, and kept while the app lives. */
    private Future<Matcher.Names> ready(List<String> names, boolean few) {
        Context c = getApplicationContext();
        Callable<Matcher.Names> make = () -> {
            long t = SystemClock.elapsedRealtime(); Spell s = Clips.spell(c); List<String> said = new ArrayList<>(); for (String n : names) said.add(s.of(n));
            Matcher.Names tree = new Matcher.Names(names, said); long t1 = SystemClock.elapsedRealtime(); tree.warm();
            Log.i(TAG, names.size() + " names prepared in " + (t1 - t) + " ms, warm in " + (SystemClock.elapsedRealtime() - t1)); return tree;
        };
        if (few) return aside.submit(make);
        synchronized (MainActivity.class) { if (!names.equals(known)) { known = new ArrayList<>(names); knownTree = aside.submit(make); } return knownTree; }
    }
    private volatile long spokenAt;
    private static boolean clear(Matcher.Result r, boolean few) { return !r.best.isEmpty() && (few ? r.cost <= 1.1 && r.margin > .5 : r.clear()); }
    /** "Bilal", when there is a "Bilal Ahmed" too: the rest may still be coming. */
    private static boolean goesOn(List<String> names, int i) { String a = names.get(i).trim().toLowerCase(Locale.ROOT) + " "; for (String n : names) if (n.trim().toLowerCase(Locale.ROOT).startsWith(a)) return true; return false; }
    private void silent() { show("Kuch sunai nahi diya"); own("silent", null); }
    private void decide(Matcher.Result r, List<People.One> who, boolean few) {
        if (who.isEmpty() && !r.isNumber()) { show("Contacts mein koi number nahi"); own("nobody", null); return; }
        if (!few && !clear(r, false) && r.isNumber()) { number(r); return; }
        if (!clear(r, few) && r.spotted()) { call(who.get(r.spot), few); return; }   // picked out of other talk: the name is said first
        if (!clear(r, few) && r.maybe().isEmpty()) {              // not a name from the contacts, or not speech
            show("Samajh nahi aaya. Button daba kar phir se bolein"); own("again", null); return;   // in a noisy place it would be wrong to say that the name is not there
        }
        if (clear(r, few)) { call(who.get(r.best.get(0).index), few || r.margin > 3); return; }
        List<People.One> some = new ArrayList<>(); for (int i : r.maybe()) some.add(who.get(i));
        ask(some);
    }
    private void ask(List<People.One> some) {
        show("Kis ko call karoon?"); list.removeAllViews(); StringBuilder s = new StringBuilder("Kis ko? ");
        for (int i = 0; i < some.size(); i++) {
            People.One o = some.get(i); boolean twin = false; for (People.One q : some) twin |= q != o && q.name.equalsIgnoreCase(o.name);
            String n = twin ? o.name + ", " + o.number : o.name;
            Button b = button(n, Color.WHITE); b.setOnClickListener(v -> { halt(); spokenAt = SystemClock.elapsedRealtime(); call(o, true); }); list.addView(b);
            s.append(i > 0 ? ", ya " : "").append(n);
        }
        List<short[]> l = new ArrayList<>(); l.add(Clips.own(this, "which"));
        for (int i = 0; i < some.size(); i++) { short[] x = Clips.name(this, some.get(i).name); if (x == null) { l = null; break; } if (i > 0) l.add(Clips.own(this, "or")); l.add(x); }
        if (l == null) say(s.toString(), () -> listen(some)); else play(Clips.join(l), () -> listen(some));
    }

    /* ---- calling ---- */
    /** now: no doubt about the name, so the call starts at once and the name is said meanwhile. Else the name first, with time to stop. */
    private void call(People.One o, boolean now) {
        list.removeAllViews(); show("Calling\n\n" + o.name); buzz(80);
        again.setText("Rokein"); again.setOnClickListener(v -> { halt(); show("Call rok di"); again.setText("Dobara bolein"); again.setOnClickListener(w -> listen(null)); });
        if (now) { if (place(o)) name(o.name, this::finish); }
        else name(o.name, () -> { if (front && place(o)) finish(); });   // done: when the call ends, the microphone does not open again
    }
    /** A number that was said: one wrong digit reaches a stranger, so it is read back first, with time to stop. */
    private void number(Matcher.Result r) {
        String d = r.digits, g = d.matches("0\\d{10}") ? d.substring(0, 4) + " " + d.substring(4, 7) + " " + d.substring(7) : d.replaceAll("(\\+?\\d{3})(?=\\d{2})", "$1 ");
        list.removeAllViews();
        if (r.odd()) { show("Number poora nahi laga\n\n" + g + "\n\nButton daba kar phir se bolein"); own("part", null); return; }
        People.One o = new People.One(); o.name = g; o.number = d; o.rank = -1;
        show("Is number par call\n\n" + g); buzz(80);
        again.setText("Rokein"); again.setOnClickListener(v -> { halt(); show("Call rok di"); again.setText("Dobara bolein"); again.setOnClickListener(w -> listen(null)); });
        again.performAccessibilityAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null);   // a double tap anywhere stops it
        int me = turn; play(Clips.digits(this, g), () -> ui.postDelayed(() -> { if (me == turn && front && place(o)) { list.removeAllViews(); show("Calling\n\n" + g); finish(); } }, 1500));
    }
    private boolean place(People.One o) {
        long ms = SystemClock.elapsedRealtime() - spokenAt; Log.i(TAG, "calling, " + ms + " ms after the last word");
        if (o.rank >= 0) getPreferences(0).edit().putLong("took", ms).apply();
        try { placing = true; getSystemService(TelecomManager.class).placeCall(Uri.fromParts("tel", o.number, null), new Bundle()); return true; }
        catch (RuntimeException e) { placing = false; Log.e(TAG, "call", e); show("Call nahi lag saki"); own("failed", null); return false; }
    }

    /* ---- saying who calls ---- */
    private void tellerText() {
        teller.setText(Caller.on(this) ? "Call aane par naam bolna: on. Band karein" : "Call aane par naam bolna: off. Chalu karein");
    }
    private void tell() {
        halt(); again.setText("Naam bolein");
        boolean on = Caller.on(this); Caller.set(this, !on);
        RoleManager r = getSystemService(RoleManager.class);
        if (!on && !r.isRoleHeld(RoleManager.ROLE_CALL_SCREENING)) {
            if (!r.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING)) { show("Is phone mein yeh feature nahi chal sakta"); return; }
            startActivityForResult(r.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING), 2); return;
        }
        tellerText(); show(on ? "Band ho gaya" : "Chalu ho gaya. Ab call aane par naam bola jayega");
    }

    /** Only the names, without numbers, for the owner to paste where they choose. */
    private void copyNames() {
        halt(); StringBuilder s = new StringBuilder(); int n = 0;
        for (People.One o : People.read(this)) { s.append(o.name.trim()).append('\n'); n++; }
        getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Naam", s));
        getPreferences(0).edit().putBoolean("copied", true).apply(); copy.setVisibility(View.GONE);
        show(n + " naam copy ho gaye. Ab jahan bhejne hain wahan paste karein"); page.announceForAccessibility(text.getText());
    }

    /* ---- voice, touch, look ---- */
    private void own(String n, Runnable then) { play(Clips.own(this, n), then); }
    private void name(String n, Runnable then) { short[] s = Clips.name(this, n); if (s == null) say(n, then); else play(s, then); }
    private void play(short[] s, Runnable then) {
        int me = turn; Runnable go = () -> { if (me == turn && then != null) then.run(); }; after = go; quiet(); Clips.busy(this);
        try { track = Clips.track(s, AudioAttributes.USAGE_ASSISTANT); track.play(); Log.i(TAG, "app's voice, " + Clips.ms(s) + " ms"); ui.postDelayed(() -> { if (after == go) { quiet(); spoken(); } }, Clips.ms(s) + 120); }
        catch (RuntimeException e) { Log.e(TAG, "sound", e); spoken(); }
    }
    /** The phone's own voice, for a name that is not ready yet. Speaks, then goes on. If there is no voice, or it hangs, it goes on all the same. */
    private void say(String s, Runnable then) {
        int me = turn; Runnable go = () -> { if (me == turn && then != null) then.run(); }; after = go;
        Bundle b = new Bundle();
        if (voiceOk) Caller.tongue(voice, s);
        if (voiceOk && voice.speak(s, TextToSpeech.QUEUE_FLUSH, b, "s" + me) == TextToSpeech.SUCCESS) ui.postDelayed(() -> { if (after == go) spoken(); }, 1500 + s.length() * 110L);
        else spoken();
    }
    private void spoken() { Runnable r = after; after = null; if (r != null) r.run(); }
    private void show(String s) { text.setText(s); }
    private void buzz(int ms) { Vibrator v = getSystemService(Vibrator.class); if (v != null) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)); }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private Button button(String s, int back) {
        Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextSize(28); b.setTextColor(Color.BLACK); b.setMinHeight(dp(88));
        GradientDrawable g = new GradientDrawable(); g.setColor(back); g.setCornerRadius(dp(18)); b.setBackground(g);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, -2); l.topMargin = dp(12); b.setLayoutParams(l); return b;
    }
}

package com.sunocall.app;

import android.app.Activity;
import android.app.role.RoleManager;
import android.content.*;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.*;
import android.os.*;
import android.provider.Settings;
import android.util.Log;
import android.view.*;
import android.view.accessibility.*;
import android.widget.*;

/** Two steps, each checked by the app itself: make it the phone's assistant, then hold the side button. */
public class Setup extends Activity {
    private static SharedPreferences kept(Context c) { return c.getSharedPreferences("side", 0); }
    private static boolean assistant(Context c) { return c.getSystemService(RoleManager.class).isRoleHeld(RoleManager.ROLE_ASSISTANT); }
    static boolean ready(Context c) { return assistant(c) && kept(c).getBoolean("came", false); }
    /** The side button has opened the app: nothing more to set. */
    static void came(Context c) { kept(c).edit().putBoolean("came", true).putBoolean("seen", true).apply(); }
    /** Shown by itself once, after the permissions. */
    static boolean first(Context c) { return !ready(c) && !kept(c).getBoolean("seen", false); }

    private TextView text; private Button go, power, later; private AudioTrack track; private boolean tried; private int shown;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); kept(this).edit().putBoolean("seen", true).apply();
        LinearLayout page = new LinearLayout(this); page.setOrientation(LinearLayout.VERTICAL); page.setBackgroundColor(Color.BLACK); int p = dp(20);
        page.setOnApplyWindowInsetsListener((v, i) -> { android.graphics.Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()); v.setPadding(p + s.left, p + s.top, p + s.right, p + s.bottom); return WindowInsets.CONSUMED; });
        ScrollView sc = new ScrollView(this); sc.setFillViewport(true); text = new TextView(this); text.setTextColor(Color.WHITE); text.setTextSize(25); text.setGravity(Gravity.CENTER_VERTICAL); sc.addView(text); page.addView(sc, new LinearLayout.LayoutParams(-1, 0, 1));
        text.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE);
        go = button(Color.rgb(255, 214, 0)); power = button(Color.WHITE); later = button(Color.LTGRAY); page.addView(go); page.addView(power); page.addView(later);
        power.setText("Side button ki setting kholein"); power.setOnClickListener(v -> power());
        later.setText("Baad mein"); later.setOnClickListener(v -> finish());
        setContentView(page);
    }
    @Override protected void onResume() { super.onResume(); look(); }
    @Override protected void onPause() { super.onPause(); quiet(); }

    private void look() {
        if (ready(this)) {
            if (shown == 3) return; shown = 3; power.setVisibility(View.GONE); later.setVisibility(View.GONE);
            say("Sab tayyar hai.\n\nAb jab chahein, side button dabaye rakhein aur naam bolein. Phone lock ho, tab bhi.", "done"); go.setText("Theek hai"); go.setOnClickListener(v -> finish());
        } else if (assistant(this)) {
            if (shown == 2) return; shown = 2; go.setVisibility(View.GONE); power.setVisibility(View.VISIBLE); later.setVisibility(View.VISIBLE);
            say("Doosra aur aakhri qadam.\n\nAb side button dabaye rakhein, jab tak app na khule.\n\nAgar band karne ka menu khul jaye, to us menu ko band karein aur neeche wala button dabayein. Wahan Press and hold power button mein Digital assistant chunein.", "step2");
        } else {
            shown = 1; go.setVisibility(View.VISIBLE); power.setVisibility(View.GONE); later.setVisibility(View.VISIBLE);
            say((tried ? "Suno Call abhi assistant nahi bani. Dobara koshish karein.\n\n" : "Pehla qadam.\n\n") + (Build.VERSION.SDK_INT >= 37    // there the list comes at once
                ? "1. Neeche Setting kholein dabayein.\n2. List mein Suno Call chunein.\n3. Change dabayein.\n4. Back kar ke yahan wapas aayein."
                : "1. Neeche Setting kholein dabayein.\n2. Default digital assistant app dabayein.\n3. List mein Suno Call chunein.\n4. OK dabayein.\n5. Back kar ke yahan wapas aayein."), tried ? "notyet" : "step1");
            go.setText("Setting kholein"); go.setOnClickListener(v -> { tried = true; open(Settings.ACTION_VOICE_INPUT_SETTINGS, Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS, Settings.ACTION_SETTINGS); });
        }
    }
    private void power() { open("android.settings.ACTION_POWER_MENU_SETTINGS", "android.settings.GESTURE_SETTINGS", Settings.ACTION_SETTINGS); }
    private void open(String... actions) {
        for (String a : actions) try { startActivity(new Intent(a)); Log.i("SunoCall", "setup: opened " + a); return; } catch (ActivityNotFoundException | SecurityException e) { /* this phone calls it something else */ }
    }
    /** TalkBack reads the text itself; without it, the app's voice speaks. */
    private void say(String s, String clip) {
        text.setText(s); quiet(); Log.i("SunoCall", "setup: " + clip);
        if (getSystemService(AccessibilityManager.class).isTouchExplorationEnabled()) return;
        short[] x = Clips.own(this, clip); if (x.length > 0) try { track = Clips.track(x, AudioAttributes.USAGE_ASSISTANT); track.play(); } catch (RuntimeException e) { Log.e("SunoCall", "sound", e); }
    }
    private void quiet() { if (track != null) { track.release(); track = null; } }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private Button button(int back) {
        Button b = new Button(this); b.setAllCaps(false); b.setTextSize(25); b.setTextColor(Color.BLACK); b.setMinHeight(dp(84)); GradientDrawable g = new GradientDrawable(); g.setColor(back); g.setCornerRadius(dp(18)); b.setBackground(g);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, -2); l.topMargin = dp(12); b.setLayoutParams(l); return b;
    }
}

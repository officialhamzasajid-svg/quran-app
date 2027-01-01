package com.sunocall.app;

import android.app.role.RoleManager;
import android.content.Context;
import android.database.Cursor;
import android.media.*;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.os.*;
import android.provider.ContactsContract.PhoneLookup;
import android.speech.tts.*;
import android.telecom.*;
import android.util.Log;
import java.util.*;

/**
 * Says who is calling, once, about a second after the phone starts to ring. Android tells this service of a call
 * before it rings, so the voice and the name are ready in time. Every call is let through untouched.
 */
public class Caller extends CallScreeningService {
    private static final String TAG = "SunoCall";
    static boolean on(Context c) { return c.getSharedPreferences("caller", 0).getBoolean("on", false) && c.getSystemService(RoleManager.class).isRoleHeld(RoleManager.ROLE_CALL_SCREENING); }
    static void set(Context c, boolean on) { c.getSharedPreferences("caller", 0).edit().putBoolean("on", on).apply(); }

    /** A voice that suits the writing of the name and needs no internet. */
    static void tongue(TextToSpeech v, String s) {
        boolean urdu = false; for (int i = 0; i < s.length(); i++) urdu |= s.charAt(i) >= 0x600 && s.charAt(i) <= 0x6ff;
        try { for (Locale l : urdu ? new Locale[]{new Locale("ur", "PK"), new Locale("ur", "IN")} : new Locale[]{new Locale("en", "IN"), Locale.US}) if (v.isLanguageAvailable(l) >= TextToSpeech.LANG_COUNTRY_AVAILABLE) { v.setLanguage(l); return; } }
        catch (RuntimeException e) { Log.w(TAG, "voice", e); }
    }

    private static Saying last;
    @Override public void onScreenCall(Call.Details d) {
        if (d.getCallDirection() != Call.Details.DIRECTION_INCOMING) return;
        respondToCall(d, new CallResponse.Builder().build());                     // let it ring
        Log.i(TAG, "caller: told of a call");
        if (!on(this)) return;
        Uri h = d.getHandle(); if (last != null) last.end();
        last = new Saying(getApplicationContext(), h == null ? null : h.getSchemeSpecificPart());
    }

    private static final class Saying {
        final Context c; final AudioManager am; final Handler ui = new Handler(Looper.getMainLooper()); final long born = SystemClock.elapsedRealtime();
        TextToSpeech voice; boolean ready, said, over; volatile String name; long rang; boolean tuned; LoudnessEnhancer more; PowerManager.WakeLock awake;
        Saying(Context c, String number) {
            this.c = c; am = c.getSystemService(AudioManager.class);
            awake = c.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sunocall:name"); awake.acquire(30000);
            new Thread(() -> name = find(number)).start();
            voice = new TextToSpeech(c, s -> ui.post(() -> ready = s == TextToSpeech.SUCCESS));
            voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                public void onStart(String id) { if ("caller".equals(id)) Log.i(TAG, "caller: voice started " + (SystemClock.elapsedRealtime() - rang) + " ms after the ring"); }
                public void onDone(String id) { if (!"caller".equals(id)) return; Log.i(TAG, "caller: said"); ui.post(Saying.this::end); }
                public void onError(String id) { Log.e(TAG, "caller: voice failed"); ui.post(Saying.this::end); }
            });
            ui.post(this::look);
        }
        private String find(String number) {
            if (number == null || number.isEmpty()) return "Unknown caller";
            try (Cursor q = c.getContentResolver().query(Uri.withAppendedPath(PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number)), new String[]{PhoneLookup.DISPLAY_NAME}, null, null, null)) {
                if (q != null && q.moveToFirst() && q.getString(0) != null) return q.getString(0);
            } catch (RuntimeException e) { Log.e(TAG, "caller", e); }
            return "Unknown number";
        }
        /** Waits for the ring, speaks once, and falls silent the moment the call is answered or stopped. */
        private void look() {
            if (over) return;
            long t = SystemClock.elapsedRealtime(); boolean ringing = am.getMode() == AudioManager.MODE_RINGTONE;
            if (ringing && rang == 0) rang = t;
            if (rang > 0 && !ringing || t - born > 20000) { end(); return; }
            if (!tuned && ready && name != null) {          // everything slow is done before the phone rings
                tuned = true; tongue(voice, name);
                // the sound of the ringtone: as loud as the phone rings, and on top of it
                voice.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                voice.playSilentUtterance(1, TextToSpeech.QUEUE_FLUSH, null);
                Log.i(TAG, "caller: ready after " + (t - born) + " ms, " + (rang > 0 ? "ringing for " + (t - rang) : "not ringing yet"));
            }
            if (tuned && rang > 0 && !said && t - rang >= 500) {
                if (am.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) { end(); return; }   // on silent, the name is not said either
                said = true;
                Bundle b = new Bundle(); b.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1f); louder(b);
                if (voice.speak(name, TextToSpeech.QUEUE_FLUSH, b, "caller") != TextToSpeech.SUCCESS) { Log.e(TAG, "caller: no voice"); end(); return; }
            }
            ui.postDelayed(this::look, 40);
        }
        /** Louder than the voice normally gets; not with anything in or on the ears. */
        private void louder(Bundle b) {
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) switch (d.getType()) {
                case AudioDeviceInfo.TYPE_WIRED_HEADSET: case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: case AudioDeviceInfo.TYPE_USB_HEADSET: case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
                case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: case AudioDeviceInfo.TYPE_BLE_HEADSET: case AudioDeviceInfo.TYPE_HEARING_AID: return;
                default:
            }
            try { int id = am.generateAudioSessionId(); more = new LoudnessEnhancer(id); more.setTargetGain(1000); more.setEnabled(true); b.putInt(TextToSpeech.Engine.KEY_PARAM_SESSION_ID, id); }
            catch (RuntimeException e) { Log.w(TAG, "louder", e); }
        }
        void end() {
            if (over) return; over = true; voice.stop(); voice.shutdown();
            if (more != null) more.release();
            if (awake.isHeld()) awake.release();
        }
    }
}

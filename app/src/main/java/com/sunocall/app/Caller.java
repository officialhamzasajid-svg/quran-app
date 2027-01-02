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
        AudioTrack track; short[] clip; TextToSpeech voice; boolean ready, said, over; volatile String name; long rang; boolean tuned; LoudnessEnhancer more; PowerManager.WakeLock awake;
        Saying(Context c, String number) {
            this.c = c; am = c.getSystemService(AudioManager.class);
            awake = c.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sunocall:name"); awake.acquire(30000);
            new Thread(() -> {
                String n = find(number); short[] s = n == null ? Clips.own(c, "unknown") : Clips.name(c, n);
                ui.post(() -> { if (over) return; name = n == null ? "Unknown number" : n; clip = s; if (s == null || s.length == 0) phone(); else track = Clips.track(s, AudioAttributes.USAGE_NOTIFICATION_RINGTONE); });
                if (s == null) VoiceJob.ask(c);
            }).start();
            ui.post(this::look);
        }
        /** This name has no sound of its own yet: the phone's voice says it. */
        private void phone() {
            clip = null;
            voice = new TextToSpeech(c, s -> ui.post(() -> ready = s == TextToSpeech.SUCCESS));
            voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                public void onStart(String id) { if ("caller".equals(id)) started("the phone's voice"); }
                public void onDone(String id) { if (!"caller".equals(id)) return; Log.i(TAG, "caller: said"); ui.post(Saying.this::end); }
                public void onError(String id) { Log.e(TAG, "caller: voice failed"); ui.post(Saying.this::end); }
            });
        }
        private void started(String by) { Log.i(TAG, "caller: voice started " + (SystemClock.elapsedRealtime() - rang) + " ms after the ring, " + by); }
        /** null: nobody from the contacts */
        private String find(String number) {
            if (number == null || number.isEmpty()) return null;
            try (Cursor q = c.getContentResolver().query(Uri.withAppendedPath(PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number)), new String[]{PhoneLookup.DISPLAY_NAME}, null, null, null)) {
                if (q != null && q.moveToFirst() && q.getString(0) != null) return q.getString(0);
            } catch (RuntimeException e) { Log.e(TAG, "caller", e); }
            return null;
        }
        /** Waits for the ring, says the name once, and falls silent the moment the call is answered or stopped. */
        private void look() {
            if (over) return;
            long t = SystemClock.elapsedRealtime(); boolean ringing = am.getMode() == AudioManager.MODE_RINGTONE;
            if (ringing && rang == 0) rang = t;
            if (rang > 0 && !ringing || t - born > 20000) { end(); return; }
            if (!tuned && (track != null || ready)) {        // everything slow is done before the phone rings
                tuned = true;
                // the sound of the ringtone: as loud as the phone rings, and on top of it
                if (track != null) louder(track.getAudioSessionId(), 300);
                else {
                    tongue(voice, name); voice.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                    voice.playSilentUtterance(1, TextToSpeech.QUEUE_FLUSH, null);
                }
                Log.i(TAG, "caller: ready after " + (t - born) + " ms, " + (rang > 0 ? "ringing for " + (t - rang) : "not ringing yet"));
            }
            if (tuned && rang > 0 && !said && t - rang >= 500) {
                if (am.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) { end(); return; }   // on silent, the name is not said either
                said = true;
                if (track != null) { track.setVolume(1f); track.play(); started("the app's voice"); ui.postDelayed(() -> { if (!over) { Log.i(TAG, "caller: said"); end(); } }, Clips.ms(clip) + 250); }
                else {
                    Bundle b = new Bundle(); b.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1f); int id = am.generateAudioSessionId(); if (louder(id, 1000)) b.putInt(TextToSpeech.Engine.KEY_PARAM_SESSION_ID, id);
                    if (voice.speak(name, TextToSpeech.QUEUE_FLUSH, b, "caller") != TextToSpeech.SUCCESS) { Log.e(TAG, "caller: no voice"); end(); return; }
                }
            }
            ui.postDelayed(this::look, 40);
        }
        /** Louder than a voice normally gets; not with anything in or on the ears. */
        private boolean louder(int id, int by) {
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) switch (d.getType()) {
                case AudioDeviceInfo.TYPE_WIRED_HEADSET: case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: case AudioDeviceInfo.TYPE_USB_HEADSET: case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
                case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: case AudioDeviceInfo.TYPE_BLE_HEADSET: case AudioDeviceInfo.TYPE_HEARING_AID: return false;
                default:
            }
            try { more = new LoudnessEnhancer(id); more.setTargetGain(by); more.setEnabled(true); return true; } catch (RuntimeException e) { Log.w(TAG, "louder", e); return false; }
        }
        void end() {
            if (over) return; over = true; if (voice != null) { voice.stop(); voice.shutdown(); }
            if (track != null) { try { track.stop(); } catch (IllegalStateException e) { /* never played */ } track.release(); }
            if (more != null) more.release();
            if (awake.isHeld()) awake.release();
        }
    }
}

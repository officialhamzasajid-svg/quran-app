package com.quranapp.tilawat;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.*;
import android.media.session.*;
import android.os.*;

/** Keeps the recitation going with the screen off, and puts its controls on the lock screen and headset. */
public class PlayService extends Service {
    private MediaSession session;
    private PowerManager.WakeLock wake;
    private boolean up, mic;
    private final Handler later = new Handler(Looper.getMainLooper());
    private final Runnable rest = () -> { up = mic = false; stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); };
    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { MainActivity.control("pause"); }
    };

    @Override public void onCreate() {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("play", "Tilawat", NotificationManager.IMPORTANCE_LOW));
        session = new MediaSession(this, "Quran");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { MainActivity.control("play"); }
            @Override public void onPause() { MainActivity.control("pause"); }
            @Override public void onStop() { MainActivity.control("pause"); }
            @Override public void onSkipToNext() { MainActivity.control("next"); }
            @Override public void onSkipToPrevious() { MainActivity.control("previous"); }
        });
        session.setActive(true);
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "quran:play");
        wake.setReferenceCounted(false);
        registerReceiver(unplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (i == null) { stopSelf(); return START_NOT_STICKY; }
        if (i.getAction() != null) { MainActivity.control(i.getAction()); return START_NOT_STICKY; }
        boolean playing = i.getBooleanExtra("playing", false);
        String title = i.getStringExtra("title"), by = i.getStringExtra("by");
        session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, title).putString(MediaMetadata.METADATA_KEY_ARTIST, by).build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1).build());
        Notification n = new Notification.Builder(this, "play").setSmallIcon(R.drawable.play).setContentTitle(title).setContentText(by)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
            .setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(playing)
            .addAction(button(R.drawable.previous, "Previous ayat", "previous"))
            .addAction(playing ? button(R.drawable.pause, "Pause", "pause") : button(R.drawable.play, "Play", "play"))
            .addAction(button(R.drawable.next, "Next ayat", "next"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2)).build();
        // Listening for "Suno Quran" with the screen off needs the microphone type, which Android only gives
        // while the app is on the screen. Once given it stays until the service rests.
        boolean listen = i.getBooleanExtra("mic", false);
        if (!up || listen != mic) {
            try { startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK | (listen ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0)); mic = listen; }
            catch (RuntimeException e) { startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); mic = false; }
            up = true;
        }
        else getSystemService(NotificationManager.class).notify(1, n);
        later.removeCallbacks(rest);
        if (playing) wake.acquire(6 * 3600_000L);
        else { wake.release(); later.postDelayed(rest, 15 * 60_000L); }
        return START_NOT_STICKY;
    }

    private Notification.Action button(int icon, String label, String what) {
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), label,
            PendingIntent.getService(this, icon, new Intent(this, PlayService.class).setAction(what), PendingIntent.FLAG_IMMUTABLE)).build();
    }
    @Override public void onTaskRemoved(Intent i) { MainActivity.control("pause"); rest.run(); }
    @Override public void onDestroy() { later.removeCallbacks(rest); wake.release(); session.release(); unregisterReceiver(unplugged); }
    @Override public IBinder onBind(Intent i) { return null; }
}

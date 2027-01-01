package com.quranapp.tilawat;

import android.annotation.SuppressLint;
import android.media.*;
import android.media.audiofx.AcousticEchoCanceler;
import android.util.Base64;
import java.util.function.Consumer;

/**
 * The microphone while the recitation plays, for the words "Suno Quran". The sound goes to the page and
 * nowhere else. This source has the phone's own playback taken out of it; the audio mode stays as
 * it is, so the recitation does not drop to call quality.
 */
final class Ear {
    private static final int RATE = 16000, STEP = 2560;      // 160 ms at a time
    private volatile boolean on;
    private AudioRecord mic;
    private AcousticEchoCanceler echo;

    boolean running() { return on; }

    @SuppressLint("MissingPermission")                       // the caller checks
    boolean start(Consumer<String> to) {
        if (on) return true;
        AudioRecord m = null;
        try {
            int least = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            m = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(least, STEP * 2 * 4));
            if (m.getState() != AudioRecord.STATE_INITIALIZED) { m.release(); return false; }
            if (AcousticEchoCanceler.isAvailable()) { echo = AcousticEchoCanceler.create(m.getAudioSessionId()); if (echo != null) echo.setEnabled(true); }
            m.startRecording();
            if (m.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) { close(m); return false; }
        } catch (RuntimeException e) { if (m != null) close(m); return false; }
        mic = m;
        on = true;
        AudioRecord from = m;
        AcousticEchoCanceler with = echo;
        new Thread(() -> {
            byte[] b = new byte[STEP * 2];
            while (on && mic == from) {
                int n = 0;
                while (n < b.length && on) { int r = from.read(b, n, b.length - n); if (r <= 0) { on = mic == from ? false : on; break; } n += r; }
                if (n == b.length && mic == from) to.accept(Base64.encodeToString(b, Base64.NO_WRAP));
            }
            if (with != null) with.release();
            try { from.stop(); } catch (IllegalStateException e) { /* already stopped */ }
            from.release();
        }, "ear").start();
        return true;
    }
    private void close(AudioRecord m) { if (echo != null) { echo.release(); echo = null; } m.release(); }
    void stop() { on = false; mic = null; echo = null; }
}

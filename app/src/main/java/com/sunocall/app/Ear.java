package com.sunocall.app;

import android.annotation.SuppressLint;
import android.media.*;
import android.media.audiofx.AcousticEchoCanceler;
import java.io.*;

/** Records until the speaker has finished. The sound stays in memory and is thrown away after use. */
final class Ear {
    static final int RATE = 16000, STEP = 320;               // 20 ms
    private volatile boolean stop;
    void stop() { stop = true; }

    /** What was said, or null: nothing was said in time, or stopped. `test` stands in for the microphone in debug builds. */
    @SuppressLint("MissingPermission")                       // the caller checks
    float[] listen(int waitMs, File test, Runnable open) throws IOException {
        AudioRecord mic = null; AcousticEchoCanceler echo = null; InputStream in = null;
        try {
            if (test != null) in = new BufferedInputStream(new FileInputStream(test));
            else {
                int least = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                mic = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(least, RATE));
                if (mic.getState() != AudioRecord.STATE_INITIALIZED) throw new IOException("mic");
                // TalkBack may be speaking when the app opens: take the phone's own sound out
                if (AcousticEchoCanceler.isAvailable() && (echo = AcousticEchoCanceler.create(mic.getAudioSessionId())) != null) echo.setEnabled(true);
                mic.startRecording();
                if (mic.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IOException("mic");
            }
            open.run();
            short[] all = new short[RATE * 15]; int n = 0, loud = 0, quiet = 0, begin = -1; double floor = -1; byte[] raw = new byte[STEP * 2];
            while (!stop && n + STEP <= all.length) {
                if (in != null) {
                    int got = 0; while (got < raw.length) { int r = in.read(raw, got, raw.length - got); if (r < 0) break; got += r; }
                    if (got < raw.length) break;
                    for (int i = 0; i < STEP; i++) all[n + i] = (short) (raw[2 * i] & 255 | raw[2 * i + 1] << 8);
                } else {
                    int got = 0; while (got < STEP && !stop) { int r = mic.read(all, n + got, STEP - got); if (r <= 0) throw new IOException("mic"); got += r; }
                }
                double e = 0; for (int i = n; i < n + STEP; i++) e += all[i] * (double) all[i];
                e = Math.sqrt(e / STEP); n += STEP;
                if (n <= STEP * 3) continue;                 // the click of the microphone opening
                floor = floor < 0 ? e : e < floor ? floor * .8 + e * .2 : floor * 1.004;
                floor = Math.min(floor, 1500);
                if (e > Math.max(floor * 3, 90)) { loud++; quiet = 0; } else { quiet++; if (begin < 0 && quiet > 8) loud = 0; }
                if (begin < 0 && loud >= 6) begin = Math.max(0, n - STEP * 30);
                if (begin < 0 && n > waitMs * (RATE / 1000)) return null;
                if (begin >= 0 && (quiet >= 35 || n - begin > RATE * 7)) break;  // 0.7 s of quiet
            }
            if (stop || begin < 0) return null;
            float[] x = new float[n - begin]; for (int i = 0; i < x.length; i++) x[i] = all[begin + i] / 32768f;
            return x;
        } finally {
            if (echo != null) echo.release();
            if (mic != null) { try { mic.stop(); } catch (IllegalStateException e) { /* never started */ } mic.release(); }
            if (in != null) in.close();
        }
    }
}

package com.sunocall.app;

import android.annotation.SuppressLint;
import android.media.*;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.SystemClock;
import android.util.Log;
import java.io.*;
import java.util.concurrent.*;
import java.util.function.*;

/**
 * Listens for four seconds and no longer, so that other people's talk is not taken in; only a number that has begun by then may be finished.
 * Records until the speaker has finished. After 0.2 s of quiet the name is already being worked out while the
 * microphone stays open; if it is clear, that is the end, and if the speaker goes on, it starts again. The sound stays in memory and is thrown away after use.
 */
final class Ear {
    static final int RATE = 16000, STEP = 320, OPEN = RATE * 4, LONG = RATE * 12;               // 20 ms
    private volatile boolean stop;
    void stop() { stop = true; }
    /** When the last word ended, by SystemClock.elapsedRealtime. */
    volatile long ended;

    /** Whoever holds the phone is louder than the people around: sound before and after that voice is left out. */
    private static final double FAR = .22;
    private static <T> Future<T> give(ExecutorService brain, Function<float[], T> think, short[] all, int from, int to) {
        int k = (to - from) / STEP; double[] e = new double[k + 1]; for (int i = 0; i < k; i++) { double s = 0; for (int j = 0; j < STEP; j++) { double v = all[from + i * STEP + j]; s += v * v; } e[i + 1] = e[i] + s / STEP; }
        int w = Math.min(8, k); double top = 0; for (int i = w; i <= k; i++) top = Math.max(top, e[i] - e[i - w]);
        int a = w, b = k; while (a < k && e[a] - e[a - w] < top * FAR * FAR) a++; while (b > a && e[b] - e[b - w] < top * FAR * FAR) b--;
        to = Math.min(to, from + (b + 8) * STEP); from = Math.max(from, from + (a - w - 15) * STEP);
        float[] x = new float[to - from]; for (int i = 0; i < x.length; i++) x[i] = all[from + i] / 32768f;
        return brain.submit(() -> think.apply(x));
    }

    /** wait: it is a number that may not be finished, so longer pauses are allowed. What was made of what was said, or null: nothing was said in time, or stopped. `test` stands in for the microphone in debug builds. */
    @SuppressLint("MissingPermission")                       // the caller checks
    <T> T listen(File test, Runnable open, ExecutorService brain, Function<float[], T> think, Predicate<T> sure, Predicate<T> wait, Runnable drop) throws Exception {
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
            short[] all = new short[RATE * 24]; int n = 0, loud = 0, quiet = 0, begin = -1; double floor = -1, near = 0; double[] last = new double[8]; byte[] raw = new byte[STEP * 2];
            Future<T> idea = null; int more = 0; boolean over = false, slow = false; long tick = SystemClock.elapsedRealtime();
            while (!stop && n + STEP <= all.length) {
                if (in != null) {
                    int got = 0; while (got < raw.length) { int r = in.read(raw, got, raw.length - got); if (r < 0) break; got += r; }
                    if (got < raw.length) break;
                    SystemClock.sleep(Math.max(0, (tick += 20) - SystemClock.elapsedRealtime()));  // as slowly as a microphone
                    for (int i = 0; i < STEP; i++) all[n + i] = (short) (raw[2 * i] & 255 | raw[2 * i + 1] << 8);
                } else {
                    int got = 0; while (got < STEP && !stop) { int r = mic.read(all, n + got, STEP - got); if (r <= 0) throw new IOException("mic"); got += r; }
                }
                double e = 0; for (int i = n; i < n + STEP; i++) e += all[i] * (double) all[i];
                e = Math.sqrt(e / STEP); n += STEP;
                if (n <= STEP * 3) continue;                 // the click of the microphone opening
                floor = floor < 0 ? e : e < floor ? floor * .8 + e * .2 : floor * 1.004;
                floor = Math.min(floor, 1500);
                last[n / STEP % 8] = e; double m = 0; for (double v : last) m += v / 8; near = Math.max(near, m);
                if (e > Math.max(Math.max(floor * 3, 90), begin < 0 ? 0 : near * FAR)) { loud++; quiet = 0; more++; ended = SystemClock.elapsedRealtime(); } else { quiet++; if (begin < 0 && quiet > 8) loud = 0; }
                if (begin < 0 && loud >= 6) begin = Math.max(0, n - STEP * 30);
                if (begin < 0 && n >= OPEN) { Log.i("SunoCall", "listened " + n / 16 + " ms, nothing said"); return null; }
                if (begin < 0) continue;
                if (!over && idea != null && more >= 3) { idea.cancel(false); drop.run(); idea = null; }   // not finished speaking after all
                if (idea == null && quiet >= 10) { idea = give(brain, think, all, begin, n); more = 0; }
                if (idea != null && quiet >= 12 && idea.isDone()) { T t = idea.get(); if (sure.test(t)) return t; }
                if (slow) { if (quiet >= 80 || n >= LONG) break; continue; }
                if (!over && (quiet >= 35 || n >= OPEN)) { over = true; Log.i("SunoCall", "listened " + n / 16 + " ms"); if (idea == null) { idea = give(brain, think, all, begin, n); more = 0; } }   // 0.7 s of quiet
                if (over && idea.isDone()) { T t = idea.get(); if (!wait.test(t)) return t; slow = true; over = false; }
            }
            if (stop || begin < 0) { if (idea != null) drop.run(); return null; }
            return (idea != null ? idea : give(brain, think, all, begin, n)).get();
        } finally {
            if (echo != null) echo.release();
            if (mic != null) { try { mic.stop(); } catch (IllegalStateException e) { /* never started */ } mic.release(); }
            if (in != null) in.close();
        }
    }
}

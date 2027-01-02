package com.sunocall.app;

import ai.onnxruntime.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;

/**
 * The app's own voice: Supertonic 3, voice F1, made deeper, denser and louder so that it stands out over a ringtone.
 * Takes about half a gigabyte of memory while it is open, so only VoiceJob uses it, in a process of its own. Plain Java.
 */
final class Speech implements AutoCloseable {
    static final int RATE = 22050;
    interface Files { ByteBuffer open(String name) throws Exception; }
    private static final int SR = 44100, CHUNK = 3072, STEPS = 10;
    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession length, text, vector, sound;
    private final short[] letters = new short[65536];
    private final float[] style = new float[50 * 256], pace = new float[8 * 16];

    Speech(Files f, int threads) throws Exception {
        f.open("letters.bin").order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(letters);
        FloatBuffer s = f.open("f1.bin").order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer(); s.get(style); s.get(pace);
        OrtSession.SessionOptions o = new OrtSession.SessionOptions(); o.setIntraOpNumThreads(threads);
        length = env.createSession(f.open("duration_predictor.onnx"), o); text = env.createSession(f.open("text_encoder.onnx"), o);
        vector = env.createSession(f.open("vector_estimator.onnx"), o); sound = env.createSession(f.open("vocoder.onnx"), o);
    }
    @Override public void close() throws OrtException { length.close(); text.close(); vector.close(); sound.close(); }

    private OnnxTensor floats(float[] a, long... d) throws OrtException { FloatBuffer b = ByteBuffer.allocateDirect(a.length * 4).order(ByteOrder.nativeOrder()).asFloatBuffer(); b.put(a).rewind(); return OnnxTensor.createTensor(env, b, d); }
    private static float[] ones(int n) { float[] a = new float[n]; Arrays.fill(a, 1); return a; }
    private static float[] out(OrtSession.Result r) { FloatBuffer b = ((OnnxTensor) r.get(0)).getFloatBuffer(); float[] a = new float[b.remaining()]; b.get(a); return a; }

    /** hindi: in Devanagari. A bare name gets a little room at its end, or its last sound is lost. */
    short[] say(String hindi, boolean name) throws OrtException {
        String t = Normalizer.normalize(hindi.trim(), Normalizer.Form.NFKD); if (!t.matches("(?s).*[।?!.]")) t += "।"; t = "<hi>" + t + "</hi>";
        int n = 0; long[] id = new long[t.length()]; for (char c : t.toCharArray()) if (letters[c] >= 0) id[n++] = letters[c];
        LongBuffer ids = ByteBuffer.allocateDirect(n * 8).order(ByteOrder.nativeOrder()).asLongBuffer(); ids.put(id, 0, n).rewind();
        try (OnnxTensor i = OnnxTensor.createTensor(env, ids, new long[]{1, n}); OnnxTensor mask = floats(ones(n), 1, 1, n); OnnxTensor st = floats(style, 1, 50, 256); OnnxTensor sp = floats(pace, 1, 8, 16)) {
            float sec; try (OrtSession.Result r = length.run(Map.of("text_ids", i, "style_dp", sp, "text_mask", mask))) { sec = out(r)[0]; }
            sec = name ? sec / 1.15f + .25f : sec / 1.22f + .1f;
            int len = ((int) (sec * SR) + CHUNK - 1) / CHUNK; Random dice = new Random(1); float[] z = new float[144 * len]; for (int k = 0; k < z.length; k++) z[k] = (float) dice.nextGaussian();
            try (OrtSession.Result e = text.run(Map.of("text_ids", i, "style_ttl", st, "text_mask", mask)); OnnxTensor lm = floats(ones(len), 1, 1, len); OnnxTensor all = floats(new float[]{STEPS}, 1)) {
                for (int k = 0; k < STEPS; k++) try (OnnxTensor x = floats(z, 1, 144, len); OnnxTensor now = floats(new float[]{k}, 1);
                    OrtSession.Result r = vector.run(Map.of("noisy_latent", x, "text_emb", (OnnxTensor) e.get(0), "style_ttl", st, "text_mask", mask, "latent_mask", lm, "current_step", now, "total_step", all))) { z = out(r); }
            }
            try (OnnxTensor x = floats(z, 1, 144, len); OrtSession.Result r = sound.run(Map.of("latent", x))) { return master(out(r)); }
        }
    }

    /* ---- deep, clear and loud ---- */
    private static void filter(double[] x, double b0, double b1, double b2, double a0, double a1, double a2) {
        double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (int i = 0; i < x.length; i++) { double v = x[i], o = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = o; x[i] = o; }
    }
    private static void high(double[] x, double f, double q) { double w = 2 * Math.PI * f / SR, c = Math.cos(w), a = Math.sin(w) / (2 * q); filter(x, (1 + c) / 2, -1 - c, (1 + c) / 2, 1 + a, -2 * c, 1 - a); }
    private static void peak(double[] x, double f, double q, double db) { double g = Math.pow(10, db / 40), w = 2 * Math.PI * f / SR, c = Math.cos(w), a = Math.sin(w) / (2 * q); filter(x, 1 + a * g, -2 * c, 1 - a * g, 1 + a / g, -2 * c, 1 - a / g); }
    /** How loud the spoken parts are. */
    private static double active(double[] x) {
        int n = x.length / 882; double[] e = new double[Math.max(n, 1)]; double top = 0;
        for (int i = 0; i < n; i++) { for (int j = 0; j < 882; j++) e[i] += x[i * 882 + j] * x[i * 882 + j]; e[i] /= 882; top = Math.max(top, e[i]); }
        double s = 0; int k = 0; for (double v : e) if (v > top * .01) { s += v; k++; } return k == 0 ? 1e-9 : Math.sqrt(s / k) + 1e-9;
    }
    private static short[] master(float[] raw) {
        double[] x = new double[(int) ((raw.length - 2) / .93)];
        for (int i = 0; i < x.length; i++) { double p = i * .93; int a = (int) p; x[i] = raw[a] + (raw[a + 1] - raw[a]) * (p - a); }
        high(x, 140, .7); peak(x, 230, 1, 3); peak(x, 2600, .9, 7); peak(x, 4200, 1.2, 4);
        double g = .1 / active(x), env = 0, up = Math.exp(-1 / (SR * .002)), down = Math.exp(-1 / (SR * .06));
        for (int i = 0; i < x.length; i++) { double v = x[i] * g, m = Math.abs(v), k = m > env ? up : down; env = k * env + (1 - k) * m; x[i] = env > .05 ? v * Math.pow(.05 / env, 5 / 6.) : v; }
        double d = .1 / active(x); double[] y = new double[x.length];
        for (int k = 0; k < 12; k++) { for (int i = 0; i < x.length; i++) y[i] = Math.tanh(x[i] * d); d *= .355 / active(y); }
        // half the rate, without the sounds above it folding back
        int T = 16; double[] h = new double[2 * T + 1]; double sum = 0;
        for (int i = -T; i <= T; i++) { h[i + T] = (i == 0 ? .47 : Math.sin(.47 * Math.PI * i) / (Math.PI * i)) * (.5 + .5 * Math.cos(Math.PI * i / (T + 1))); sum += h[i + T]; }
        double[] z = new double[y.length / 2]; double top = 1e-9;
        for (int i = 0; i < z.length; i++) { for (int j = -T; j <= T; j++) { int p = 2 * i + j; if (p >= 0 && p < y.length) z[i] += y[p] * h[j + T] / sum; } top = Math.max(top, Math.abs(z[i])); }
        int from = 0, to = z.length; while (from < to && Math.abs(z[from]) < top * .03) from++; while (to > from && Math.abs(z[to - 1]) < top * .02) to--;
        from = Math.max(0, from - RATE / 50); to = Math.min(z.length, to + RATE / 12);
        short[] r = new short[to - from]; int fade = RATE / 100;
        for (int i = 0; i < r.length; i++) r[i] = (short) (z[from + i] / top * 32000 * Math.min(1, Math.min(i, r.length - 1 - i) / (double) fade));
        return r;
    }
    static byte[] bytes(short[] s) { ByteBuffer b = ByteBuffer.allocate(s.length * 2).order(ByteOrder.LITTLE_ENDIAN); b.asShortBuffer().put(s); return b.array(); }
    /** The name of the file in which a spoken text is kept. Change the number when the voice changes. */
    static String file(String hindi) {
        try { StringBuilder o = new StringBuilder(); byte[] d = java.security.MessageDigest.getInstance("SHA-256").digest(("1 " + hindi).getBytes(StandardCharsets.UTF_8)); for (int i = 0; i < 10; i++) o.append(String.format(Locale.US, "%02x", d[i])); return o + ".pcm"; }
        catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}

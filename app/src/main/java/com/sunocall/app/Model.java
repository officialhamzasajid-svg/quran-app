package com.sunocall.app;

import ai.onnxruntime.*;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import java.io.*;
import java.nio.*;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** The speech model that lies inside the app. Loaded once and kept while the app lives. */
final class Model {
    private static Model one;
    static synchronized Model get(Context c) throws Exception { if (one == null) one = new Model(c.getApplicationContext()); return one; }
    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession session;
    final Matcher matcher;
    private Model(Context c) throws Exception {
        List<String> v = new ArrayList<>();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getAssets().open("vocab.txt"), StandardCharsets.UTF_8))) { for (String s; (s = r.readLine()) != null; ) v.add(s); }
        matcher = new Matcher(v);
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        o.setIntraOpNumThreads(4);
        try (AssetFileDescriptor f = c.getAssets().openFd("model.onnx"); FileInputStream in = new FileInputStream(f.getFileDescriptor())) {
            session = env.createSession(in.getChannel().map(FileChannel.MapMode.READ_ONLY, f.getStartOffset(), f.getLength()), o);
        }
    }
    private volatile OrtSession.RunOptions now;
    /** Gives up on what is being worked out. */
    void drop() { OrtSession.RunOptions r = now; if (r != null) try { r.setTerminate(true); } catch (Exception e) { /* just finished */ } }
    /** The first run is slow; this gets it over with before anything is said. */
    void warm() throws OrtException { float[] x = new float[RATE]; java.util.Random r = new java.util.Random(1); for (int i = 0; i < x.length; i++) x[i] = (float) r.nextGaussian(); run(x); }
    private static final int RATE = 16000;
    synchronized float[][] run(float[] x) throws OrtException {
        double m = 0, s = 0; for (float v : x) m += v; m /= x.length;
        for (float v : x) s += (v - m) * (v - m); s = Math.sqrt(s / x.length) + 1e-7;
        int pad = 4000; FloatBuffer b = ByteBuffer.allocateDirect((x.length + 2 * pad) * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
        for (int i = 0; i < x.length; i++) b.put(pad + i, (float) ((x[i] - m) / s));
        try (OnnxTensor t = OnnxTensor.createTensor(env, b, new long[]{1, x.length + 2 * pad}); OrtSession.RunOptions o = now = new OrtSession.RunOptions(); OrtSession.Result r = session.run(Map.of(session.getInputNames().iterator().next(), t), o)) {
            return ((float[][][]) r.get(0).getValue())[0];
        } finally { now = null; }
    }
}

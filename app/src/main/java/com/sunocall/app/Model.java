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
        OrtSession made = null;
        try { made = light(c); } catch (Exception e) { android.util.Log.w("SunoCall", "opening the model the long way", e); }
        session = made != null ? made : whole(c);
    }
    /** The prepared graph; its large weights stay where they are, in the installed app file (tools/graph.py). */
    private OrtSession light(Context c) throws Exception {
        File apk = new File(c.getPackageCodePath());
        if (!apk.getName().equals("base.apk")) return null;
        long start; byte[] g;
        try (AssetFileDescriptor f = c.getAssets().openFd("model.onnx")) { start = f.getStartOffset(); }
        try (AssetFileDescriptor f = c.getAssets().openFd("graph.onnx"); DataInputStream in = new DataInputStream(f.createInputStream())) { g = new byte[(int) f.getLength()]; in.readFully(g); }
        int n = 0;
        for (int i = 0; i + 12 <= g.length; i++) {           // 700 and nine digits: a place in model.onnx
            if (g[i] != '7' || g[i + 1] != '0' || g[i + 2] != '0') continue;
            long v = 0; int k = 3; for (; k < 12 && g[i + k] >= '0' && g[i + k] <= '9'; k++) v = v * 10 + g[i + k] - '0';
            if (k < 12) continue;
            byte[] to = String.format(Locale.US, "%012d", start + v).getBytes(StandardCharsets.US_ASCII); System.arraycopy(to, 0, g, i, 12); i += 11; n++;
        }
        if (n != 146) throw new IOException("places: " + n);
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        o.setIntraOpNumThreads(4); o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.NO_OPT);
        o.addConfigEntry("session.model_external_initializers_file_folder_path", apk.getParent());
        return env.createSession(g, o);
    }
    private OrtSession whole(Context c) throws Exception {
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        o.setIntraOpNumThreads(4);
        try (AssetFileDescriptor f = c.getAssets().openFd("model.onnx"); FileInputStream in = new FileInputStream(f.getFileDescriptor())) {
            return env.createSession(in.getChannel().map(FileChannel.MapMode.READ_ONLY, f.getStartOffset(), f.getLength()), o);
        }
    }
    private volatile OrtSession.RunOptions now;
    /** Gives up on what is being worked out. */
    void drop() { OrtSession.RunOptions r = now; if (r != null) try { r.setTerminate(true); } catch (Exception e) { /* just finished */ } }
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

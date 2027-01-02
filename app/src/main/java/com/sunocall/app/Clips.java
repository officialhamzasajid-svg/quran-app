package com.sunocall.app;

import android.content.Context;
import android.media.*;
import android.util.Log;
import java.io.*;
import java.nio.*;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** The spoken sounds: fixed sentences lie in the app, the contacts' names are made ahead by VoiceJob. */
final class Clips {
    private static Spell spell;
    static synchronized Spell spell(Context c) {
        if (spell == null) {
            List<String> l = new ArrayList<>();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getAssets().open("names.txt"), StandardCharsets.UTF_8))) { for (String s; (s = r.readLine()) != null; ) l.add(s); } catch (IOException e) { Log.e("SunoCall", "names", e); }
            spell = new Spell(l);
        }
        return spell;
    }
    static File dir(Context c) { File d = new File(c.getFilesDir(), "names"); d.mkdirs(); return d; }
    private static short[] pcm(byte[] b) { short[] s = new short[b.length / 2]; ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(s); return s; }
    /** One of the app's own sentences. */
    static short[] own(Context c, String n) {
        try (android.content.res.AssetFileDescriptor f = c.getAssets().openFd("say/" + n + ".pcm"); DataInputStream in = new DataInputStream(f.createInputStream())) { byte[] b = new byte[(int) f.getLength()]; in.readFully(b); return pcm(b); } catch (IOException e) { Log.e("SunoCall", "sentence " + n, e); return new short[0]; }
    }
    /** A phone number, digit by digit, with a breath between the groups. */
    static short[] digits(Context c, String groups) {
        List<short[]> l = new ArrayList<>(); int n = 0;
        for (char d : groups.toCharArray()) { short[] s = d == ' ' ? new short[Speech.RATE * 3 / 20] : own(c, d == '+' ? "plus" : "d" + d); l.add(s); n += s.length; }
        short[] r = new short[n]; n = 0; for (short[] s : l) { System.arraycopy(s, 0, r, n, s.length); n += s.length; } return r;
    }
    /** A contact's name, or null: not made yet, or nothing in it that can be said. */
    static short[] name(Context c, String name) {
        String h = spell(c).of(name); if (h.isEmpty()) return null;
        try { return pcm(Files.readAllBytes(new File(dir(c), Speech.file(h)).toPath())); } catch (IOException e) { return null; }
    }
    static short[] join(List<short[]> l) { int gap = Speech.RATE / 8, n = 0; for (short[] s : l) n += s.length + gap; short[] r = new short[n]; n = 0; for (short[] s : l) { System.arraycopy(s, 0, r, n, s.length); n += s.length + gap; } return r; }

    /** Plays from memory, at once. The one who asked stops and releases it. */
    static AudioTrack track(short[] s, int usage) {
        AudioTrack t = new AudioTrack.Builder().setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(Math.max(2, s.length * 2))
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(Speech.RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()).build();
        t.write(s, 0, s.length); return t;
    }
    static int ms(short[] s) { return s.length * 1000 / Speech.RATE; }

    /** While this is fresh, VoiceJob leaves the processor alone. */
    static void busy(Context c) { File f = new File(c.getFilesDir(), "busy"); try { if (!f.createNewFile()) f.setLastModified(System.currentTimeMillis()); } catch (IOException e) { /* only a courtesy */ } }
}

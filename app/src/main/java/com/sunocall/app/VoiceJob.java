package com.sunocall.app;

import android.Manifest;
import android.app.job.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.media.AudioManager;
import android.os.*;
import android.provider.ContactsContract;
import android.util.Log;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.util.*;

/** Makes the sound of every contact's name ahead of time, on the phone, in a process of its own that ends when it is done. */
public class VoiceJob extends JobService {
    private static final String TAG = "SunoCall";
    private static final java.util.concurrent.atomic.AtomicInteger at = new java.util.concurrent.atomic.AtomicInteger();
    private volatile boolean stop;
    /** Not at once: the app has just been opened to make a call, and needs the processor for that. */
    static void ask(Context c) { plan(c, false); }
    private static void plan(Context c, boolean wait) {
        JobInfo.Builder b = new JobInfo.Builder(wait ? 2 : 1, new ComponentName(c, VoiceJob.class)).setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_LINEAR);
        if (wait) b.addTriggerContentUri(new JobInfo.TriggerContentUri(ContactsContract.Contacts.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS)).setTriggerContentUpdateDelay(5000);   // when a contact is added or changed
        else b.setMinimumLatency(20000);
        JobScheduler s = c.getSystemService(JobScheduler.class); if (wait || s.getPendingJob(1) == null) s.schedule(b.build());
    }
    /** What is still to be made, and under which name it is kept. */
    static LinkedHashMap<String, String> missing(Context c, List<People.One> who) {
        LinkedHashMap<String, String> m = new LinkedHashMap<>(); Spell s = Clips.spell(c); Set<String> has = new HashSet<>(); String[] l = Clips.dir(c).list(); if (l != null) has.addAll(Arrays.asList(l));
        for (People.One o : who) { String h = s.of(o.name); if (!h.isEmpty() && !has.contains(Speech.file(h))) m.put(Speech.file(h), h); }
        return m;
    }
    @Override public boolean onStartJob(JobParameters p) {
        stop = false; at.incrementAndGet();
        new Thread(() -> {
            boolean again = false; try { synchronized (at) { again = work(); } } catch (Throwable e) { Log.e(TAG, "voice: names", e); again = !(e instanceof OutOfMemoryError); }
            if (!stop) { if (!again) plan(this, true); jobFinished(p, false); if (again) plan(this, false); }
            if (at.decrementAndGet() == 0) { SystemClock.sleep(1000); if (at.get() == 0) android.os.Process.killProcess(android.os.Process.myPid()); }   // gives the memory back
        }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { stop = true; return true; }

    private ByteBuffer open(String n) throws IOException {
        try (AssetFileDescriptor f = getAssets().openFd("voice/" + n); FileInputStream in = new FileInputStream(f.getFileDescriptor())) { return in.getChannel().map(FileChannel.MapMode.READ_ONLY, f.getStartOffset(), f.getLength()); }
    }
    /** The app is being spoken to, or there is a call. */
    private boolean inUse() {
        File busy = new File(getFilesDir(), "busy");
        return busy.exists() && System.currentTimeMillis() - busy.lastModified() < 10000 || getSystemService(AudioManager.class).getMode() != AudioManager.MODE_NORMAL;
    }
    private boolean work() throws Exception {
        if (checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) return false;
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
        List<People.One> who = People.read(this); LinkedHashMap<String, String> todo = missing(this, who); if (todo.isEmpty()) { Log.i(TAG, "voice: all names ready"); return false; }
        long t = SystemClock.elapsedRealtime(); int made = 0, bad = 0;
        if (inUse()) return true;
        try (Speech s = new Speech(this::open, 2)) {
            Log.i(TAG, "voice: opened in " + (SystemClock.elapsedRealtime() - t) + " ms, names to make " + todo.size()); t = SystemClock.elapsedRealtime();
            for (Map.Entry<String, String> e : todo.entrySet()) {
                if (stop || inUse()) { Log.i(TAG, "voice: made " + made + ", the rest later"); return true; }   // gives way, memory too
                try {
                    File f = new File(Clips.dir(this), e.getKey() + ".part"); Files.write(f.toPath(), Speech.bytes(s.say(e.getValue(), true)));
                    if (!f.renameTo(new File(Clips.dir(this), e.getKey()))) throw new IOException("rename"); made++;
                } catch (IOException x) { throw x; } catch (Exception x) { if (++bad > 5) throw x; Log.e(TAG, "voice: one name", x); }
            }
        }
        Log.i(TAG, "voice: made " + made + " names in " + (SystemClock.elapsedRealtime() - t) + " ms"); return false;
    }
}

package com.sunocall.app;

import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.*;

/** On a computer: makes the app's fixed sentences. voice files, list of "file text", folder for the sounds; a "+" before the text: a bare name. The digits in the app were trimmed of their silence afterwards. */
public class Make {
    public static void main(String[] a) throws Exception {
        long t = System.nanoTime();
        try (Speech s = new Speech(n -> { try (FileChannel c = FileChannel.open(Path.of(a[0], n))) { return c.map(FileChannel.MapMode.READ_ONLY, 0, c.size()); } }, 4)) {
            System.out.println("opened in " + (System.nanoTime() - t) / 1000000 + " ms");
            for (String l : Files.readAllLines(Path.of(a[1]))) { if (l.isBlank()) continue; String[] w = l.split(" ", 2); boolean name = w[1].startsWith("+"); t = System.nanoTime(); short[] x = s.say(name ? w[1].substring(1) : w[1], name);
                Files.write(Path.of(a[2], w[0] + ".pcm"), Speech.bytes(x)); System.out.println(w[0] + " " + x.length * 1000 / Speech.RATE + " ms of sound in " + (System.nanoTime() - t) / 1000000 + " ms"); }
        }
    }
}

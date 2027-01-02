package com.sunocall.app;

import java.text.Normalizer;
import java.util.*;

/**
 * Writes a contact's name the way the voice reads best: in Devanagari, which shows every vowel. Common names and
 * words come from names.txt; the rest by rule. Plain Java, no Android.
 */
final class Spell {
    private final Map<String, String> exact = new HashMap<>(), loose = new HashMap<>();
    /** lines: "roman,other roman देवनागरी اردو ..."; _ stands for a space */
    Spell(List<String> lines) {
        for (String l : lines) {
            String[] w = l.trim().split(" "); if (w.length < 2) continue;
            String to = w[1].replace('_', ' ');
            for (String r : w[0].split(",")) { exact.putIfAbsent(r, to); loose.putIfAbsent(near(r), to); }
            for (int i = 2; i < w.length; i++) exact.putIfAbsent(bare(w[i].replace("_", "")), to);
        }
    }
    /** Spellings that differ only as people differ. */
    private static String near(String s) {
        return s.replaceAll("[^a-z]", "").replace("ee", "i").replace("oo", "u").replace("ou", "u").replace("ph", "f").replace('q', 'k').replace('w', 'v').replaceAll("(.)\\1+", "$1").replaceAll("(?<=[aeiou])h$", "").replaceAll("y(?![aeiou])", "i");
    }
    /** Urdu without the signs that some write and some do not. */
    private static String bare(String s) { return s.replaceAll("[\u064b-\u0652\u0670\u0640\u200c\u200d]", "").replace('ي', 'ی').replace('ك', 'ک').replace('ى', 'ی').replace('ه', 'ہ').replace('ۃ', 'ہ').replace('ة', 'ہ'); }

    private static final String[] DIGIT = "ज़ीरो एक दो तीन चार पाँच छह सात आठ नौ".split(" "),
        LETTER = "ए बी सी डी ई एफ़ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी डब्ल्यू एक्स वाई ज़ेड".split(" ");

    /** Empty: there is nothing here that can be said. */
    String of(String name) {
        StringBuilder o = new StringBuilder();
        String s = Normalizer.normalize(name, Normalizer.Form.NFKC).replaceAll("(?<=\\p{Ll})(?=\\p{Lu})", " ").replaceAll("['’`]", "");
        for (String w : s.split("[^\\p{L}\\p{M}\\p{N}]+")) for (String p : w.split("(?<=\\p{N})(?=\\P{N})|(?<=\\P{N})(?=\\p{N})")) {
            String t = word(p); if (!t.isEmpty()) o.append(o.length() > 0 ? " " : "").append(t);
        }
        return o.toString();
    }
    private String word(String w) {
        if (w.isEmpty()) return "";
        int c = w.codePointAt(0);
        if (Character.isDigit(c)) { StringBuilder o = new StringBuilder(); for (int i = 0; i < w.length(); i++) { int d = Character.digit(w.charAt(i), 10); if (d >= 0) o.append(o.length() > 0 ? " " : "").append(DIGIT[d]); } return o.toString(); }
        if (c >= 0x900 && c < 0x980) return w;
        if (c >= 0x600 && c < 0x700) { String b = bare(w), h = exact.get(b); if (h == null && b.startsWith("ال") && b.length() > 3) h = exact.get(b.substring(2)); if (h == null && b.startsWith("عبدال") && b.length() > 6 && exact.containsKey(b.substring(5))) h = "अब्दुल " + exact.get(b.substring(5)); return h != null ? h : urdu(b); }
        String l = Normalizer.normalize(w, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        if (!l.matches("[a-z]+")) return l.matches(".*[a-z].*") ? word(l.replaceAll("[^a-z]", "")) : "";
        String h = exact.get(l); if (h == null && l.length() > 2) h = loose.get(near(l));
        if (h != null) return h;
        if (l.startsWith("abdul") && l.length() > 7) return "अब्दुल " + word(l.substring(5));
        if (l.endsWith("ullah") && l.length() > 7) return join(latin(l.substring(0, l.length() - 5)), "ुल्लाह");
        if (l.length() == 1 || !l.matches(".*[aeiouy].*") || w.length() <= 3 && w.equals(w.toUpperCase(Locale.ROOT))) {     // B, PTCL, UBL: letter by letter
            StringBuilder o = new StringBuilder(); for (char x : l.toCharArray()) o.append(o.length() > 0 ? " " : "").append(LETTER[x - 'a']); return o.toString();
        }
        return latin(l);
    }
    private static String join(String a, String b) { return a.replaceAll("[ािीुूेैोौ]$", "") + b; }

    /* ---- by rule: roman ---- */
    private static final String[][] CON = {{"chh", "छ"}, {"sch", "स्क"}, {"tch", "च"}, {"sh", "श"}, {"ch", "च"}, {"kh", "ख़"}, {"gh", "ग़"}, {"ph", "फ़"}, {"th", "थ"}, {"dh", "ध"}, {"bh", "भ"}, {"jh", "झ"}, {"zh", "ज़"}, {"ck", "क"}, {"qu", "क्व"},
        {"b", "ब"}, {"c", "क"}, {"d", "द"}, {"f", "फ़"}, {"g", "ग"}, {"h", "ह"}, {"j", "ज"}, {"k", "क"}, {"l", "ल"}, {"m", "म"}, {"n", "न"}, {"p", "प"}, {"q", "क़"}, {"r", "र"}, {"s", "स"}, {"t", "त"}, {"v", "व"}, {"w", "व"}, {"x", "क्स"}, {"y", "य"}, {"z", "ज़"}};
    private static final String[][] VOW = {{"aa", "आ", "ा"}, {"ai", "ऐ", "ै"}, {"ay", "ए", "े"}, {"au", "औ", "ौ"}, {"aw", "औ", "ौ"}, {"ou", "ऊ", "ू"}, {"oo", "ऊ", "ू"}, {"ee", "ई", "ी"}, {"ea", "ई", "ी"}, {"ei", "ए", "े"}, {"ey", "ए", "े"}, {"ie", "ई", "ी"},
        {"a", "अ", ""}, {"e", "ए", "े"}, {"i", "इ", "ि"}, {"o", "ओ", "ो"}, {"u", "उ", "ु"}, {"y", "ई", "ी"}};
    private static boolean vowel(String s, int i) { return i < s.length() && "aeiou".indexOf(s.charAt(i)) >= 0; }
    private static String latin(String s) {
        StringBuilder o = new StringBuilder(); boolean con = false, mid = false; int n = s.length();
        for (int i = 0; i < n; ) {
            String[] hit = null;
            boolean y = s.charAt(i) == 'y' && !vowel(s, i + 1) && i > 0;
            if (vowel(s, i) || y) {
                for (String[] v : VOW) if (s.startsWith(v[0], i) && !(v[0].length() == 2 && v[0].charAt(1) == 'y' && vowel(s, i + 2)) && !(v[0].equals("aw") && vowel(s, i + 2))) { hit = v; break; }
                String whole = hit[1], sign = hit[2]; int e = i + hit[0].length(); boolean last = e == n, lastShut = e < n && !vowel(s, e) && (e == n - 1 || e == n - 2 && s.charAt(n - 1) == 'h');
                if (hit[0].equals("a")) {
                    if (last || e == n - 1 && s.charAt(e) == 'h') { whole = "आ"; sign = "ा"; }
                    else if (lastShut && s.substring(0, i).matches(".*[aeiou].*") && !(s.charAt(e) == 't' && (i < 2 || !vowel(s, i - 2) || s.charAt(i - 1) == 'h'))) { whole = "आ"; sign = "ा"; }   // Kamran, Hayat; but Nusrat
                    else if (!last && !vowel(s, e) && vowel(s, e + 1) && s.substring(0, i).matches(".*[aeiou].*")) { whole = "आ"; sign = "ा"; }   // Hidayat
                } else if (last && hit[0].equals("i")) { whole = "ई"; sign = "ी"; }
                else if (last && hit[0].equals("u")) { whole = "ऊ"; sign = "ू"; }
                else if (last && hit[0].equals("e") && n > 4) { whole = sign = ""; }
                if (!con && i > 0 && "ie".indexOf(s.charAt(i - 1)) >= 0) { o.append("य"); con = true; }   // Sadia
                o.append(con ? sign : whole); con = false; i = e;
            } else {
                for (String[] c : CON) if (s.startsWith(c[0], i) && !(c[0].equals("qu") && !vowel(s, i + 2))) { hit = c; break; }
                int e = i + hit[0].length(); boolean twice = s.startsWith(hit[0], e);
                if (con && !(mid && vowel(s, e))) o.append("्");       // between two vowels it is written without the sign: Nimra
                mid = !con && i > 0; o.append(hit[1]); if (twice) { if (e + hit[0].length() < n) o.append("्").append(hit[1]); e += hit[0].length(); mid = false; }
                con = true; i = e;
            }
        }
        return o.toString();
    }

    /* ---- by rule: Urdu, whose short vowels are not written ---- */
    private static final Map<Character, String> UR = new HashMap<>();
    static {
        String[] u = ("ب ब پ प ت त ٹ ट ث स ج ज چ च ح ह خ ख़ د द ڈ ड ذ ज़ ر र ڑ ड़ ز ज़ ژ ज़ س स ش श ص स ض ज़ ط त ظ ज़ غ ग़ ف फ़ ق क़ ک क گ ग ل ल م म ن न ہ ह").split(" ");
        for (int i = 0; i < u.length; i += 2) UR.put(u[i].charAt(0), u[i + 1]);
    }
    private static final String BREATH = "बभपफतथटठजझचछदधडढकखगघ";
    private static String urdu(String s) {
        StringBuilder o = new StringBuilder(); boolean con = false; int n = s.length();
        for (int i = 0; i < n; i++) {
            char c = s.charAt(i); boolean last = i == n - 1; String k = UR.get(c); char next = last ? 0 : s.charAt(i + 1);
            if (c == 'ہ' && last && con) { o.append("ा"); con = false; }
            else if (k != null) { o.append(k); con = true; }
            else if (c == 'ھ') { int j = o.length() == 0 ? -1 : BREATH.indexOf(o.charAt(o.length() - 1)); if (j >= 0 && j % 2 == 0) o.setCharAt(o.length() - 1, BREATH.charAt(j + 1)); }
            else if (c == 'آ') { o.append("आ"); con = false; }
            else if (c == 'ا') { o.append(con ? "ा" : i == 0 ? "अ" : "आ"); con = false; }
            else if (c == 'ع') { if (!con) { o.append(next == 'ا' || next == 'ی' || next == 'و' ? "" : "अ"); } }
            else if (c == 'و') { if (i == 0 || !con || next == 'ا' || next == 'ی') { o.append("व"); con = true; } else { o.append("ो"); con = false; } }
            else if (c == 'ؤ') { o.append(con ? "ाऊ" : "ऊ"); con = false; }
            else if (c == 'ی') { if (i == 0 || next == 'ا') { o.append(con ? "िय" : "य"); con = true; } else { o.append(con ? "ी" : "ई"); con = false; } }
            else if (c == 'ے') { o.append(con ? "े" : "ए"); con = false; }
            else if (c == 'ئ') { if (next == 'ے') { o.append("ए"); i++; } else { o.append("ई"); if (next == 'ی') i++; } con = false; }
            else if (c == 'ں') o.append("ं");
        }
        return o.toString();
    }
}

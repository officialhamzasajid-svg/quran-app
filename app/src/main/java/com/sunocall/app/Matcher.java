package com.sunocall.app;

import java.text.Normalizer;
import java.util.*;

/**
 * Finds which contact was named. The speech model gives, for every 20 ms, how likely each sound is;
 * every contact's name is turned into sounds and laid along them ("call NAME", "NAME ko call karo"),
 * so only names that are in the phone can ever be the answer. Plain Java, no Android.
 */
final class Matcher {
    private static final String[] C = "a e i o u p b t d k g C j s z S f v h m n l r y".split(" ");
    private static final int K = C.length;
    private static final double NEG = -1e9, SKIP = Math.log(.25), DEL = -3, LAST = -2, FILL = .004, INS = .01, BARE = -3, SHORT = -2;
    private static final double[][] SIM = new double[K][K];
    private static int ix(String c) { for (int i = 0; i < K; i++) if (C[i].equals(c)) return i; return -1; }
    private static void near(double w, String pairs) {
        for (String p : pairs.split(" ")) { int a = ix(p.substring(0, 1)), b = ix(p.substring(1)); SIM[a][b] = SIM[b][a] = w; }
    }
    static {
        for (int i = 0; i < K; i++) SIM[i][i] = 1;
        near(.6, "ei ou ae ao"); near(.25, "ai au eo iu io eu"); near(.3, "sz td pb kg Cj jz CS sS fv Sz Sj");
        near(.15, "fp vb mn lr dz kh dr nl ts gh tC yi vu vo tk pt bd dg dj fs tf");
    }

    /* ---- the sounds of the model ---- */
    private static final Map<String, String> PH = new HashMap<>();
    private static void put(String c, String s) { for (String x : s.split(" ")) PH.put(x, c); }
    static {
        put("a", "ə a ɐ ʌ ɑ æ ɜ ä ɚ œ"); put("e", "e ɛ ø ɵ"); put("i", "i ɪ ᵻ y ɨ ʏ"); put("o", "o ɔ ɒ"); put("u", "u ʊ ɯ ʉ");
        put("p", "p"); put("b", "b"); put("t", "t ʈ θ T"); put("d", "d ɖ ð ɽ"); put("k", "k q c"); put("g", "ɡ g ɣ ɟ ɢ"); put("S", "ʃ ʂ ɕ ç");
        put("z", "z ʒ ʐ ʑ ʝ"); put("s", "s S"); put("f", "f ɸ"); put("v", "v w ʋ β"); put("h", "h x ħ χ ʕ X"); put("m", "m"); put("n", "n ŋ ɲ ɳ ɴ N");
        put("l", "l ɫ ʎ ɭ"); put("r", "r ɾ ɹ ʁ ɻ"); put("y", "j"); put("C", "C"); put("j", "J");
    }
    private final double[][] weight;                         // [model sound][class]
    /** vocab: the model's sounds, in its own order, one on each line */
    Matcher(List<String> vocab) {
        weight = new double[vocab.size()][];
        for (int i = 0; i < vocab.size(); i++) {
            String t = vocab.get(i);
            if (t.isEmpty() || t.startsWith("<")) continue;
            if (t.length() > 1) t = t.replaceAll("[0-9ː:ʰʲ.^\"\\[ᵝˤ\u032a\u0329\u031e\u0325\u031d\u030a\u0303]", "");
            for (String x : new String[]{"tʃ", "ts", "tɕ", "tS"}) t = t.replace(x, "C");
            for (String x : new String[]{"dʒ", "dʑ", "dz", "dZ"}) t = t.replace(x, "J");
            t = t.replace("pf", "f");
            double[] w = new double[K];
            for (int j = 0; j < t.length(); j++) {
                String c = PH.get(t.substring(j, j + 1));
                if (c != null) for (int q = 0, a = ix(c); q < K; q++) w[q] = Math.max(w[q], SIM[a][q]);
            }
            weight[i] = w;
        }
    }

    /* ---- names into sounds ---- */
    static final class Sound { final int[] any; final boolean may; Sound(Sound s, boolean may) { any = s.any; this.may = may; } Sound(String any, boolean may) { String[] a = any.split("/"); this.any = new int[a.length]; for (int i = 0; i < a.length; i++) this.any[i] = ix(a[i]); this.may = may; } }
    private static final String[][] TWO = {{"sh", "S"}, {"ch", "C"}, {"kh", "k/h"}, {"gh", "g"}, {"th", "t"}, {"ph", "f"}, {"dh", "d"}, {"bh", "b"}, {"zh", "z"}, {"ck", "k"}, {"oo", "u"}, {"ou", "u"}, {"ee", "i"}, {"ea", "i"}, {"aa", "a"},
        {"ai", "e/a"}, {"ay", "e/a"}, {"ei", "e"}, {"au", "o/a"}, {"aw", "o/a"}, {"ya", "y?a"}, {"ia", "i?a"}, {"q", "k"}, {"c", "k"}, {"w", "v"}, {"x", "k+s"}, {"y", "i"}, {"ue", "u"}};
    private static final Map<Character, String> UR = new HashMap<>();
    static {
        String[] u = ("ا a آ a ب b پ p ت t ٹ t ث s ج j چ C ح h خ k/h د d ڈ d ذ z ر r ڑ r ز z ژ z س s ش S ص s ض z ط t ظ z ع a? غ g ف f ق k ک k ك k گ g ل l م m ن n ں n? و v/u/o ہ h/a? ه h/a? ۃ a ة a ھ h? "
            + "ی i/e/y ي i/e/y ے e ئ e/i? ء a? ؤ o أ a إ i ى a").split(" ");
        for (int i = 0; i < u.length; i += 2) UR.put(u[i].charAt(0), u[i + 1]);
    }
    static List<Sound> sounds(String name) {
        List<Sound> r = new ArrayList<>();
        for (String w : name.trim().split("[\\s\\-_./]+")) {
            boolean urdu = false;
            for (int i = 0; i < w.length(); i++) if (w.charAt(i) >= 0x600 && w.charAt(i) <= 0x6ff) urdu = true;
            if (urdu) { urdu(w, r); continue; }
            for (String p : w.split("(?<=\\d)(?=\\D)|(?<=\\D)(?=\\d)|(?<=\\p{Ll})(?=\\p{Lu})")) part(p, r);
        }
        return r;
    }
    private static final String[] LETTER = "e bi si di i ef ji ech ai je ke el em en o pi kiu ar es ti iu vi dabliu eks vai zed".split(" ");
    private static final String[] COUNT = "ziro ek do tin char panch che sat ath nau".split(" ");
    private static final Map<String, String> SHORTER = Map.of("dr", "daktar", "mr", "mistar", "mrs", "misiz", "md", "mohamad", "engr", "injinyar", "adv", "advoket", "st", "strit", "prof", "profesar");
    private static void part(String w, List<Sound> r) {
        String l = w.toLowerCase(Locale.ROOT);
        if (SHORTER.containsKey(l)) { latin(SHORTER.get(l), r); return; }
        if (w.matches("\\d{1,3}")) { List<Sound> d = new ArrayList<>(); for (char c : w.toCharArray()) latin(COUNT[c - '0'], d); for (Sound s : d) r.add(new Sound(s, true)); return; }   // "Ali 2": the number may be left out
        // SM, PTCL, UBL: letter by letter
        if (l.matches("[a-z]{1,5}") && (!l.matches(".*[aeiouy].*") || w.matches("[A-Z]{3}") && w.matches(".*[^AEIOUY]{2}.*"))) { for (char c : l.toCharArray()) latin(LETTER[c - 'a'], r); return; }
        latin(w, r);
    }
    /* Devanagari, as the app's voice says the name: it shows every vowel, and English words as they sound. */
    private static final Map<Character, String> DE = new HashMap<>();
    static {
        String[] d = ("अ a आ a इ i ई i उ u ऊ u ए e ऐ e/a ओ o औ o/a ऑ o/a ा a ि i ी i ु u ू u े e ै e/a ो o ौ o/a ॉ o/a क k ख k ग g घ g ङ n च C छ C ज j झ j ञ n ट t ठ t ड d ढ d ण n त t थ t द d ध d न n प p फ p/f ब b भ b म m "
            + "य y/i र r ल l व v/u श S ष S स s ह h? ं n ँ n?").split(" ");
        for (int i = 0; i < d.length; i += 2) DE.put(d[i].charAt(0), d[i + 1]);
    }
    static List<Sound> hindi(String s) {
        List<Sound> r = new ArrayList<>(); s = Normalizer.normalize(s, Normalizer.Form.NFD);
        for (String w : s.split(" ")) {
            char was = 0;
            for (int i = 0; i < w.length(); i++) {
                char c = w.charAt(i); String u = DE.get(c); if (u == null) continue;
                boolean con = c >= 'क' && c <= 'ह', dot = i + 1 < w.length() && w.charAt(i + 1) == '\u093c';
                if (dot) { i++; if (c == 'ख') u = "k/h"; else if (c == 'ज') u = "z"; else if (c == 'फ') u = "f"; else if (c == 'ड' || c == 'ढ') u = "r/d"; }
                char next = i + 1 < w.length() ? w.charAt(i + 1) : 0;
                if (con && c == was) { /* a double letter is one sound */ }
                else { boolean may = u.endsWith("?"); r.add(new Sound(may ? u.substring(0, u.length() - 1) : u, may)); }
                if (next == '\u094d') { was = c; i++; continue; }
                was = 0;
                if (con && next != 0 && !(next >= '\u093e' && next <= '\u094c')) r.add(new Sound("a", true));   // the vowel that is not written
            }
        }
        return r;
    }
    private static void latin(String w, List<Sound> r) {
        w = Normalizer.normalize(w, Normalizer.Form.NFD).toLowerCase(Locale.ROOT).replaceAll("[^a-z]", "");
        w = w.replaceAll("([^aeo])\\1+", "$1").replaceAll("([aeo])\\1+", "$1$1");
        for (int i = 0; i < w.length(); ) {
            String[] hit = null;
            for (String[] d : TWO) if (w.startsWith(d[0], i)) { hit = d; break; }
            if (hit != null) {
                String b = hit[0].equals("y") && i == 0 ? "y" : hit[1];
                if (b.equals("k+s")) { r.add(new Sound("k", false)); r.add(new Sound("s", false)); }
                else if (b.contains("?")) { r.add(new Sound(b.substring(0, 1), true)); r.add(new Sound(b.substring(2), false)); }
                else r.add(new Sound(b, false));
                i += hit[0].length();
            } else {
                char c = w.charAt(i); boolean last = i == w.length() - 1;
                r.add(new Sound("" + c, c == 'h' && i > 0 || c == 'e' && last && w.length() > 3 || c == 'a' && i > 0 && !last));
                i++;
            }
        }
    }
    private static void urdu(String w, List<Sound> r) {
        w = w.replaceAll("[\u064b-\u0652\u0670\u0640]", "");
        boolean before = false;
        for (int i = 0; i < w.length(); i++) {
            char c = w.charAt(i); String u = UR.get(c);
            if (u == null) continue;
            boolean may = u.endsWith("?"); if (may) u = u.substring(0, u.length() - 1);
            boolean con = "aeiou".indexOf(u.charAt(0)) < 0 && !may;
            if (i == 0) { if (c == 'و') u = "v"; else if (c == 'ا') u = "a/i/u"; else if (c == 'ی' || c == 'ي') u = "y"; }
            if (before && con) r.add(new Sound("a/i/u", true));  // the short vowel that Urdu does not write
            r.add(new Sound(u, may)); before = con;
        }
    }

    /* ---- laying the sounds along what was heard ---- */
    private static final class Heard {
        int T; double[] blank, inside, filler; double[][] sound;
        Heard back() { Heard r = new Heard(); r.T = T; r.blank = rev(blank); r.inside = rev(inside); r.filler = rev(filler); r.sound = sound.clone(); Collections.reverse(Arrays.asList(r.sound)); return r; }
        /** best[t]: how likely it is that these sounds were finished by time t, when they may start as start[] allows */
        double[] run(List<Sound> ps, double[] start) {
            int n = ps.size(); double[] out = new double[T + 1], N = new double[n + 1], B = new double[n + 1], r = new double[n + 1];
            Arrays.fill(out, NEG); Arrays.fill(N, NEG); Arrays.fill(B, NEG);
            for (int t = 0; t < T; t++) {
                B[0] = Math.max(B[0], start[t]);
                for (int i = 0; i <= n; i++) {
                    double stay = Math.max(N[i], B[i]); r[i] = stay;
                    if (i > 0) r[i] = Math.max(r[i], r[i - 1] + (ps.get(i - 1).may ? SKIP : i == n ? LAST : DEL));
                    B[i] = stay + inside[t];
                }
                for (int i = n; i > 0; i--) {
                    double e = NEG; for (int c : ps.get(i - 1).any) e = Math.max(e, sound[t][c]);
                    N[i] = Math.max(N[i], r[i - 1]) + e;
                }
                N[0] = NEG;
                out[t + 1] = Math.max(Math.max(N[n], B[n]), Math.max(N[n - 1], B[n - 1]) + (ps.get(n - 1).may ? SKIP : LAST));
            }
            return out;
        }
        double[] skip(double[] start) { double[] o = new double[T + 1]; double a = NEG; for (int t = 0; t <= T; t++) { a = Math.max(a, start[t]); o[t] = a; if (t < T) a += filler[t]; } return o; }
    }
    /**
     * All the names as one tree of sounds: names that begin alike share their beginning, so hundreds of contacts cost
     * little. Made once, while the speaker is still talking.
     */
    static final class Names {
        final int count; private int nodes = 1, ends;
        private int[] parent = new int[4096], sound = new int[4096], endNode = new int[2048], endName = new int[2048], endFirm = new int[2048];
        private boolean[] may = new boolean[4096], endWhole = new boolean[2048];
        private final List<int[]> kinds = new ArrayList<>(); private final Map<String, Integer> kind = new HashMap<>(); private final Map<Long, Integer> next = new HashMap<>();
        /** said: the same names in Devanagari, as the app's voice reads them, or null */
        Names(List<String> names, List<String> said) {
            count = names.size();
            for (int i = 0; i < count; i++) {
                add(i, sounds(names.get(i)), true);
                if (said != null && !said.get(i).isEmpty()) add(i, hindi(said.get(i)), true);
                String[] w = names.get(i).trim().split("\\s+");
                if (w.length > 1) { List<Sound> f = sounds(w[0]); if (f.size() >= 3) add(i, f, false); }   // only the first name was said
            }
        }
        private void add(int name, List<Sound> ps, boolean whole) {
            if (ps.size() < 2) return;
            int at = 0, firm = 0;
            for (Sound p : ps) {
                String key = Arrays.toString(p.any); Integer k = kind.get(key); if (k == null) { k = kinds.size(); kinds.add(p.any); kind.put(key, k); }
                long step = (long) at << 20 | k << 1 | (p.may ? 1 : 0); Integer to = next.get(step);
                if (to == null) {
                    if (nodes == parent.length) { parent = Arrays.copyOf(parent, nodes * 2); sound = Arrays.copyOf(sound, nodes * 2); may = Arrays.copyOf(may, nodes * 2); }
                    to = nodes++; parent[to] = at; sound[to] = k; may[to] = p.may; next.put(step, to);
                }
                at = to; if (!p.may) firm++;
            }
            for (int e = ends - 1; e >= 0 && endName[e] == name; e--) if (endNode[e] == at) return;
            if (ends == endNode.length) { endNode = Arrays.copyOf(endNode, ends * 2); endName = Arrays.copyOf(endName, ends * 2); endFirm = Arrays.copyOf(endFirm, ends * 2); endWhole = Arrays.copyOf(endWhole, ends * 2); }
            endNode[ends] = at; endName[ends] = name; endFirm[ends] = firm; endWhole[ends++] = whole;
        }
        /**
         * Lays every name along the sound, starting as start[] allows. Without cost: the best score of each name, when what
         * follows is worth after[]. With cost: after[] is the best that could be heard up to each moment, and only what a name loses against it counts.
         */
        private double[] run(Heard h, double[] start, double[] after, double[] cost) {
            final int n = nodes, E = ends; final float no = -1e9f; float[] N = new float[n], B = new float[n], r = new float[n], em = new float[kinds.size()], top = new float[E];
            Arrays.fill(N, no); Arrays.fill(B, no); Arrays.fill(top, no);
            for (int t = 0; t < h.T; t++) {
                double[] heard = h.sound[t]; float in = (float) h.inside[t], then = (float) (cost == null ? after[t + 1] : -after[t + 1]);
                for (int k = 0; k < em.length; k++) { double m = NEG; for (int c : kinds.get(k)) m = Math.max(m, heard[c]); em[k] = (float) m; }
                float s = Math.max(B[0], (float) Math.max(start[t], NEG)); r[0] = s; B[0] = s + in;
                step(n, N, B, r, em, in);
                for (int e = 0; e < E; e++) {
                    int i = endNode[e], q = parent[i]; float v = Math.max(N[i], B[i]), u = Math.max(N[q], B[q]) + (may[i] ? SKIPS : LASTS);
                    if (u > v) v = u; v += then; if (v > top[e]) top[e] = v;
                }
            }
            double[] out = new double[count]; Arrays.fill(out, NEG);
            for (int e = 0; e < E; e++) {
                int i = endName[e]; double v = top[e];
                if (cost == null) { if (!endWhole[e]) v += SHORT; if (v > out[i]) out[i] = v; }
                else if (endWhole[e] && endFirm[e] >= 2) { double w = endFirm[e] * LONGER + v; if (w > out[i]) { out[i] = w; cost[i] = -v / (endFirm[e] + 3); } }
            }
            return out;
        }
        /** A run on nothing: Android translates code that has been used, so that the real run is quick. */
        void warm() { Heard h = new Heard(); h.T = 60; h.inside = new double[60]; h.sound = new double[60][K]; double[] z = new double[61]; run(h, z, z, null); run(h, z, z, new double[count]); }
        private static final float SKIPS = (float) SKIP, LASTS = (float) LAST, DELS = (float) DEL;
        private void step(int n, float[] N, float[] B, float[] r, float[] em, float in) {
            int[] parent = this.parent, sound = this.sound; boolean[] may = this.may;
            for (int i = 1; i < n; i++) {                    // a parent always comes before its children
                float a = N[i], stay = a > B[i] ? a : B[i], from = r[parent[i]], skip = from + (may[i] ? SKIPS : DELS);
                r[i] = skip > stay ? skip : stay; B[i] = stay + in; N[i] = (from > a ? from : a) + em[sound[i]];
            }
        }
    }
    private static double[] rev(double[] a) { double[] r = new double[a.length]; for (int i = 0; i < a.length; i++) r[i] = a[a.length - 1 - i]; return r; }
    private static void max(double[] a, double[] b, double add) { for (int i = 0; i < a.length; i++) a[i] = Math.max(a[i], b[i] + add); }
    private static List<Sound> turned(String s) { List<Sound> r = sounds(s); Collections.reverse(r); return r; }
    private static final List<List<Sound>> CALL = List.of(sounds("kaal"), sounds("kol"));
    private static final List<List<Sound>> AFTER = List.of(turned("ko kaal karo"), turned("ko kol karo"), turned("ko kaal"), turned("ko fon karo"));

    private static final List<List<Sound>> DIAL = List.of(turned("par kaal karo"), turned("pe kaal karo"), turned("ko kaal karo"), turned("milao"));

    static final class Found { int index; double score, cost; }
    static final class Result {
        final List<Found> best = new ArrayList<>();          // the likeliest first
        double cost = 99, margin;                                  // how badly the best one fits, and how far ahead it is
        int sounds;                                          // how much was said at all
        String digits = ""; double number = NEG;             // a number, if that is what was said, and how well it fits
        double fit = 99;                                     // as cost, for the number
        boolean clear() { return !best.isEmpty() && (cost < .6 && margin > (few ? 1.5 : 2.5 + 4 * Math.max(0, cost - .1)) || cost < .75 && margin > 6); }
        boolean isNumber() { return digits.replace("+", "").length() >= 3 && fit < .8 && number > name() + 8; }
        /** The beginning of a number: people stop for breath between the digits. */
        boolean begun() { return isNumber() || digits.matches("[0+].*") && fit < .5 && number > name() + 5; }
        /** Nothing more is to come: a Pakistani mobile number with all its digits. */
        boolean whole() { return digits.matches("03\\d{9}|\\+923\\d{9}|00923\\d{9}"); }
        /** A mobile number with digits missing or too many. */
        boolean odd() { return digits.matches("(03|\\+923|00923)\\d*") && !whole() || !digits.matches("\\+?\\d{3,15}"); }
        int spot = -1; double spotCost = 99, spotLead;       // "call NAME" somewhere among other talk
        boolean few;                                         // one of the few that were asked about
        boolean spotted() { return spot >= 0 && spotCost < SURE && spotLead > (few ? 1.2 : LEAD); }
        final List<Found> spots = new ArrayList<>();
        /** Names worth asking about, the likeliest first, three at most. */
        List<Integer> maybe() {
            List<Integer> o = new ArrayList<>();
            if (!best.isEmpty() && cost <= 1.1) for (Found f : best) if (o.size() < 3 && f.score > best.get(0).score - 7) o.add(f.index);
            if (o.isEmpty() && spotCost < SPOT) for (Found f : spots) if (o.size() < 3 && f.score > spots.get(0).score - 2) o.add(f.index);
            return o;
        }
        double name() { return best.isEmpty() ? NEG : best.get(0).score; }
    }

    /* ---- a number, digit by digit, in Urdu or English ---- */
    private static final class Word { final String says; final List<Sound> ps; Word(String says, String as) { this.says = says; ps = sounds(as); } }
    private static final List<Word> WORDS = new ArrayList<>();
    static {
        String[] w = {"0", "ziro", "0", "zero", "0", "zro", "0", "jiro", "0", "sifar", "1", "ek", "1", "aik", "1", "van", "2", "do", "2", "tu", "3", "tin", "3", "tri", "3", "sri", "4", "char", "4", "for", "4", "fo", "5", "panch", "5", "paanch", "5", "pan", "5", "pa", "5", "faiv", "5", "fav",
            "6", "che", "6", "cheh", "6", "siks", "7", "saat", "7", "sevan", "8", "aath", "8", "eit", "9", "nau", "9", "no", "9", "nain", "9", "nayn", "d", "dabal", "d", "dabl", "t", "tripal", "t", "tripl", "+", "plas"};
        for (int i = 0; i < w.length; i += 2) WORDS.add(new Word(w[i], w[i + 1]));
    }
    static double SPOT = .8, SURE = .5, LEAD = 3.3;
    private static final double EACH = -1.5;                 // a digit must earn its place
    /** The likeliest row of digits between pre (may start) and post (may end). */
    private static void number(Heard h, double[] pre, double[] post, Result res) {
        int T = h.T, W = WORDS.size(); double[][] N = new double[W][], B = new double[W][]; int[][] at = new int[W][], bt = new int[W][];
        for (int w = 0; w < W; w++) { int n = WORDS.get(w).ps.size() + 1; N[w] = new double[n]; B[w] = new double[n]; Arrays.fill(N[w], NEG); Arrays.fill(B[w], NEG); at[w] = new int[n]; bt[w] = new int[n]; }
        double[] end = new double[T + 1]; int[] word = new int[T + 1], from = new int[T + 1]; Arrays.fill(end, NEG); Arrays.fill(from, -1);
        double[] r = new double[16]; int[] rt = new int[16];
        for (int t = 0; t < T; t++) {
            double start = Math.max(pre[t], end[t] + EACH);
            for (int w = 0; w < W; w++) {
                List<Sound> ps = WORDS.get(w).ps; int n = ps.size(); double[] a = N[w], b = B[w]; int[] ta = at[w], tb = bt[w];
                if (start > b[0]) { b[0] = start; tb[0] = t; }
                for (int i = 0; i <= n; i++) {
                    if (a[i] > b[i]) { r[i] = a[i]; rt[i] = ta[i]; } else { r[i] = b[i]; rt[i] = tb[i]; }
                    double stay = r[i]; int st = rt[i];
                    if (i > 0) { double v = r[i - 1] + (ps.get(i - 1).may ? SKIP : i == n ? LAST : DEL); if (v > r[i]) { r[i] = v; rt[i] = rt[i - 1]; } }
                    b[i] = stay + h.inside[t]; tb[i] = st;
                }
                for (int i = n; i > 0; i--) {
                    double e = NEG; for (int c : ps.get(i - 1).any) e = Math.max(e, h.sound[t][c]);
                    if (r[i - 1] > a[i]) { a[i] = r[i - 1]; ta[i] = rt[i - 1]; }
                    a[i] += e;
                }
                a[0] = NEG;
                double v = Math.max(a[n], b[n]); int vt = a[n] > b[n] ? ta[n] : tb[n];
                double u = Math.max(a[n - 1], b[n - 1]) + (ps.get(n - 1).may ? SKIP : LAST); if (u > v) { v = u; vt = a[n - 1] > b[n - 1] ? ta[n - 1] : tb[n - 1]; }
                if (v > end[t + 1]) { end[t + 1] = v; word[t + 1] = w; from[t + 1] = vt; }
            }
        }
        int last = -1; double top = NEG; for (int t = 1; t <= T; t++) if (end[t] + post[t] > top) { top = end[t] + post[t]; last = t; }
        if (last < 0 || top < NEG / 2) return;
        ArrayDeque<String> said = new ArrayDeque<>();
        for (int t = last; t > 0 && from[t] >= 0; ) { said.addFirst(WORDS.get(word[t]).says); int f = from[t]; if (pre[f] >= end[f] + EACH) break; t = f; }
        StringBuilder o = new StringBuilder(); int times = 1;
        for (String x : said) if (x.equals("d")) times = 2; else if (x.equals("t")) times = 3; else { for (int i = 0; i < times; i++) o.append(x); times = 1; }
        res.digits = o.toString(); res.number = top;
    }
    /** logits: [time][model sound]; names: what may be said; few: an answer to "which one?", so the bare name is expected */
    Result find(float[][] logits, Names names, boolean few) {
        Result res = new Result(); Heard h = new Heard(); int T = h.T = logits.length;
        h.blank = new double[T]; h.inside = new double[T]; h.filler = new double[T]; h.sound = new double[T][K];
        double free = 0; int was = 0;
        for (int t = 0; t < T; t++) {
            float[] l = logits[t]; float top = l[0]; int arg = 0;
            for (int i = 1; i < l.length; i++) if (l[i] > top) { top = l[i]; arg = i; }
            if (arg != 0 && arg != was) res.sounds++;
            was = arg;
            double sum = 0; for (float x : l) sum += Math.exp(x - top);
            double b = Math.exp(l[0] - top) / sum; double[] e = new double[K];
            for (int i = 0; i < l.length; i++) if (weight[i] != null) { double p = Math.exp(l[i] - top) / sum; if (p > 1e-7) for (int c = 0; c < K; c++) e[c] += p * weight[i][c]; }
            double m = h.blank[t] = Math.log(b + 1e-5);
            for (int c = 0; c < K; c++) { h.sound[t][c] = Math.log(Math.min(1, e[c]) + 1e-4); m = Math.max(m, h.sound[t][c]); }
            h.inside[t] = Math.max(h.blank[t], Math.log((1 - b) * INS + 1e-5)); h.filler[t] = Math.max(h.blank[t], Math.log((1 - b) * FILL + 1e-5));
            free += m;
        }
        if (T == 0 || res.sounds < 2) return res;
        double[] zero = new double[T + 1]; Arrays.fill(zero, NEG); zero[0] = 0;
        double[] lead = h.skip(zero), pre = new double[T + 1]; Arrays.fill(pre, NEG);
        max(pre, lead, few ? 0 : BARE);
        for (List<Sound> c : CALL) max(pre, h.skip(h.run(c, lead)), 0);
        Heard r = h.back(); double[] end = r.skip(zero), post = end.clone();
        for (List<Sound> c : AFTER) max(post, r.run(c, end), 0);
        post = rev(post);
        double[] got = names.run(h, pre, post, null);
        for (int i = 0; i < names.count; i++) if (got[i] > NEG / 2) { Found f = new Found(); f.index = i; f.score = got[i]; res.best.add(f); }
        res.best.sort((a, b) -> Double.compare(b.score, a.score));
        if (!res.best.isEmpty()) {
            double s = res.best.get(0).score; res.cost = (free - s) / res.sounds;
            res.margin = res.best.size() > 1 ? s - res.best.get(1).score : 99;
        }
        if (!few && !res.clear()) {                          // no name fits well: a number? A clear name never waits for this.
            double[] till = end.clone(); for (List<Sound> c : DIAL) max(till, r.run(c, end), 0);
            number(h, pre, rev(till), res); res.fit = (free - res.number) / res.sounds;
        }
        res.few = few; if (!res.clear()) spot(h, names, res);
        return res;
    }
    /** Others may talk before and after: looks for "call NAME" anywhere, and weighs only that stretch against the best that could be heard there. */
    private static void spot(Heard h, Names names, Result res) {
        int T = h.T; double[] all = new double[T + 1], from = new double[T + 1]; Arrays.fill(from, NEG);
        for (int t = 0; t < T; t++) { double m = h.blank[t]; for (double v : h.sound[t]) m = Math.max(m, v); all[t + 1] = all[t] + m; }
        if (res.few) from = all;                             // the bare name is expected
        else { for (List<Sound> c : CALL) max(from, h.run(c, all), 0); from = h.skip(from); }
        double[] cost = new double[names.count], got = names.run(h, from, all, cost);
        for (int i = 0; i < names.count; i++) if (got[i] > NEG / 2) { Found f = new Found(); f.index = i; f.score = got[i]; f.cost = cost[i]; res.spots.add(f); }
        if (res.spots.isEmpty()) return;
        res.spots.sort((a, b) -> Double.compare(b.score, a.score));
        res.spot = res.spots.get(0).index; res.spotCost = res.spots.get(0).cost; res.spotLead = res.spots.size() > 1 ? res.spots.get(0).score - res.spots.get(1).score : 99;
    }
    static double LONGER = 1.8;
    private static double top(double[] a, double[] b) { double m = NEG; for (int i = 0; i < a.length; i++) m = Math.max(m, a[i] + b[i]); return m; }
}

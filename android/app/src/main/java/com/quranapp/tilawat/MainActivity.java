package com.quranapp.tilawat;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.graphics.*;
import android.media.AudioManager;
import android.net.Uri;
import android.os.*;
import android.speech.*;
import android.view.*;
import android.webkit.*;
import android.widget.LinearLayout;
import java.io.*;
import java.util.*;
import org.json.JSONObject;

/**
 * A shell around the web app. The live site is used when there is internet, so updates arrive by
 * themselves; a copy of the site, the offline mic and one whole reciter are inside the app.
 */
public class MainActivity extends Activity {
    static final String SITE = "https://officialhamzasajid-svg.github.io/quran-app/", AUDIO = "https://everyayah.com/data/";
    static final String PACKED = "Abdurrahmaan_As-Sudais_64kbps";
    private static MainActivity self;
    private WebView web;
    private LinearLayout root;
    private View strip;
    private volatile boolean inside;          // the site could not be reached: use the copy in the app
    private boolean playing;
    private SpeechRecognizer ears;
    private PermissionRequest asked;
    private boolean listenAfter;
    private final Ear ear = new Ear();
    private boolean earWanted, earAsked, wake;    // wake: the listener has turned the words "Suno Quran" on

    /** Opens or closes the microphone for the words "Suno Quran". Closed at once when the page no longer needs it. */
    private void ear(boolean on) {
        earWanted = on;
        if (!on) { ear.stop(); return; }
        if (!heard()) { wakeFailed("permission"); return; }
        if (!ear.running() && !ear.start(x -> runOnUiThread(() -> { if (earWanted) js("window.quranHear&&quranHear('" + x + "')"); }))) wakeFailed("mic");
    }
    private void wakeFailed(String why) { js("window.quranWake&&quranWake(" + JSONObject.quote(why) + ")"); }

    static void control(String what) { MainActivity a = self; if (a != null) a.runOnUiThread(() -> a.js("window.quranControl&&quranControl(" + JSONObject.quote(what) + ")")); }
    private void js(String code) { if (web != null) web.evaluateJavascript(code, null); }
    private void voice(String kind, String x) { js("window.quranVoice&&quranVoice(" + JSONObject.quote(kind) + "," + JSONObject.quote(x) + ")"); }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        self = this;
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        getWindow().setDecorFitsSystemWindows(false);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);
        strip = new View(this);               // carries the page's white strip on under the navigation bar
        strip.setBackgroundColor(Color.WHITE);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            Insets s = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()), k = in.getInsets(WindowInsets.Type.ime());
            v.setPadding(s.left, s.top, s.right, 0);
            strip.getLayoutParams().height = Math.max(s.bottom, k.bottom);
            strip.requestLayout();
            return WindowInsets.CONSUMED;
        });
        getWindow().getInsetsController().setSystemBarsAppearance(WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
            WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS | WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) { return own(r); }
        });
        open();
    }

    private void open() {
        root.removeAllViews();
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.setOnLongClickListener(v -> true);     // holding a button must not start selecting text
        web.setHapticFeedbackEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);                        // the page is laid out in large type already
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "QuranApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return own(r); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (r.getUrl().toString().startsWith(SITE)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { /* nothing can open it */ }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) fallBack(); }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) { if (r.isForMainFrame()) fallBack(); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { web = null; ear(false); root.removeAllViews(); v.destroy(); open(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                if (!SITE.startsWith(r.getOrigin().toString()) || !Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) { r.deny(); return; }
                if (heard()) grant(r); else { asked = r; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1); }
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(strip, new LinearLayout.LayoutParams(-1, strip.getLayoutParams() == null ? 0 : strip.getLayoutParams().height));
        web.loadUrl(SITE);
    }

    private void fallBack() { if (!inside) { inside = true; web.post(() -> { if (web != null) web.loadUrl(SITE); }); } }

    /** What the app carries is answered from the app; everything else goes to the network. */
    private WebResourceResponse own(WebResourceRequest r) {
        Uri u = r.getUrl();
        String at = u.buildUpon().clearQuery().fragment(null).build().toString(), file;
        if (at.startsWith(AUDIO + PACKED + "/")) file = "audio/" + at.substring(AUDIO.length());
        else if (at.startsWith(SITE)) {
            file = "www/" + at.substring(SITE.length());
            if (file.equals("www/")) file += "index.html";
            if (!inside && !file.endsWith(".onnx") && !file.endsWith(".wasm") && !file.endsWith("wake.json")) return null;
        } else return null;
        try {
            InputStream in = getAssets().open(file);
            Map<String, String> h = new HashMap<>();
            h.put("Access-Control-Allow-Origin", "*");
            h.put("Cache-Control", "no-store");
            String type = file.endsWith(".mp3") ? "audio/mpeg" : file.endsWith(".html") ? "text/html" : file.endsWith("js") ? "text/javascript" : file.endsWith(".css") ? "text/css"
                : file.endsWith(".json") || file.endsWith(".webmanifest") ? "application/json" : file.endsWith(".png") ? "image/png" : file.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
            return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, 200, "OK", h, in);
        } catch (IOException e) { return null; }
    }

    private boolean heard() { return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }
    private static void grant(PermissionRequest r) { r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        if (asked != null) { if (heard()) grant(asked); else asked.deny(); asked = null; }
        if (earAsked) { earAsked = false; if (heard()) { wake = true; js("window.quranWake&&quranWake('ok')"); } else wakeFailed("permission"); }
        if (listenAfter) { listenAfter = false; if (heard()) hear(); else { voice("error", "not-allowed"); voice("end", ""); } }
    }

    /** The phone's own speech recognition, used when there is internet. It also knows surah names and numbers. */
    private void hear() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { voice("error", "service-not-allowed"); voice("end", ""); return; }
        if (ears != null) ears.destroy();
        ears = SpeechRecognizer.createSpeechRecognizer(this);
        ears.setRecognitionListener(new RecognitionListener() {
            private void text(Bundle b) { ArrayList<String> t = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); if (t != null && !t.isEmpty() && !t.get(0).isEmpty()) voice("text", t.get(0)); }
            @Override public void onReadyForSpeech(Bundle b) {}
            @Override public void onBeginningOfSpeech() { voice("sound", ""); }
            @Override public void onRmsChanged(float v) {}
            @Override public void onBufferReceived(byte[] b) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onPartialResults(Bundle b) { text(b); }
            @Override public void onEvent(int t, Bundle b) {}
            @Override public void onResults(Bundle b) { text(b); voice("end", ""); }
            @Override public void onError(int e) {
                voice("error", e == 1 || e == 2 || e == 4 || e == 11 ? "network" : e == 9 ? "not-allowed" : e == 12 || e == 13 ? "language-not-supported" : e == 3 ? "audio-capture" : e == 6 || e == 7 ? "no-speech" : "aborted");
                voice("end", "");
            }
        });
        ears.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-SA").putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L));
    }

    /** Called from the page, off the main thread. */
    private final class Bridge {
        private final Vibrator motor = getSystemService(VibratorManager.class).getDefaultVibrator();
        @JavascriptInterface public String packed() { return PACKED; }
        @JavascriptInterface public void tap() { motor.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)); }
        @JavascriptInterface public void state(boolean on, String title, String by) {
            runOnUiThread(() -> {
                if (!on && !playing) return;       // nothing has played yet
                playing = true;
                Intent i = new Intent(MainActivity.this, PlayService.class).putExtra("playing", on).putExtra("title", title).putExtra("by", by).putExtra("mic", wake && heard());
                try { startService(i); } catch (IllegalStateException e) { /* in the background with nothing playing */ }
            });
        }
        @JavascriptInterface public void keepOn(boolean on) { runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); }
        @JavascriptInterface public void listen() { runOnUiThread(() -> { if (heard()) MainActivity.this.hear(); else { listenAfter = true; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1); } }); }
        /** Turns the words "Suno Quran" on or off, asking for the microphone the first time. Answered through quranWake. */
        @JavascriptInterface public void wake(boolean on) { runOnUiThread(() -> {
            wake = on && heard();
            if (!on) ear(false);
            else if (wake) js("window.quranWake&&quranWake('ok')");
            else { earAsked = true; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 2); }
        }); }
        @JavascriptInterface public void hear(boolean on) { runOnUiThread(() -> ear(on)); }
        @JavascriptInterface public void stopListening() { runOnUiThread(() -> { if (ears != null) ears.stopListening(); }); }
        @JavascriptInterface public void cancelListening() { runOnUiThread(() -> { if (ears != null) ears.cancel(); }); }
    }

    /** Back closes an open menu; otherwise the app steps aside and the recitation goes on. */
    @Override public void onBackPressed() {
        if (web == null) { moveTaskToBack(true); return; }
        web.evaluateJavascript("window.quranControl?quranControl('back'):false", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }
    @Override protected void onDestroy() {
        if (self == this) self = null;
        if (ears != null) ears.destroy();
        ear(false);
        if (web != null) { WebView w = web; web = null; w.destroy(); }
        stopService(new Intent(this, PlayService.class));
        super.onDestroy();
    }
}

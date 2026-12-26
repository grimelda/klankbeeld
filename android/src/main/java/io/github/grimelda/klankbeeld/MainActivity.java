package io.github.grimelda.klankbeeld;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Map;

/** Shows the Klankbeeld web page, which is packed inside the app, and gives it the microphone and files. */
public final class MainActivity extends Activity {
    // Google keeps this name free for pages inside apps. Being https, it may use the microphone.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int ASK_MICROPHONE = 1, CHOOSE_FILE = 2;
    private static final Map<String, String> TYPES = Map.of(
        "html", "text/html", "js", "text/javascript", "css", "text/css", "svg", "image/svg+xml", "png", "image/png",
        "wasm", "application/wasm", "webmanifest", "application/manifest+json");

    private WebView web;
    private Shop shop;
    private PermissionRequest microphone;
    private ValueCallback<Uri[]> chosen;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.night));
        web.addJavascriptInterface(new Files(this), "AndroidFiles");
        web.addJavascriptInterface(new Screen(), "AndroidScreen");
        shop = new Shop(this, web);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Requests());
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setBlockNetworkLoads(true); // the page is in the app; Soundfall is online only for its shop
        s.setAllowContentAccess(true); // files picked with Open

        FrameLayout frame = new FrameLayout(this);
        frame.addView(web);
        // Newer Androids draw apps behind the system bars and the camera hole; keep the page clear of both.
        if (Build.VERSION.SDK_INT >= 30) {
            frame.setOnApplyWindowInsetsListener((v, all) -> {
                Insets i = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(frame);
        web.requestFocus(); // copying settings needs it
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        shop.refresh();
    }

    @Override
    protected void onDestroy() {
        shop.close();
        web.destroy();
        super.onDestroy();
    }

    /** Back closes what is open in the page first, and never throws a running recording away. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("(function () {"
            + "const open = ['sheet', 'popup'].some((id) => { const e = document.getElementById(id); return e && !e.hidden; });"
            + "if (open) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));"
            + "return open; })()", (open) -> { if (!"true".equals(open)) moveTaskToBack(true); });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != ASK_MICROPHONE || microphone == null) return;
        answer(results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED);
    }

    private void answer(boolean yes) {
        if (yes) microphone.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        else microphone.deny();
        microphone = null;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != CHOOSE_FILE || chosen == null) return;
        chosen.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[] { data.getData() } : null);
        chosen = null;
    }

    /** Keeps the screen on while the page asks for it. Called from bridge.js. */
    private final class Screen {
        @JavascriptInterface
        public void stayOn(boolean on) { runOnUiThread(() -> web.setKeepScreenOn(on)); }
    }

    private final class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOST.equals(url.getHost())) return null;
            String path = url.getPath(), type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
            try {
                InputStream in = getAssets().open("web" + path);
                return new WebResourceResponse(type == null ? "application/octet-stream" : type, "utf-8", in);
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null);
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (HOST.equals(request.getUrl().getHost())) return false;
            open(new Intent(Intent.ACTION_VIEW, request.getUrl())); // links go to the browser
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            try (InputStream in = getAssets().open("bridge.js"); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] part = new byte[4096];
                for (int n; (n = in.read(part)) > 0;) out.write(part, 0, n);
                view.evaluateJavascript(out.toString("UTF-8"), null);
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    private void open(Intent intent) {
        try { startActivity(intent); } catch (ActivityNotFoundException e) { /* no browser */ }
    }

    private final class Requests extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            if (!Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) { request.deny(); return; }
            microphone = request;
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) answer(true);
            else requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, ASK_MICROPHONE);
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) { microphone = null; }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            boolean sound = String.join(",", params.getAcceptTypes()).contains("audio/");
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(sound ? "audio/*" : "*/*");
            if (chosen != null) chosen.onReceiveValue(null);
            chosen = callback;
            try { startActivityForResult(pick, CHOOSE_FILE); return true; } catch (ActivityNotFoundException e) { chosen = null; return false; }
        }
    }
}

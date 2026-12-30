package com.adarshkulkarni.memoryassistant;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The whole app: one window that shows our own screens.
 *
 * The screens (HTML, scripts, fonts) are packed inside the APK under assets/www,
 * so they open without a browser and without waiting for the server. Only /api
 * calls go over the internet. They keep the server's address, so sign-in cookies
 * work exactly as on the website.
 */
public class MainActivity extends Activity {
    private static final int ASK_PERMISSION = 1;
    private static final int PICK_PHOTOS = 2;
    private static final int SAVE_FILE = 3;
    /** Same rules the server sends with the website: only our own scripts and our own server. */
    private static final String CSP =
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; "
                    + "img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; "
                    + "frame-src 'none'; base-uri 'self'; form-action 'self'";

    private String host;
    private FrameLayout frame;
    private WebView web;
    private Speaker speaker;
    private final List<PermissionRequest> waiting = new ArrayList<PermissionRequest>();
    private boolean asking;
    private boolean answered;
    private ValueCallback<Uri[]> photoCallback;
    private byte[] fileToSave;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        host = getString(R.string.site_host);
        speaker = new Speaker(getApplicationContext());
        frame = new FrameLayout(this);
        setContentView(frame);
        openWindow();
    }

    private void openWindow() {
        web = new WebView(this);
        web.setBackgroundColor(getResources().getColor(R.color.page));
        frame.removeAllViews();
        frame.addView(
                web,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // the camera preview starts by itself
        s.setAllowFileAccess(false);
        s.setTextZoom(100); // the app has its own text-size setting
        // Automatic tests look inside the window; never possible on a real phone.
        WebView.setWebContentsDebuggingEnabled(isEmulator());

        web.addJavascriptInterface(new Bridge(this, speaker), "AndroidApp");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.loadUrl("https://" + host + "/");
    }

    private static boolean isEmulator() {
        return Build.HARDWARE.equals("ranchu") || Build.HARDWARE.equals("goldfish");
    }

    private boolean isOurs(Uri u) {
        return u != null && "https".equals(u.getScheme()) && host.equalsIgnoreCase(u.getHost());
    }

    // ---------------------------------------------------------------- screens

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            String path = u.getPath() == null ? "/" : u.getPath();
            if (!isOurs(u) || path.equals("/api") || path.startsWith("/api/")) return null;
            try {
                return packed(path);
            } catch (IOException missing) {
                // Addresses such as /patient/notes are screens inside index.html.
                try {
                    if (request.isForMainFrame()) return packed("/index.html");
                } catch (IOException impossible) {
                    // falls through to "not found"
                }
                return new WebResourceResponse(
                        "text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(),
                        new java.io.ByteArrayInputStream(new byte[0]));
            }
        }

        private WebResourceResponse packed(String path) throws IOException {
            if (path.equals("/") || path.contains("..")) path = "/index.html";
            InputStream in = getAssets().open("www" + path);
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Content-Security-Policy", CSP);
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(type(path), "utf-8", 200, "OK", headers, in);
        }

        private String type(String path) {
            String p = path.toLowerCase(java.util.Locale.ROOT);
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js")) return "text/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".woff2")) return "font/woff2";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".svg")) return "image/svg+xml";
            if (p.endsWith(".webmanifest")) return "application/manifest+json";
            return "application/octet-stream";
        }

        /** Our own pages stay in this window; anything else is not opened inside the app. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            Uri u = Uri.parse(url);
            if (isOurs(u)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (ActivityNotFoundException e) {
                // nothing on this phone can open it
            }
            return true;
        }

        /** Android may stop the window's process when memory is low: open a fresh one instead of crashing. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == web) {
                frame.removeAllViews();
                web.destroy();
                speaker.stop();
                openWindow();
            }
            return true;
        }
    }

    // ---------------------------------------------------------------- camera, microphone, photos

    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(
                    new Runnable() {
                        @Override
                        public void run() {
                            if (!isOurs(request.getOrigin())) {
                                request.deny();
                                return;
                            }
                            waiting.add(request);
                            answerPermissions(true);
                        }
                    });
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            waiting.remove(request);
        }

        @Override
        public boolean onShowFileChooser(
                WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (photoCallback != null) photoCallback.onReceiveValue(null);
            photoCallback = callback;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("image/*");
            pick.putExtra(
                    Intent.EXTRA_ALLOW_MULTIPLE,
                    params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(pick, PICK_PHOTOS);
            } catch (ActivityNotFoundException e) {
                photoCallback = null;
                return false;
            }
            return true;
        }
    }

    private static String permissionFor(String resource) {
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource))
            return Manifest.permission.RECORD_AUDIO;
        return null;
    }

    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** Allows what Android already allowed, asks the person for the rest once, and refuses what is left. */
    private void answerPermissions(boolean mayAsk) {
        if (asking) return;
        List<String> missing = new ArrayList<String>();
        for (PermissionRequest r : new ArrayList<PermissionRequest>(waiting)) {
            List<String> allowed = new ArrayList<String>();
            boolean wait = false;
            for (String resource : r.getResources()) {
                String p = permissionFor(resource);
                if (p == null) continue;
                if (has(p)) allowed.add(resource);
                else if (mayAsk) {
                    wait = true;
                    if (!missing.contains(p)) missing.add(p);
                }
            }
            if (wait) continue;
            waiting.remove(r);
            if (allowed.isEmpty()) r.deny();
            else r.grant(allowed.toArray(new String[0]));
        }
        if (!missing.isEmpty()) {
            asking = true;
            requestPermissions(missing.toArray(new String[0]), ASK_PERMISSION);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code != ASK_PERMISSION) return;
        // The window is still paused here; opening the camera now can fail. See onResume.
        answered = true;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == PICK_PHOTOS && photoCallback != null) {
            Uri[] picked = null;
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    picked = new Uri[data.getClipData().getItemCount()];
                    for (int i = 0; i < picked.length; i++)
                        picked[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    picked = new Uri[] {data.getData()};
                }
            }
            photoCallback.onReceiveValue(picked);
            photoCallback = null;
        } else if (code == SAVE_FILE) {
            byte[] bytes = fileToSave;
            fileToSave = null;
            if (result != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
            try {
                OutputStream out = getContentResolver().openOutputStream(data.getData());
                try {
                    out.write(bytes);
                } finally {
                    out.close();
                }
                Toast.makeText(this, "Saved", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "The file could not be saved", Toast.LENGTH_LONG).show();
            }
        }
    }

    /** Lets the person choose where to keep an exported file. */
    void saveFile(String name, String mimeType, byte[] bytes) {
        fileToSave = bytes;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        save.addCategory(Intent.CATEGORY_OPENABLE);
        save.setType(mimeType.split(";")[0]);
        save.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(save, SAVE_FILE);
        } catch (ActivityNotFoundException e) {
            fileToSave = null;
            Toast.makeText(this, "The file could not be saved", Toast.LENGTH_LONG).show();
        }
    }

    // ---------------------------------------------------------------- phone events

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (answered) {
            answered = false;
            web.postDelayed(
                    new Runnable() {
                        @Override
                        public void run() {
                            asking = false;
                            answerPermissions(false);
                        }
                    },
                    300);
        }
    }

    @Override
    protected void onPause() {
        web.onPause();
        CookieManager.getInstance().flush(); // stay signed in even if the phone stops the app
        super.onPause();
    }

    @Override
    protected void onStop() {
        speaker.stop();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        speaker.shutdown();
        frame.removeAllViews();
        web.destroy();
        super.onDestroy();
    }
}

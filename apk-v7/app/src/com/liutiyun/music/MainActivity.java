package com.liutiyun.music;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import org.json.JSONObject;

public class MainActivity extends Activity {

    private static final String START_URL = "https://dodk3.github.io/tongziling/";
    private static final int REQ_FILE = 1001;
    private static final int REQ_NOTIF = 2002;

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackTime = 0L;
    private String pendingCmd;
    private String pendingShare;
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            Window w = getWindow();
            w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            w.setStatusBarColor(Color.parseColor("#0A0B0F"));
            w.setNavigationBarColor(Color.parseColor("#0A0B0F"));
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0A0B0F"));

        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        FrameLayout.LayoutParams pLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3));
        pLp.gravity = Gravity.TOP;
        root.addView(progressBar, pLp);

        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setUserAgentString(s.getUserAgentString() + " LiutiMusic/8.9.6");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        }
        CookieManager.getInstance().setAcceptCookie(true);

        if (Build.VERSION.SDK_INT >= 24) {
            android.webkit.ServiceWorkerController.getInstance().setServiceWorkerClient(
                    new android.webkit.ServiceWorkerClient() {
                        @Override
                        public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                            return serveBundled(request != null ? request.getUrl() : null);
                        }
                    });
        }

        webView.addJavascriptInterface(new Bridge(this), "LiutiNative");
        Ctl.wv = webView;

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(url);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveBundled(request != null ? request.getUrl() : null);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return serveBundled(url == null ? null : Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setVisibility(android.view.View.GONE);
                flushCmd();
                flushShare();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setVisibility(android.view.View.VISIBLE);
                progressBar.setProgress(newProgress);
                if (newProgress >= 100) progressBar.setVisibility(android.view.View.GONE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    startActivityForResult(Intent.createChooser(i, "选择文件"), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }

        pendingCmd = getIntent() != null ? getIntent().getStringExtra("cmd") : null;
        pendingShare = extractShare(getIntent());
        maybeAskNotification();
    }

    /** 优先使用 APK 内置网页外壳，避免 GitHub Pages 网络慢时启动页一直转圈；未命中的资源仍走网络。 */
    private WebResourceResponse serveBundled(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme())
                || !"dodk3.github.io".equals(uri.getHost())) return null;
        String path = uri.getPath();
        if (path == null || !path.startsWith("/tongziling/")) return null;
        String rel = path.substring("/tongziling/".length());
        if (rel.isEmpty() || rel.endsWith("/")) rel += "index.html";
        if (rel.contains("..")) return null;
        java.io.InputStream in = null;
        String assetPath = "www/" + rel;
        try {
            in = getAssets().open(assetPath);
        } catch (Exception missing) {
            try {
                if (rel.lastIndexOf('.') >= 0) return null;
                in = getAssets().open("www/index.html");
                rel = "index.html";
            } catch (Exception fatal) {
                return null;
            }
        }
        java.util.Map<String, String> headers = new java.util.HashMap<>();
        headers.put("Cache-Control", "no-cache");
        String mime = bundledMime(rel);
        String encoding = isBinaryAsset(rel) ? null : "UTF-8";
        return new WebResourceResponse(mime, encoding, 200, "OK", headers, in);
    }

    private boolean isBinaryAsset(String name) {
        String n = name.toLowerCase(java.util.Locale.ROOT);
        return n.endsWith(".png") || n.endsWith(".jpg") || n.endsWith(".jpeg")
                || n.endsWith(".gif") || n.endsWith(".webp") || n.endsWith(".ico")
                || n.endsWith(".woff") || n.endsWith(".woff2") || n.endsWith(".ttf")
                || n.endsWith(".mp3") || n.endsWith(".m4a") || n.endsWith(".flac");
    }

    private String bundledMime(String name) {
        String n = name.toLowerCase(java.util.Locale.ROOT);
        if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html";
        if (n.endsWith(".js")) return "application/javascript";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".webmanifest")) return "application/manifest+json";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".ico")) return "image/x-icon";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".woff")) return "font/woff";
        if (n.endsWith(".ttf")) return "font/ttf";
        return "application/octet-stream";
    }

    private void flushCmd() {
        if (pendingCmd == null) return;
        final String cmd = pendingCmd;
        pendingCmd = null;
        main.postDelayed(new Runnable() {
            @Override public void run() {
                if (Ctl.wv != null) Ctl.cmd(MainActivity.this, cmd);
            }
        }, 1500);
    }

    /** 从网易云 / QQ 音乐等 App 分享文本或链接进来。 */
    private String extractShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return null;
        String type = intent.getType();
        if (type == null || !type.startsWith("text/")) return null;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        String title = intent.getStringExtra(Intent.EXTRA_TITLE);
        if (text == null || text.trim().isEmpty()) text = subject;
        if (text == null || text.trim().isEmpty()) text = title;
        if (text == null) return null;
        text = text.trim();
        return text.length() > 4000 ? text.substring(0, 4000) : text;
    }

    private void flushShare() {
        if (pendingShare == null) return;
        final String text = pendingShare;
        pendingShare = null;
        final String js = "(function(){try{if(window.LiutiShare&&typeof LiutiShare.receive==='function')"
                + "{return LiutiShare.receive(" + JSONObject.quote(text) + ")!==false;}"
                + "return false;}catch(e){return false;}})()";
        main.postDelayed(new Runnable() {
            @Override public void run() {
                Ctl.evalJs(js);
            }
        }, 1300);
    }

    private void maybeAskNotification() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                try {
                    requestPermissions(new String[]{
                            android.Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
                } catch (Exception ignored) {}
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        /* 从悬浮窗权限页返回后，若之前开着歌词则自动补上 */
        if (Prefs.floatWanted(this)) FloatLyric.enable(this, true);
        main.postDelayed(new Runnable() {
            @Override public void run() {
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.LiutiFloat&&LiutiFloat.resume&&LiutiFloat.resume()", null);
                }
            }
        }, 500);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getStringExtra("cmd") != null) {
            pendingCmd = intent.getStringExtra("cmd");
            flushCmd();
        }
        if (intent != null) {
            String share = extractShare(intent);
            if (share != null) {
                pendingShare = share;
                flushShare();
            }
        }
    }

    private boolean handleUrl(String url) {
        if (url == null) return false;
        if (url.startsWith("http://") || url.startsWith("https://")) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            Toast.makeText(this, "无法打开该链接", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    results = new Uri[n];
                    for (int i = 0; i < n; i++) results[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView != null && webView.canGoBack()) {
            webView.goBack();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            long now = System.currentTimeMillis();
            if (now - lastBackTime > 2000) {
                lastBackTime = now;
                Toast.makeText(this, "再按一次退出", Toast.LENGTH_SHORT).show();
                return true;
            }
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        Ctl.wv = null;
        if (webView != null) {
            webView.setWebChromeClient(null);
            webView.loadUrl("about:blank");
            webView.destroy();
        }
        super.onDestroy();
    }
}

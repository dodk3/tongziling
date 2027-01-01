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
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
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
    private View errorView;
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

        errorView = createErrorView();
        root.addView(errorView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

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
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " LiutiMusic/" + Bridge.VERSION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        }
        CookieManager.getInstance().setAcceptCookie(true);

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
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                errorView.setVisibility(View.GONE);
                progressBar.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setVisibility(View.GONE);
                flushCmd();
                flushShare();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        android.webkit.WebResourceError error) {
                if (request != null && request.isForMainFrame()) showError();
            }

            @Override
            public void onReceivedError(WebView view, int errorCode,
                                        String description, String failingUrl) {
                if (failingUrl != null && failingUrl.startsWith(START_URL)) showError();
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
                    Intent i = params.createIntent();
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(i, REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "没有可用的文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });

        // 每次从桌面启动都回到流体云首页，不恢复上次停留的子页面（例如音游/短片）
        webView.loadUrl(START_URL);

        pendingCmd = getIntent() != null ? getIntent().getStringExtra("cmd") : null;
        pendingShare = extractShare(getIntent());
        maybeAskNotification();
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
            Intent intent;
            if (url.startsWith("intent://")) {
                intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                if (intent == null) return true;
                if (intent.resolveActivity(getPackageManager()) == null) {
                    String fallback = intent.getStringExtra("browser_fallback_url");
                    if (fallback != null && fallback.startsWith("http")) {
                        webView.loadUrl(fallback);
                        return true;
                    }
                    return true;
                }
            } else {
                intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法打开该链接", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private View createErrorView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(30), dp(30), dp(30), dp(30));
        box.setBackgroundColor(Color.parseColor("#0A0B0F"));
        box.setVisibility(View.GONE);

        TextView title = new TextView(this);
        title.setText("网络连接失败");
        title.setTextColor(Color.WHITE);
        title.setTextSize(22);
        title.getPaint().setFakeBoldText(true);
        title.setGravity(Gravity.CENTER);

        TextView desc = new TextView(this);
        desc.setText("检查网络或海上弱网后重试，当前播放服务不会被主动关闭。");
        desc.setTextColor(Color.parseColor("#9AA7BA"));
        desc.setTextSize(13);
        desc.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams dLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        dLp.topMargin = dp(10);
        dLp.bottomMargin = dp(22);
        desc.setLayoutParams(dLp);

        Button retry = new Button(this);
        retry.setText("重新加载");
        retry.setTextColor(Color.WHITE);
        retry.setBackgroundColor(Color.parseColor("#2F7BF6"));
        retry.setPadding(dp(22), dp(10), dp(22), dp(10));
        retry.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { retryLoad(); }
        });

        box.addView(title);
        box.addView(desc);
        box.addView(retry);
        return box;
    }

    private void showError() {
        if (errorView != null) errorView.setVisibility(View.VISIBLE);
        if (progressBar != null) progressBar.setVisibility(View.GONE);
    }

    private void retryLoad() {
        if (errorView != null) errorView.setVisibility(View.GONE);
        if (webView != null) webView.loadUrl(START_URL);
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && errorView != null
                && errorView.getVisibility() == View.VISIBLE) {
            retryLoad();
            return true;
        }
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

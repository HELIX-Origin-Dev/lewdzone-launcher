package com.helixorigin.lewdzone.launcher;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import java.io.ByteArrayInputStream;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

public class SafeDownloadActivity extends AppCompatActivity {

    public static final String EXTRA_URL = "url";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ADBLOCK = "adBlockEnabled";

    public static final String RESULT_URL = "url";
    public static final String RESULT_USER_AGENT = "userAgent";
    public static final String RESULT_COOKIES = "cookies";
    public static final String RESULT_FILENAME = "suggestedFileName";

    private static final List<String> BLOCKED_DOMAINS = Arrays.asList(
        "clickadu",
        "juicyads",
        "exoclick",
        "exosrv",
        "realsrv",
        "popads",
        "popcash",
        "propellerads",
        "hilltopads",
        "adsterra",
        "trafficjunky",
        "tsyndicate",
        "plugrush",
        "magsrv",
        "doubleclick.net",
        "googlesyndication.com",
        "googleadservices.com",
        "chaturbate.com",
        "stripchat.com",
        "bongacams.com",
        "myavlive.com",
        "jerkmate.com",
        "camsoda.com",
        "adskeeper",
        "mgid.com",
        "outbrain.com",
        "taboola.com"
    );

    private WebView webView;
    private boolean adBlockEnabled = true;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        String targetUrl = getIntent().getStringExtra(EXTRA_URL);
        String titleText = getIntent().getStringExtra(EXTRA_TITLE);
        adBlockEnabled = getIntent().getBooleanExtra(EXTRA_ADBLOCK, true);

        if (targetUrl == null || (!targetUrl.startsWith("https://") && !targetUrl.startsWith("http://"))) {
            setResult(RESULT_CANCELED);
            finish();
            return;
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0B0C12"));

        // Android 15+ Edge-to-Edge system bar insets
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.parseColor("#131520"));
        int padH = dp(12);
        int padV = dp(10);
        header.setPadding(padH, padV, padH, padV);

        TextView titleView = new TextView(this);
        titleView.setText(titleText != null ? titleText : "Safe Download View");
        titleView.setTextColor(Color.parseColor("#F4F5F8"));
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        titleView.setSingleLine(true);
        header.addView(titleView, new LinearLayout.LayoutParams(
            0,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            1f
        ));

        Button closeBtn = new Button(this);
        closeBtn.setText("Close");
        closeBtn.setTextColor(Color.WHITE);
        closeBtn.setBackgroundColor(Color.parseColor("#2A2F45"));
        closeBtn.setOnClickListener(v -> {
            setResult(RESULT_CANCELED);
            finish();
        });
        header.addView(closeBtn);

        root.addView(header, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        webView = new WebView(this);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setSupportMultipleWindows(false);
        ws.setJavaScriptCanOpenWindowsAutomatically(false);
        ws.setLoadWithOverviewMode(true);
        ws.setUseWideViewPort(true);

        // Hardened Android 10–16 WebView security settings
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ws.setSafeBrowsingEnabled(true);
        }

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (adBlockEnabled && request != null && request.getUrl() != null) {
                    String host = request.getUrl().getHost();
                    if (host != null && isBlockedHost(host)) {
                        LewdZoneNativePlugin.emitAdBlockedStatic(host, "AdShield mobile rule");
                        return new WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            new ByteArrayInputStream(new byte[0])
                        );
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return false;
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
                if (!scheme.equals("https") && !scheme.equals("http")) {
                    return true;
                }
                String host = uri.getHost();
                if (adBlockEnabled && host != null && isBlockedHost(host)) {
                    LewdZoneNativePlugin.emitAdBlockedStatic(host, "Blocked ad redirect");
                    return true;
                }
                return false;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) {
                return;
            }
            String cookies = CookieManager.getInstance().getCookie(url);
            String suggested = URLUtil.guessFileName(url, contentDisposition, mimetype);

            Intent result = new Intent();
            result.putExtra(RESULT_URL, url);
            result.putExtra(RESULT_USER_AGENT, userAgent);
            result.putExtra(RESULT_COOKIES, cookies != null ? cookies : "");
            result.putExtra(RESULT_FILENAME, suggested);
            setResult(RESULT_OK, result);
            finish();
        });

        root.addView(webView, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        ));

        setContentView(root);
        webView.loadUrl(targetUrl);
    }

    private boolean isBlockedHost(String host) {
        String lower = host.toLowerCase(Locale.ROOT);
        for (String blocked : BLOCKED_DOMAINS) {
            if (lower.contains(blocked)) {
                return true;
            }
        }
        return false;
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }
}

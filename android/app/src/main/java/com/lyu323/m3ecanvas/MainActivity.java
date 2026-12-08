package com.lyu323.m3ecanvas;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewFeature;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * 单 Activity 的 WebView 壳：页面资源全部来自 APK 内的 assets/web，离线可用。
 *
 * 除了把站点跑起来，这里补齐了 WebView 默认做不到的几件事：
 * 选文件（含拍照）、导出落盘、分享、外链、返回键、剪贴板、系统栏安全区，
 * 以及一个原生设置面板（桌面视口 / 界面大小 / 方向锁 / 清缓存 / 更新）。
 */
public class MainActivity extends Activity {

    private static final String SITE = "https://appassets.androidplatform.net";
    private static final String START = SITE + "/index.html";
    private static final String BG = "#FEF7FF";
    private static final String REPO_URL = "https://github.com/lyu323/m3e-canvas-offline/releases";

    private static final String PREFS = "m3e";
    private static final String K_DESKTOP = "desktop";
    private static final String K_PORTRAIT = "portrait";
    private static final String K_ZOOM = "zoom";

    private static final int REQ_FILE = 1001;
    private static final int REQ_WRITE = 1002;

    private WebView web;
    private WebViewAssetLoader loader;
    private SharedPreferences prefs;

    private ValueCallback<Uri[]> fileCallback;
    private Uri cameraUri;
    private Runnable pendingWriteAction;

    @SuppressLint({"SetJavaScriptEnabled"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.setBackgroundColor(Color.parseColor(BG));

        web = new WebView(this);
        web.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setBackgroundColor(Color.parseColor(BG));
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        root.addView(web);
        root.addView(buildSettingsButton());
        setContentView(root);

        applyWindowBars(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setGeolocationEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setTextZoom(100);
        // 桌面视口下要靠双指缩放操作三栏编辑器，这里必须放开 zoom
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        // 滚动时把不可见区域预栅格化，长列表下更跟手
        s.setOffscreenPreRaster(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, false);
        }

        loader = new WebViewAssetLoader.Builder()
                .setDomain("appassets.androidplatform.net")
                .addPathHandler("/", new SpaPathHandler(this))
                .build();

        web.addJavascriptInterface(new NativeBridge(this), "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return route(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                // 原生开关与网页开关可能不同步（例如用户清过站点数据），这里补一次
                if (prefs.getBoolean(K_DESKTOP, false)) {
                    view.evaluateJavascript(
                            "(function(){try{if(localStorage.getItem('m3e:desktop')!=='1'){localStorage.setItem('m3e:desktop','1');location.reload();}}catch(e){}})()",
                            null);
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                return openPicker(params);
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                request.deny();
            }
        });

        web.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                openExternal(url);
            }
        });

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            WebView.setWebContentsDebuggingEnabled(false);
        }

        applyOrientation();

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(START);
        }
    }

    /** 右下角半透明齿轮：打开原生设置面板（做小做淡，尽量不挡画布） */
    private View buildSettingsButton() {
        int size = dp(36);
        ImageView button = new ImageView(this);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(size, size);
        lp.gravity = Gravity.BOTTOM | Gravity.END;
        lp.setMargins(0, 0, dp(8), dp(104));
        button.setLayoutParams(lp);
        button.setImageResource(android.R.drawable.ic_menu_manage);
        button.setAlpha(0.38f);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(0xE6FFFFFF);
        bg.setStroke(dp(1), 0x33807A8A);
        button.setBackground(bg);
        button.setPadding(dp(8), dp(8), dp(8), dp(8));
        button.setContentDescription("设置");
        button.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showSettings();
            }
        });
        return button;
    }

    /**
     * Android 15 起强制 edge-to-edge，WebView 会顶到状态栏下面（顶栏被时间电量压住）。
     * 这里显式接管系统栏，把高度换成 padding，内容就落在安全区内。
     */
    private void applyWindowBars(final View root) {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            getWindow().setStatusBarColor(Color.parseColor(BG));
            getWindow().setNavigationBarColor(Color.parseColor(BG));
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                int top;
                int bottom;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    android.graphics.Insets bars = insets.getInsets(
                            WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                    top = bars.top;
                    // 键盘弹出时把底部让给输入法，页面才不会被挡住
                    bottom = Math.max(bars.bottom, ime.bottom);
                } else {
                    top = insets.getSystemWindowInsetTop();
                    bottom = insets.getSystemWindowInsetBottom();
                }
                view.setPadding(0, top, 0, bottom);
                return insets;
            }
        });
    }

    private int dp(int value) {
        return Math.round(getResources().getDisplayMetrics().density * value);
    }

    private void applyOrientation() {
        boolean portrait = prefs.getBoolean(K_PORTRAIT, true);
        setRequestedOrientation(portrait
                ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    }

    private void showSettings() {
        final boolean desktop = prefs.getBoolean(K_DESKTOP, false);
        final boolean portrait = prefs.getBoolean(K_PORTRAIT, true);
        final String zoom = prefs.getString(K_ZOOM, "normal");
        final String[] items = {
                "桌面完整编辑器：" + (desktop ? "开" : "关"),
                "界面大小：" + zoomLabel(zoom),
                "锁定竖屏：" + (portrait ? "开" : "关"),
                "清除本机设计稿",
                "检查更新 / 打开仓库",
                "关于",
        };
        new AlertDialog.Builder(this)
                .setTitle("M3E Canvas 设置")
                .setItems(items, (dialog, which) -> {
                    switch (which) {
                        case 0:
                            toggleDesktop(!desktop);
                            break;
                        case 1:
                            cycleZoom(zoom);
                            break;
                        case 2:
                            prefs.edit().putBoolean(K_PORTRAIT, !portrait).apply();
                            applyOrientation();
                            toast(!portrait ? "已锁定竖屏" : "已允许旋转");
                            break;
                        case 3:
                            confirmClear();
                            break;
                        case 4:
                            openExternal(REPO_URL);
                            break;
                        default:
                            showAbout();
                            break;
                    }
                })
                .setNegativeButton("关闭", null)
                .show();
    }

    private void toggleDesktop(boolean on) {
        prefs.edit().putBoolean(K_DESKTOP, on).apply();
        toast(on ? "桌面模式：双指缩放操作完整编辑器" : "已切回手机简化版");
        web.evaluateJavascript("window.__m3e && window.__m3e.setDesktopMode(" + (on ? "true" : "false") + ")", null);
    }

    private String zoomLabel(String zoom) {
        if ("small".equals(zoom)) return "小";
        if ("large".equals(zoom)) return "大";
        return "中";
    }

    /** 小 → 中 → 大 循环，仅桌面模式生效，切完自动重载 */
    private void cycleZoom(String current) {
        String next = "small".equals(current) ? "normal" : ("normal".equals(current) ? "large" : "small");
        prefs.edit().putString(K_ZOOM, next).apply();
        toast("界面大小：" + zoomLabel(next));
        web.evaluateJavascript("window.__m3e && window.__m3e.setZoom('" + next + "')", null);
    }

    private void confirmClear() {
        new AlertDialog.Builder(this)
                .setTitle("清除本机设计稿")
                .setMessage("会删除这台设备上保存的全部画布与设置，且无法恢复。")
                .setPositiveButton("清除", (d, w) -> {
                    web.evaluateJavascript("window.__m3e && window.__m3e.clearLocal()", null);
                    prefs.edit().clear().apply();
                    toast("已清除");
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showAbout() {
        String version = "1.3.0";
        try {
            version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException ignored) {
        }
        new AlertDialog.Builder(this)
                .setTitle("关于")
                .setMessage("M3E Canvas 离线版 " + version
                        + "\n\n基于 lnkiai/m3e-canvas（MIT）改造，资源全部内置，断网可用。"
                        + "\n桌面模式下渲染 1280 宽的完整三栏编辑器；字太小就调“界面大小”，"
                        + "需要时用双指缩放、拖动平移。")
                .setPositiveButton("知道了", null)
                .show();
    }

    private boolean openPicker(WebChromeClient.FileChooserParams params) {
        try {
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            pick.setType("*/*");
            String[] accept = params == null ? null : params.getAcceptTypes();
            if (accept != null) {
                List<String> types = new ArrayList<>();
                for (String t : accept) {
                    if (t != null && !t.trim().isEmpty()) types.add(t.trim());
                }
                if (!types.isEmpty()) {
                    pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
                    pick.setType(types.size() == 1 ? types.get(0) : "*/*");
                }
            }
            if (params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }

            Intent chooser = Intent.createChooser(pick, "选择图片");
            Intent capture = buildCaptureIntent();
            if (capture != null) {
                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{capture});
            }
            startActivityForResult(chooser, REQ_FILE);
            return true;
        } catch (ActivityNotFoundException e) {
            fileCallback = null;
            toast("没有可用的文件选择器");
            return false;
        }
    }

    /** 顺带给一个「拍照」入口：网页里的上传按钮现在能直接调相机 */
    private Intent buildCaptureIntent() {
        try {
            File dir = new File(getCacheDir(), "photos");
            if (!dir.exists() && !dir.mkdirs()) return null;
            File photo = new File(dir, "shot-" + System.currentTimeMillis() + ".jpg");
            cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".files", photo);
            Intent capture = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            capture.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
            capture.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (capture.resolveActivity(getPackageManager()) == null) return null;
            return capture;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** 站内跳转留在 WebView，站外链接交给浏览器打开 */
    private boolean route(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        String host = uri.getHost() == null ? "" : uri.getHost();
        if (("https".equals(scheme) || "http".equals(scheme)) && "appassets.androidplatform.net".equals(host)) {
            return false;
        }
        if ("http".equals(scheme) || "https".equals(scheme) || "mailto".equals(scheme)) {
            openExternal(uri.toString());
            return true;
        }
        return false;
    }

    void openExternal(String url) {
        if (url == null || url.trim().isEmpty()) return;
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(view);
        } catch (ActivityNotFoundException e) {
            toast("没有可以打开该链接的应用");
        }
    }

    void toast(final String message) {
        if (message == null) return;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show();
            }
        });
    }

    void copyText(final String text) {
        if (text == null) return;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("M3E Canvas", text));
                    Toast.makeText(MainActivity.this, "已复制", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    void startChooser(final Intent intent, final String title) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    startActivity(Intent.createChooser(intent, title));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "没有可用的分享目标", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    /** 落盘；Android 9 及以下需要写外部存储权限，先申请再重试 */
    void saveToDevice(final String name, final String mime, final byte[] data) {
        if (data == null || data.length == 0) {
            toast("没有可保存的内容");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            pendingWriteAction = new Runnable() {
                @Override
                public void run() {
                    writeNow(name, mime, data);
                }
            };
            requestPermissions(new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_WRITE);
            return;
        }
        writeNow(name, mime, data);
    }

    private void writeNow(String name, String mime, byte[] data) {
        try {
            final String where = NativeBridge.writeFile(this, name, mime, data);
            toast(where);
        } catch (IOException | SecurityException e) {
            toast("保存失败：" + e.getClass().getSimpleName());
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_WRITE && pendingWriteAction != null) {
            pendingWriteAction.run();
            pendingWriteAction = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback != null) {
                Uri[] result = null;
                if (resultCode == RESULT_OK) {
                    if (data != null && data.getClipData() != null) {
                        ClipData clip = data.getClipData();
                        result = new Uri[clip.getItemCount()];
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            result[i] = clip.getItemAt(i).getUri();
                        }
                    } else if (data != null && data.getData() != null) {
                        result = new Uri[]{data.getData()};
                    } else if (cameraUri != null) {
                        // 拍照回来时 data 是空的，文件在预先给好的 Uri 里
                        result = new Uri[]{cameraUri};
                    }
                }
                fileCallback.onReceiveValue(result);
                fileCallback = null;
                cameraUri = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            ViewGroup parent = (ViewGroup) web.getParent();
            if (parent != null) parent.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}

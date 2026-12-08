package com.lyu323.m3ecanvas;

import android.content.Context;
import android.webkit.WebResourceResponse;

import androidx.webkit.WebViewAssetLoader;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * 把 APK 内 assets/web 下的静态站点映射成 https 源。
 *
 * 两个必须处理的点：
 * 1. 站点根目录是 assets/web，所有请求路径都要补这个前缀；
 * 2. Next.js 静态导出是目录式路由（/projects/ 对应 web/projects/index.html），
 *    纯 AssetsPathHandler 会 404，所以这里自己做 index.html 回落。
 */
public class SpaPathHandler implements WebViewAssetLoader.PathHandler {

    private static final String ROOT = "web/";

    private static final Map<String, String> MIME = new HashMap<>();

    static {
        MIME.put("html", "text/html");
        MIME.put("js", "text/javascript");
        MIME.put("mjs", "text/javascript");
        MIME.put("css", "text/css");
        MIME.put("json", "application/json");
        MIME.put("webmanifest", "application/manifest+json");
        MIME.put("txt", "text/plain");
        MIME.put("md", "text/markdown");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("jpeg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("ico", "image/x-icon");
        MIME.put("woff2", "font/woff2");
        MIME.put("woff", "font/woff");
        MIME.put("ttf", "font/ttf");
        MIME.put("map", "application/json");
    }

    private final Context context;

    public SpaPathHandler(Context context) {
        this.context = context.getApplicationContext();
    }

    private static String normalize(String path) {
        String p = path == null ? "" : path;
        if (p.startsWith("/")) p = p.substring(1);
        int cut = p.indexOf('?');
        if (cut >= 0) p = p.substring(0, cut);
        cut = p.indexOf('#');
        if (cut >= 0) p = p.substring(0, cut);
        return p;
    }

    private static boolean looksLikeFile(String p) {
        int slash = p.lastIndexOf('/');
        String last = slash >= 0 ? p.substring(slash + 1) : p;
        return last.contains(".");
    }

    private static String mimeOf(String p) {
        int dot = p.lastIndexOf('.');
        if (dot < 0) return "application/octet-stream";
        String ext = p.substring(dot + 1).toLowerCase();
        String m = MIME.get(ext);
        return m == null ? "application/octet-stream" : m;
    }

    private InputStream open(String assetPath) {
        try {
            return context.getAssets().open(ROOT + assetPath);
        } catch (IOException e) {
            return null;
        }
    }

    private WebResourceResponse serve(String assetPath) {
        InputStream in = open(assetPath);
        if (in == null) return null;
        Map<String, String> headers = new HashMap<>();
        // 静态资源名带内容指纹，可以放心长缓存；入口文件不缓存
        if (assetPath.startsWith("nextassets/static/")) {
            headers.put("Cache-Control", "public, max-age=31536000, immutable");
        } else {
            headers.put("Cache-Control", "no-cache");
        }
        return new WebResourceResponse(mimeOf(assetPath), null, 200, "OK", headers, in);
    }

    @Override
    public WebResourceResponse handle(String path) {
        String p = normalize(path);

        if (p.isEmpty()) p = "index.html";
        else if (p.endsWith("/")) p = p + "index.html";
        else if (!looksLikeFile(p)) p = p + "/index.html";

        WebResourceResponse res = serve(p);
        if (res != null) return res;

        // 目录式路由直接命中失败时，再按目录补一次 index.html
        if (looksLikeFile(p)) {
            res = serve(p + "/index.html");
            if (res != null) return res;
        }

        // 其余未知路径交给前端路由，统一回首页
        if (!"index.html".equals(p)) {
            res = serve("index.html");
            if (res != null) return res;
        }
        return null;
    }
}

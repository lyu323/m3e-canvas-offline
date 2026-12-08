package com.lyu323.m3ecanvas;

import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/**
 * 网页与原生之间的桥。网页里通过 window.Android 调用。
 *
 * 导出、分享、剪贴板这些能力在 WebView 里默认是哑的：
 * blob 下载不会落盘，navigator.share 不存在，分享链接还会带着
 * appassets.androidplatform.net 这种别人打不开的域名。这里逐条补齐。
 */
public class NativeBridge {

    /** 导出图片可能有好几 MB，base64 分片传，避免单次 JS 接口调用撑爆内存 */
    private static final int CHUNK_LIMIT = 512 * 1024;

    private final MainActivity activity;
    private ByteArrayOutputStream pending;
    private String pendingName;
    private String pendingMime;

    NativeBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public boolean isNative() {
        return true;
    }

    /** 分享链接对外应该指向公开站点，而不是包内的虚拟域名 */
    @JavascriptInterface
    public String publicOrigin() {
        return "https://lnkiai.github.io/m3e-canvas";
    }

    /** 设置面板里显示版本号 */
    @JavascriptInterface
    public String appVersion() {
        try {
            return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "1.2.0";
        }
    }

    @JavascriptInterface
    public void toast(final String message) {
        activity.toast(message);
    }

    @JavascriptInterface
    public void copyText(final String text) {
        activity.copyText(text);
    }

    @JavascriptInterface
    public void shareText(final String text, final String title) {
        if (text == null || text.trim().isEmpty()) return;
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        if (title != null && !title.trim().isEmpty()) {
            send.putExtra(Intent.EXTRA_SUBJECT, title);
        }
        activity.startChooser(send, title == null ? "分享" : title);
    }

    @JavascriptInterface
    public void openExternal(final String url) {
        activity.openExternal(url);
    }

    @JavascriptInterface
    public void saveFileStart(final String name, final String mime) {
        pending = new ByteArrayOutputStream();
        pendingName = name;
        pendingMime = mime;
    }

    @JavascriptInterface
    public void saveFileChunk(final String base64Chunk) {
        if (pending == null || base64Chunk == null) return;
        try {
            byte[] bytes = Base64.decode(base64Chunk, Base64.DEFAULT);
            if (pending.size() + bytes.length <= CHUNK_LIMIT * 128) {
                pending.write(bytes);
            }
        } catch (IllegalArgumentException | IOException ignored) {
        }
    }

    @JavascriptInterface
    public void saveFileEnd() {
        if (pending == null) return;
        final byte[] data = pending.toByteArray();
        final String name = pendingName;
        final String mime = pendingMime;
        pending = null;
        pendingName = null;
        pendingMime = null;
        activity.saveToDevice(name, mime, data);
    }

    @JavascriptInterface
    public void saveFile(final String name, final String mime, final String base64) {
        try {
            byte[] data = Base64.decode(stripDataUrl(base64), Base64.DEFAULT);
            activity.saveToDevice(name, mime, data);
        } catch (IllegalArgumentException e) {
            activity.toast("保存失败：文件内容无法解析");
        }
    }

    static String stripDataUrl(String value) {
        if (value == null) return "";
        int comma = value.indexOf(',');
        if (value.startsWith("data:") && comma > 0) return value.substring(comma + 1);
        return value;
    }

    /** 写到系统下载/图片目录，其它应用也能看到 */
    static String writeFile(Context context, String name, String mime, byte[] data) throws IOException {
        String safeName = (name == null || name.trim().isEmpty()) ? defaultName(mime) : name.trim();
        safeName = safeName.replaceAll("[\\\\/:*?\"<>|]", "_");
        boolean image = mime != null && mime.startsWith("image/");

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime == null ? "application/octet-stream" : mime);
            String collection = image
                    ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI.toString()
                    : MediaStore.Downloads.EXTERNAL_CONTENT_URI.toString();
            values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                    image ? Environment.DIRECTORY_PICTURES + "/M3E Canvas" : Environment.DIRECTORY_DOWNLOADS);
            Uri uri = context.getContentResolver().insert(Uri.parse(collection), values);
            if (uri == null) throw new IOException("无法创建文件");
            try (OutputStream out = context.getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new IOException("无法写入文件");
                out.write(data);
            }
            return image ? "已保存到相册 / M3E Canvas" : "已保存到 下载/" + safeName;
        }

        File dir = image
                ? new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "M3E Canvas")
                : Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.exists() && !dir.mkdirs()) {
            dir = context.getExternalFilesDir(null);
        }
        File out = new File(dir, safeName);
        try (FileOutputStream fos = new FileOutputStream(out)) {
            fos.write(data);
        }
        return "已保存到 " + out.getAbsolutePath();
    }

    private static String defaultName(String mime) {
        String ext = "bin";
        if (mime != null) {
            if (mime.contains("png")) ext = "png";
            else if (mime.contains("jpeg") || mime.contains("jpg")) ext = "jpg";
            else if (mime.contains("webp")) ext = "webp";
            else if (mime.contains("svg")) ext = "svg";
            else if (mime.contains("json")) ext = "json";
            else if (mime.contains("markdown")) ext = "md";
            else if (mime.contains("plain")) ext = "txt";
            else if (mime.contains("pdf")) ext = "pdf";
        }
        return "m3e-canvas-" + System.currentTimeMillis() + "." + ext;
    }
}

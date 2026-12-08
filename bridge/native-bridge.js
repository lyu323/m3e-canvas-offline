/* 原生桥：补齐 WebView 里天然缺失的几件事。
 * 这里的代码只在 window.Android 存在时生效，普通浏览器打开时整段空转，
 * 所以同一份静态产物既能给网站用，也能给 APK 用。 */
(function () {
  "use strict";

  /* 1.4.0 起手机走自适应布局：视口就是设备宽度，缩放桌面那套（1280 布局视口、
   * 界面大小倍数）已整体移除，老版本残留在本地的 m3e:desktop 不做任何处理。 */

  var app = window.Android;
  if (!app || typeof app.isNative !== "function" || !app.isNative()) return;

  var PUBLIC = (function () {
    try {
      return String(app.publicOrigin() || "").replace(/\/+$/, "");
    } catch (e) {
      return "";
    }
  })();

  var INTERNAL_HOST = "appassets.androidplatform.net";

  /* 包内域名换回公开站点，否则分享出去的链接别人根本打不开 */
  function publicUrl(text) {
    var out = String(text == null ? "" : text);
    if (out.indexOf(INTERNAL_HOST) < 0) return out;
    return out.replace(
      new RegExp("https?://" + INTERNAL_HOST.replace(/\./g, "\\.") + "(/index\\.html)?", "gi"),
      PUBLIC || ""
    );
  }

  function toast(message) {
    try {
      app.toast(String(message));
    } catch (e) {
      /* 忽略 */
    }
  }

  /* ---------- 1. 剪贴板：优先走原生，失败回落浏览器 API ---------- */
  var clipboard = navigator.clipboard;
  if (clipboard && typeof clipboard.writeText === "function") {
    var writeText = clipboard.writeText.bind(clipboard);
    clipboard.writeText = function (text) {
      var fixed = publicUrl(text);
      try {
        app.copyText(fixed);
      } catch (e) {
        /* 回落 */
      }
      return writeText(fixed).catch(function () {
        return Promise.resolve();
      });
    };
  }

  /* ---------- 2. 分享：WebView 里没有 navigator.share ---------- */
  function share(payload) {
    var data = payload || {};
    var text = publicUrl(data.text || data.url || "");
    if (!text) return Promise.resolve();
    try {
      app.shareText(text, data.title || "M3E Canvas");
    } catch (e) {
      return Promise.reject(e);
    }
    return Promise.resolve();
  }
  try {
    navigator.share = share;
    if (!navigator.canShare) {
      navigator.canShare = function () {
        return true;
      };
    }
  } catch (e) {
    window.__m3eShare = share;
  }

  /* ---------- 3. 导出：blob 链接点下载在 WebView 里不会落盘 ---------- */
  function base64OfBlob(blob, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var result = String(reader.result || "");
      var comma = result.indexOf(",");
      done(comma > 0 ? result.slice(comma + 1) : "");
    };
    reader.onerror = function () {
      done("");
    };
    reader.readAsDataURL(blob);
  }

  var CHUNK = 96 * 1024;

  function sendFile(name, mime, base64) {
    try {
      if (typeof app.saveFileStart === "function" && typeof app.saveFileChunk === "function") {
        app.saveFileStart(name, mime);
        for (var i = 0; i < base64.length; i += CHUNK) {
          app.saveFileChunk(base64.slice(i, i + CHUNK));
        }
        app.saveFileEnd();
        return;
      }
      if (typeof app.saveFile === "function") app.saveFile(name, mime, base64);
    } catch (e) {
      toast("保存失败：" + e);
    }
  }

  function saveBlob(blob, name) {
    var mime = blob.type || "application/octet-stream";
    base64OfBlob(blob, function (base64) {
      if (!base64) {
        toast("读取文件内容失败");
        return;
      }
      sendFile(name || "m3e-canvas", mime, base64);
    });
  }

  function nameFrom(link) {
    var name = link.getAttribute("download") || "";
    if (!name || name === "true") name = "m3e-canvas-" + Date.now();
    return name;
  }

  document.addEventListener(
    "click",
    function (event) {
      var target = event.target;
      var link = target && target.closest ? target.closest("a[download]") : null;
      if (!link) return;
      var href = link.getAttribute("href") || "";
      if (href.indexOf("blob:") !== 0 && href.indexOf("data:") !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      var name = nameFrom(link);
      if (href.indexOf("data:") === 0) {
        var comma = href.indexOf(",");
        var head = href.slice(0, comma);
        var mime = head.slice(5).split(";")[0] || "application/octet-stream";
        sendFile(name, mime, href.slice(comma + 1));
        return;
      }
      fetch(href)
        .then(function (res) {
          return res.blob();
        })
        .then(function (blob) {
          saveBlob(blob, name);
        })
        .catch(function () {
          toast("导出失败，请重试");
        });
    },
    true
  );

  var open = window.open;
  window.open = function (url) {
    if (url && String(url).indexOf(INTERNAL_HOST) < 0 && /^https?:/i.test(String(url))) {
      try {
        app.openExternal(String(url));
        return null;
      } catch (e) {
        /* 回落 */
      }
    }
    return open ? open.apply(window, arguments) : null;
  };

  window.__m3e = {
    clearLocal: function () {
      try {
        localStorage.clear();
      } catch (e) {
        /* 忽略 */
      }
      try {
        if (indexedDB && indexedDB.databases) {
          indexedDB.databases().then(function (dbs) {
            (dbs || []).forEach(function (db) {
              if (db && db.name) indexedDB.deleteDatabase(db.name);
            });
            location.reload();
          });
          return;
        }
      } catch (e) {
        /* 忽略 */
      }
      location.reload();
    },
    version: function () {
      try {
        return String(app.appVersion ? app.appVersion() : "");
      } catch (e) {
        return "";
      }
    },
  };

  window.__M3E_NATIVE__ = true;
})();

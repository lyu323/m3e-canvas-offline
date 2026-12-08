/* 原生桥：补齐 WebView 里天然缺失的几件事。
 * 这里的代码只在 window.Android 存在时生效，普通浏览器打开时整段空转，
 * 所以同一份静态产物既能给网站用，也能给 APK 用。 */
(function () {
  "use strict";

  /* ---------- 0. 桌面视口：让手机上也能出完整三栏编辑器 ----------
   * 上游用媒体查询判断设备：宽度 ≤840 或 粗指针 ≤1024 就切成手机简化版。
   * 这里把布局视口改成 1280，媒体查询自然不再命中，三栏编辑器就出来了。 */
  var DESKTOP_KEY = "m3e:desktop";
  var ZOOM_KEY = "m3e:zoom";
  var DEVICE_VIEW = "width=device-width, initial-scale=1, viewport-fit=cover";

  /* 布局宽度的第一手由 inject-bridge 在解析阶段用 document.write 写好；
   * 但 Next 水合时会重新插一条 device-width 的 viewport，把布局打回手机版，
   * 所以这里再守一道：水合之后谁改就改回来。 */
  function desktopOn() {
    try {
      return localStorage.getItem(DESKTOP_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  /* 界面大小：小 / 中 / 大，换算成缩放倍数。1280 是上游三栏布局的舒适宽度，
   * 设备越窄倍数越小；觉得字小就在设置里切到「大」。 */
  var ZOOM_FACTOR = { small: 0.85, normal: 1.0, large: 1.3 };

  function zoomFactor() {
    try {
      return ZOOM_FACTOR[localStorage.getItem(ZOOM_KEY)] || ZOOM_FACTOR.normal;
    } catch (e) {
      return ZOOM_FACTOR.normal;
    }
  }

  function desktopView() {
    var screenWidth = (window.screen && window.screen.width) || window.innerWidth || 390;
    var scale = Math.min(1, (screenWidth / 1280) * zoomFactor());
    return "width=1280, initial-scale=" + scale.toFixed(3) +
      ", minimum-scale=0.2, maximum-scale=3, user-scalable=yes, viewport-fit=cover";
  }

  /* 桌面模式下补几刀样式：去掉页面级横向滚动条（拖动由视觉视口接管），
   * 细滚动条不抢眼，输入时不因自动缩放而跳动。 */
  var STYLE_ID = "m3e-desktop-style";
  var DESKTOP_CSS = [
    'html[data-m3e-view="desktop"]{overflow-x:hidden;overscroll-behavior-x:none;',
    "-webkit-text-size-adjust:100%;text-size-adjust:100%;}",
    'html[data-m3e-view="desktop"] body{overflow-x:hidden;}',
    'html[data-m3e-view="desktop"] ::-webkit-scrollbar{width:6px;height:6px;}',
    'html[data-m3e-view="desktop"] ::-webkit-scrollbar-thumb{',
    "background:rgba(121,116,126,.28);border-radius:3px;}",
    'html[data-m3e-view="desktop"] ::-webkit-scrollbar-track{background:transparent;}',
  ].join("");

  function applyDesktopStyle(on) {
    var existing = document.getElementById(STYLE_ID);
    if (!on) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    if (existing) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = DESKTOP_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function applyViewport() {
    var on = desktopOn();
    document.documentElement.setAttribute("data-m3e-view", on ? "desktop" : "device");
    applyDesktopStyle(on);
    var metas = document.querySelectorAll('meta[name="viewport"]');
    if (!metas.length) return;
    var want = on ? desktopView() : DEVICE_VIEW;
    for (var i = 0; i < metas.length; i++) {
      if (metas[i].getAttribute("content") !== want) metas[i].setAttribute("content", want);
    }
  }

  function watchViewport() {
    applyViewport();
    if (typeof MutationObserver !== "function" || !document.head) return;
    var pending = false;
    var observer = new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        applyViewport();
      });
    });
    observer.observe(document.head, { childList: true, subtree: true });
    window.addEventListener("load", applyViewport);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", watchViewport);
  } else {
    watchViewport();
  }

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

  /* ---------- 4. 供原生设置面板调用 ---------- */
  function zoomLevel() {
    try {
      return localStorage.getItem(ZOOM_KEY) || "normal";
    } catch (e) {
      return "normal";
    }
  }

  window.__m3e = {
    desktopMode: desktopOn,
    setDesktopMode: function (on) {
      try {
        localStorage.setItem(DESKTOP_KEY, on ? "1" : "0");
      } catch (e) {
        /* 忽略 */
      }
      location.reload();
    },
    zoom: zoomLevel,
    setZoom: function (level) {
      try {
        localStorage.setItem(ZOOM_KEY, level || "normal");
      } catch (e) {
        /* 忽略 */
      }
      location.reload();
    },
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

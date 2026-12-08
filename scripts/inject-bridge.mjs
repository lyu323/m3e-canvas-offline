// 把原生桥脚本注入静态产物：导出、分享、剪贴板这些能力由它接线。
//
// 另外在 <head> 里就地写一条视口 meta（而不是事后用 JS 改）：
// WebView 只在首次布局时读 meta viewport，页面加载完再改基本不生效，
// 所以「桌面完整编辑器」这件事必须在解析阶段就决定好。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "upstream/out");
const bridge = path.join(root, "bridge/native-bridge.js");

if (!fs.existsSync(out)) {
  console.error("找不到 upstream/out，请先执行 next build");
  process.exit(1);
}
if (!fs.existsSync(bridge)) {
  console.error("找不到 bridge/native-bridge.js");
  process.exit(1);
}

fs.copyFileSync(bridge, path.join(out, "native-bridge.js"));

const TAG = '<script src="/native-bridge.js" defer></script>';

// 解析阶段决定布局宽度：默认 width=device-width，桌面模式 1280 并缩放到能放下
const VIEWPORT = `<script>/*m3e-viewport*/(function(){var m='width=device-width, initial-scale=1';try{if(localStorage.getItem('m3e:desktop')==='1'){var w=window.innerWidth||390;var s=Math.min(1,w/1280).toFixed(3);m='width=1280, initial-scale='+s+', minimum-scale=0.2, maximum-scale=3, user-scalable=yes';}}catch(e){}document.write('<meta name="viewport" content="'+m+', viewport-fit=cover">');})();</script>`;

function htmlFiles(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...htmlFiles(full));
    else if (entry.name.endsWith(".html")) found.push(full);
  }
  return found;
}

let injected = 0;
let viewport = 0;

for (const file of htmlFiles(out)) {
  const name = path.relative(out, file);
  let html = fs.readFileSync(file, "utf8");
  let changed = false;

  if (!html.includes("m3e-viewport")) {
    const replaced = html.replace(/<meta name="viewport" content="[^"]*"\s*\/?>/, VIEWPORT);
    if (replaced !== html) {
      html = replaced;
      viewport++;
      changed = true;
    } else if (name === "index.html" || name === "404.html") {
      console.warn(`${name} 里没找到 viewport meta，跳过替换`);
    }
  }

  if (!html.includes("native-bridge.js")) {
    const at = html.lastIndexOf("</head>");
    if (at >= 0) {
      html = html.slice(0, at) + TAG + html.slice(at);
      injected++;
      changed = true;
    } else {
      console.warn(`${name} 没有 </head>，跳过注入`);
    }
  }

  if (changed) fs.writeFileSync(file, html);
}

console.log(`原生桥已注入 ${injected} 个页面，视口 meta 已重写 ${viewport} 个页面`);

// 把原生桥脚本注入静态产物：导出、分享、剪贴板这些能力由它接线。
//
// 1.4.0 起不再往 <head> 里写 1280 的桌面视口，只把上游的 viewport 规范成
// width=device-width, viewport-fit=cover（全面屏边缘也铺满）。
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

// 视口就是设备宽度；不再注入 1280 的桌面视口。
const VIEWPORT = `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`;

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

  const replaced = html.replace(/<meta name="viewport" content="[^"]*"\s*\/?>/, VIEWPORT);
  if (replaced !== html) {
    html = replaced;
    viewport++;
    changed = true;
  } else if (name === "index.html" || name === "404.html") {
    console.warn(`${name} 里没找到 viewport meta，跳过替换`);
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

console.log(`原生桥已注入 ${injected} 个页面，视口 meta 已规范 ${viewport} 个页面`);

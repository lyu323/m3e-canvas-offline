// 把原生桥脚本注入静态产物：导出、分享、剪贴板这些能力由它接线。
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
let injected = 0;

for (const name of ["index.html", "404.html"]) {
  const file = path.join(out, name);
  if (!fs.existsSync(file)) continue;
  let html = fs.readFileSync(file, "utf8");
  if (html.includes("native-bridge.js")) continue;
  const at = html.lastIndexOf("</head>");
  if (at < 0) {
    console.warn(`${name} 没有 </head>，跳过`);
    continue;
  }
  html = html.slice(0, at) + TAG + html.slice(at);
  fs.writeFileSync(file, html);
  injected++;
}

console.log(`原生桥已注入 ${injected} 个页面`);

// 取上游源码并打上离线改造：仓库只存改动，不重复囤一份上游代码。
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const up = path.join(root, "upstream");
const REPO = "https://github.com/lnkiai/m3e-canvas.git";

if (!fs.existsSync(path.join(up, "package.json"))) {
  console.log("克隆上游 m3e-canvas ...");
  execSync(`git clone --depth 1 ${REPO} "${up}"`, { stdio: "inherit" });
} else {
  console.log("上游已存在，跳过克隆（要更新请删除 upstream 目录）");
}

// 覆盖改动过的文件
const overlay = path.join(root, "overlay");
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    const rel = path.relative(overlay, p);
    const dst = path.join(up, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(p, dst);
    console.log(`覆盖 ${rel}`);
  }
};
walk(overlay);

// 确认覆盖真的生效，避免上游改版后静默失效
const layout = fs.readFileSync(path.join(up, "app/layout.tsx"), "utf8");
const theme = fs.readFileSync(path.join(up, "lib/theme.ts"), "utf8");
if (!layout.includes("/fonts/fonts.css")) {
  throw new Error("layout.tsx 覆盖未生效：上游结构可能已变");
}
if (theme.includes("fonts.googleapis.com")) {
  throw new Error("theme.ts 仍在请求 Google Fonts：覆盖未生效");
}
console.log("离线改造已生效");

// 手机自适应布局（源码级改造，见 scripts/patch-mobile.mjs）
await import("./patch-mobile.mjs");

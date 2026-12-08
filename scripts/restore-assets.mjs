// 生成启动图标：直接取上游仓库里的图标源文件，避免在仓库里囤二进制。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "upstream/public/icons/icon-512.png");
const dstDir = path.join(root, "android/app/src/main/res/mipmap-xxhdpi");

if (!fs.existsSync(src)) {
  throw new Error("找不到上游图标 upstream/public/icons/icon-512.png，请先运行 scripts/prepare.mjs");
}

fs.mkdirSync(dstDir, { recursive: true });
for (const name of ["ic_launcher.png", "ic_launcher_round.png"]) {
  fs.copyFileSync(src, path.join(dstDir, name));
}
console.log("启动图标已生成（512px，系统会按密度缩放）");

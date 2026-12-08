// 后处理 Next 静态导出：AAPT 会静默丢弃下划线开头的目录（_next / _not-found），
// 因此把资源目录改名并同步改写所有引用，保证 APK 内资源完整。
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve("out");
const RENAMES = [
  ["_next", "nextassets"],
  ["_not-found", "notfound"],
];

for (const [from, to] of RENAMES) {
  const a = path.join(OUT, from);
  if (fs.existsSync(a)) {
    fs.rmSync(path.join(OUT, to), { recursive: true, force: true });
    fs.renameSync(a, path.join(OUT, to));
    console.log(`重命名 ${from} -> ${to}`);
  }
}

const TEXT = /\.(html|js|txt|json|css|webmanifest|map)$/;
let touched = 0;
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(p); continue; }
    if (!TEXT.test(entry.name)) continue;
    const src = fs.readFileSync(p, "utf8");
    const next = src
      .split("/_next/").join("/nextassets/")
      .split('"_next/').join('"nextassets/')
      .split("'_next/").join("'nextassets/")
      .split("/_not-found").join("/notfound");
    if (next !== src) { fs.writeFileSync(p, next); touched++; }
  }
};
walk(OUT);
console.log(`改写引用文件 ${touched} 个`);

const leftover = [];
const scan = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { scan(p); continue; }
    if (!TEXT.test(entry.name)) continue;
    const src = fs.readFileSync(p, "utf8");
    if (src.includes("/_next/")) leftover.push(path.relative(OUT, p));
  }
};
scan(OUT);
console.log(leftover.length ? `仍有残留: ${leftover.slice(0, 5).join(", ")}` : "无 _next 残留");

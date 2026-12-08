// 下载 Google Fonts 的 CSS 与 woff2，改写为本地路径，实现完全离线字体
import fs from "node:fs";
import path from "node:path";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const SHEETS = [
  "https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;600;700&display=swap",
  "https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@24,400..700,0..1,0&display=block",
  "https://fonts.googleapis.com/css2?family=Roboto+Flex:wght@400;500;600;700&display=swap",
  "https://fonts.googleapis.com/css2?family=Roboto+Serif:wght@400;500;600;700&display=swap",
  "https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600;700&display=swap",
];

const outDir = path.resolve("public/fonts");
fs.mkdirSync(outDir, { recursive: true });

const seen = new Map();
let combined = "/* 本地字体：由 scripts/localize-fonts.mjs 生成，离线可用 */\n";

for (const sheet of SHEETS) {
  const res = await fetch(sheet, { headers: { "User-Agent": UA } });
  if (!res.ok) {
    console.error("CSS 获取失败", sheet, res.status);
    process.exit(1);
  }
  let css = await res.text();
  const urls = [...new Set(css.match(/https:\/\/fonts\.gstatic\.com\/[^)"']+/g) ?? [])];
  for (const u of urls) {
    if (!seen.has(u)) {
      const name = u.split("/").pop().split("?")[0];
      const bin = await fetch(u, { headers: { "User-Agent": UA } });
      fs.writeFileSync(path.join(outDir, name), Buffer.from(await bin.arrayBuffer()));
      seen.set(u, name);
    }
    css = css.split(u).join(`../fonts/${seen.get(u)}`);
  }
  combined += `\n/* ${sheet} */\n${css}\n`;
}

fs.writeFileSync("public/fonts/fonts.css", combined);
const total = [...seen.values()].reduce(
  (n, f) => n + fs.statSync(path.join(outDir, f)).size,
  0
);
console.log(`字体文件 ${seen.size} 个，合计 ${(total / 1048576).toFixed(2)} MB`);

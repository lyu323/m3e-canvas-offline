// 手机自适应改造：不再把桌面版缩放着用，也不让手机掉进「简化版」死胡同。
//
// 做法分两步，都是源码级的、可复核的：
//   1. 把上游那条「宽度 ≤840 或粗指针 ≤1024 就切简化版」的媒体查询关掉，
//      手机上同样渲染完整编辑器（零件 / 画布 / 检查器全在）；
//   2. 往 globals.css 追加一段窄屏布局：画布铺满，左侧图标轨道常驻，
//      零件面板与提示词面板改成抽屉式浮层，默认收起，点一下就展开。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const up = path.join(root, "upstream");

const GATE_OLD = '"(max-width: 840px), (pointer: coarse) and (max-width: 1024px)"';
const GATE_NEW = '"(max-width: 0px)" /* m3e: 手机也走完整编辑器，布局交给自适应样式 */';

const editorPath = path.join(up, "app/Editor.tsx");
let editor = fs.readFileSync(editorPath, "utf8");

if (!editor.includes(GATE_OLD)) {
  throw new Error("Editor.tsx 里没找到手机判定媒体查询，上游可能改版了");
}
editor = editor.replace(GATE_OLD, GATE_NEW);

// 侧栏宽度跟着屏宽走：小屏上不再固定 320，收紧一点才留得住画布
const WIDTH_OLD = `  const [leftW, setLeftW] = useState(RAIL_W + 268);`;
const WIDTH_NEW = `  const [leftW, setLeftW] = useState(
    typeof window === "undefined"
      ? RAIL_W + 268
      : Math.min(RAIL_W + 268, Math.max(RAIL_W + 200, window.innerWidth - 56)),
  );`;
if (!editor.includes(WIDTH_OLD)) throw new Error("没找到 leftW 初始值");
editor = editor.replace(WIDTH_OLD, WIDTH_NEW);

const RW_OLD = `  const [rightW, setRightW] = useState(320);`;
const RW_NEW = `  const [rightW, setRightW] = useState(
    typeof window === "undefined" ? 320 : Math.min(320, window.innerWidth - 24),
  );`;
if (!editor.includes(RW_OLD)) throw new Error("没找到 rightW 初始值");
editor = editor.replace(RW_OLD, RW_NEW);

editor = editor.replace(
  `if (ui.leftW) setLeftW(Math.max(RAIL_W + 244, ui.leftW));`,
  `if (ui.leftW)
          setLeftW(
            Math.min(
              Math.max(RAIL_W + 244, ui.leftW),
              Math.max(RAIL_W + 244, window.innerWidth - 32),
            ),
          );`,
);

// 窄屏默认收起两侧面板，否则一进来就被抽屉盖住画布
const OPEN_OLD = "const [leftOpen, setLeftOpen] = useState(true);\n  const [rightOpen, setRightOpen] = useState(true);";
const OPEN_NEW = `const [leftOpen, setLeftOpen] = useState(
    typeof window === "undefined" ? true : window.innerWidth > 820,
  );
  const [rightOpen, setRightOpen] = useState(
    typeof window === "undefined" ? true : window.innerWidth > 820,
  );`;
if (!editor.includes(OPEN_OLD)) {
  throw new Error("Editor.tsx 里没找到侧栏默认状态，上游可能改版了");
}
editor = editor.replace(OPEN_OLD, OPEN_NEW);
fs.writeFileSync(editorPath, editor);
console.log("手机判定已改为自适应布局");

const CSS = `
/* ---------- m3e: 手机自适应布局 ----------
   上游是三栏并排（左零件 320 + 画布 + 右检查器 320），390 宽的手机上必然挤爆。
   这里不动宽屏布局，只在 ≤820px 时把两侧栏改成「浮在画布上」：
   左轨道常驻 52px 供切换零件，展开时盖住画布；右侧检查器同理。 */
@media (max-width: 820px) {
  .app-root > aside:first-of-type {
    position: absolute !important;
    left: 0;
    top: 0;
    bottom: 0;
    z-index: 60;
    box-shadow: 0 0 24px rgba(0, 0, 0, 0.14);
  }

  .app-root > aside:first-of-type > div:nth-child(2) {
    min-width: 0;
  }

  /* 拖拽改宽的细条在手机上没法用，去掉 */
  .app-root > aside:first-of-type > div:nth-child(3) {
    display: none !important;
  }

  /* 画布占满轨道右侧 */
  .app-root > main {
    flex: 1 1 auto !important;
    min-width: 0 !important;
    margin-left: 52px;
  }

  /* 右侧检查器：从右边滑出，不参与挤压画布 */
  .app-root > aside:last-of-type {
    position: absolute !important;
    right: 0;
    top: 0;
    bottom: 0;
    z-index: 60;
    box-shadow: -8px 0 24px rgba(0, 0, 0, 0.14);
  }

  /* 顶部工具栏在窄屏放不下，改成可横向滑的一行，并给右上角按钮让位 */
  .app-root > main > div:nth-child(5) {
    right: 72px !important;
    justify-content: flex-start !important;
    overflow-x: auto !important;
    overflow-y: hidden;
    padding: 0 6px;
    scrollbar-width: none;
  }

  .app-root > main > div:nth-child(5)::-webkit-scrollbar {
    display: none;
  }

  /* 手指点得准：热区不小于 40px */
  .app-root button,
  .app-root [role="button"] {
    min-height: 40px;
    min-width: 40px;
  }
}
`;

const globalsPath = path.join(up, "app/globals.css");
const globals = fs.readFileSync(globalsPath, "utf8");
if (!globals.includes("m3e: 手机自适应布局")) {
  fs.writeFileSync(globalsPath, globals + CSS);
  console.log("自适应样式已追加到 globals.css");
}

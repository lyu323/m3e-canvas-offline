# M3E Canvas · 离线 Android 版

把 [lnkiai/m3e-canvas](https://github.com/lnkiai/m3e-canvas)（Material 3 Expressive 设计稿工具）改造成**完全离线的 Android 应用**：网页资源全部打进 APK，断网可用，不向任何服务器上传数据。

- 上游许可：MIT（保留 LICENSE / NOTICE）
- 应用包名：`com.lyu323.m3ecanvas`
- 最低系统：Android 7.0（API 24），目标 API 34
- 仓库定位：只存放**离线改造**相关的代码（改动覆盖层 + Android 壳工程 + 构建脚本），上游源码由构建脚本按需拉取

---

## 一、安全审查结论

审查范围：上游全量源码 41,081 行（`app/`、`components/`、`lib/`、`packages/`）、依赖清单与安装钩子、公开静态资源。

| 检查项 | 结果 |
| --- | --- |
| 统计埋点 / 遥测上报 | **无**，没有 analytics、`sendBeacon`、上报接口 |
| 混淆或加密载荷 | **无**，未发现大段 base64、`eval`、`new Function` 动态执行 |
| 依赖后门 | 运行时依赖只有 `next`、`react`、`react-dom`、`html-to-image`、`motion`，无 `postinstall` / `preinstall` 脚本 |
| 凭据外传 | 无。AI 面板的 Key 存在本机 `localStorage`，请求直连你自己填写的服务商地址，不经过作者服务器 |
| 外联域名 | 仅：Google Fonts（已改为本地）、四家 AI 服务商官方 API（可选功能）、GitHub 仓库与官网链接 |
| 数据落盘 | 文档、项目、设置全在浏览器 IndexedDB / localStorage，上游没有后端 |

**改动动机不是修漏洞，而是补离线能力**：上游没有任何恶意行为，但默认从 Google Fonts 拉 Roboto 与 Material Symbols，断网后字体和图标会整片丢失，所以做了本地化。

### 相对上游的改动

| 文件 | 改动 |
| --- | --- |
| `overlay/app/layout.tsx` | 删除三个 `fonts.googleapis.com` 链接，改为引用本地 `/fonts/fonts.css` |
| `overlay/lib/theme.ts` | `ensureFaceLoaded` 不再发网络请求，直接用已声明的本地字面 |
| `scripts/localize-fonts.mjs` | 抓取 Roboto、Roboto Flex、Roboto Serif、Material Symbols Rounded、Noto Sans SC 的 woff2 并改写为相对路径，产出 122 个字体文件（约 6.2 MB） |
| `scripts/fix-export.mjs` | 把 `_next`、`_not-found` 目录改名并同步改写引用——AAPT 会静默丢弃下划线开头的目录，不改名打出来的 APK 必然白屏 |
| `android/` | WebView 壳工程 |

---

## 二、Android 壳工程

不是简单 `loadUrl("file:///...")`，而是用 `WebViewAssetLoader` 把 `assets/web` 映射到 `https://appassets.androidplatform.net`：Origin 稳定，`localStorage` 与 IndexedDB 才能持久化，`file://` 方案下这两者都不可靠。

关键实现在 `android/app/src/main/java/com/lyu323/m3ecanvas/SpaPathHandler.java`：

- 所有请求路径补 `web/` 前缀指向 `assets/web`；
- 目录式路由回落 `index.html`（Next.js 静态导出是 `projects/index.html`）；
- 带内容指纹的 `nextassets/static/*` 长缓存，入口文件不缓存；
- 站外链接交给系统浏览器，站内跳转留在 WebView，返回键支持后退。

权限只有 `INTERNET` 一项：离线使用完全不触发网络，保留它是为了可选的 AI 面板与外链打开。想彻底禁网，删掉 `AndroidManifest.xml` 里的这条 `uses-permission` 重新编译即可。

---

## 三、自行构建

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/android-sdk   # 需 platforms;android-34、build-tools;34.0.0
./build-apk.sh
```

脚本会依次完成：拉取上游 → 覆盖离线改造 → 生成图标 → 装依赖 → 本地化字体 → 静态导出 → 改名修正 → 塞进 assets → 编译。

系统里没有 `gradle` 时，把 Gradle 8.7 解压到 `tools/gradle-8.7/` 即可（该目录已被忽略）。

产物：`android/app/build/outputs/apk/release/app-release.apk`（约 8.7 MB）。

签名库不随仓库发布，原因见 `android/keystore/README.md`；缺失时脚本会生成一个新的自用签名。

---

## 四、使用说明

- 断网可完整使用：画布、零件、主题、导出 Prompt、分享链接。
- AI 面板需要联网并自行填写服务商 Key，也可以指向 `http://127.0.0.1` 的本地模型。
- 手机端是上游自带的精简交互（点选零件 → 底部抽屉编辑），完整三栏编辑器按上游设计只面向桌面浏览器。

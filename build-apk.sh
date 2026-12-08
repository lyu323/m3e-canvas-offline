#!/usr/bin/env bash
# 从上游源码到可安装 APK 的一条命令流水线
# 依赖：node >= 22、JDK 17、Android SDK（platforms;android-34 / build-tools;34.0.0）
set -euo pipefail

: "${JAVA_HOME:?请先设置 JAVA_HOME 指向 JDK 17}"
: "${ANDROID_HOME:?请先设置 ANDROID_HOME 指向 Android SDK}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

echo "==> 1/6 取上游源码并施加离线改造"
node scripts/prepare.mjs

echo "==> 2/6 生成启动图标"
node scripts/restore-assets.mjs

cd upstream

echo "==> 3/6 安装前端依赖"
npm ci --no-audit --no-fund

echo "==> 4/6 字体本地化 + 静态导出 + 目录修正"
node "$ROOT/scripts/localize-fonts.mjs"
NEXT_TELEMETRY_DISABLED=1 npm run build
node "$ROOT/scripts/fix-export.mjs"

cd "$ROOT"

echo "==> 5/6 站点塞进 Android assets"
rm -rf android/app/src/main/assets/web
mkdir -p android/app/src/main/assets
cp -r upstream/out android/app/src/main/assets/web
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > android/local.properties

if [ ! -f android/keystore/m3e-release.jks ]; then
  echo "==> 未找到 android/keystore/m3e-release.jks，生成一个新的自用签名"
  echo "    注意：新签名的应用无法覆盖安装旧签名的版本"
  mkdir -p android/keystore
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore android/keystore/m3e-release.jks \
    -alias m3e -keyalg RSA -keysize 2048 -validity 10950 \
    -storepass m3ecanvas -keypass m3ecanvas \
    -dname "CN=M3E Canvas, O=lyu323, C=CN" >/dev/null 2>&1
fi

echo "==> 6/6 编译 APK"
if command -v gradle >/dev/null 2>&1; then
  ( cd android && gradle --no-daemon :app:assembleRelease )
else
  ( cd android && "$ROOT/tools/gradle-8.7/bin/gradle" --no-daemon :app:assembleRelease )
fi

echo
echo "产物: android/app/build/outputs/apk/release/app-release.apk"

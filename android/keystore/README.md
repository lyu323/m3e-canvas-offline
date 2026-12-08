# 签名库不放进仓库

`m3e-release.jks` 是应用的签名私钥。一旦提交到公开仓库，任何人都能用它给你的应用签名，从而做出可以覆盖安装的假更新。

仓库里不包含这份文件，构建脚本在缺失时会自动生成一个新的自用签名。

如果你希望后续版本能直接覆盖安装（签名必须不变），把配套的签名库放回这个目录：

```
android/keystore/m3e-release.jks
```

口令在 `android/app/build.gradle` 的 `signingConfigs.release` 中。

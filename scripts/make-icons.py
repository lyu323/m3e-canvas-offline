#!/usr/bin/env python3
"""生成多密度启动图标。

上游只提供一张 512px 的方形图标，直接塞进 mipmap-xxhdpi 会让系统在高分屏上缩放发虚。
这里按标准密度各生成一份，并额外做一份圆形版本。

依赖 Pillow；没有装 Pillow 时构建脚本会退回到「单张 512px」的方案。
"""
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError:
    print("未安装 Pillow，跳过图标生成", file=sys.stderr)
    sys.exit(2)

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "upstream/public/icons/icon-512.png"
RES = ROOT / "android/app/src/main/res"

DENSITIES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}


def round_mask(size: int) -> "Image.Image":
    scale = 4
    mask = Image.new("L", (size * scale, size * scale), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * scale - 1, size * scale - 1), fill=255)
    return mask.resize((size, size), Image.LANCZOS)


def main() -> int:
    if not SRC.exists():
        print(f"找不到 {SRC}，请先运行 scripts/prepare.mjs", file=sys.stderr)
        return 1

    src = Image.open(SRC).convert("RGBA")
    for name, size in DENSITIES.items():
        out = RES / f"mipmap-{name}"
        out.mkdir(parents=True, exist_ok=True)
        square = src.resize((size, size), Image.LANCZOS)
        square.save(out / "ic_launcher.png")
        circle = Image.new("RGBA", (size, size), (255, 255, 255, 0))
        circle.paste(square, (0, 0), round_mask(size))
        circle.save(out / "ic_launcher_round.png")
    print(f"图标已生成：{len(DENSITIES)} 个密度 × 2 种形状")
    return 0


if __name__ == "__main__":
    sys.exit(main())

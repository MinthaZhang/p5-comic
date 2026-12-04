#!/usr/bin/env python
"""盲视检查工具：把图片转成调色板统计 + 字符画，用于在无法直接看图时判断构图与配色。

用法:
    python ascii_view.py <image> [--cols 110] [--mode color|gray|both] [--crop x0,y0,x1,y1(0-1)]
"""
import argparse
import sys

import numpy as np
from PIL import Image


def classify(img):
    a = np.asarray(img.convert("RGB"), dtype=np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(axis=-1)
    mn = a.min(axis=-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    red = (r > 90) & (r > g * 1.6) & (r > b * 1.6) & (sat > 0.45)
    dark = (mx < 70) & ~red
    white = (mn > 185) & (sat < 0.18)
    gray = ~dark & ~white & ~red
    return a, red, dark, white, gray


def render(img, cols, mode):
    w, h = img.size
    rows = max(1, int(round(cols * h / w * 0.5)))
    rgba = img.convert("RGBA").resize((cols, rows), Image.BOX)
    alpha = np.asarray(rgba)[..., 3] < 128
    small = rgba.convert("RGB")
    a, red, dark, white, gray = classify(small)
    lum = a.mean(axis=-1) / 255.0
    lines = []
    for y in range(rows):
        line = []
        for x in range(cols):
            if mode == "gray":
                v = lum[y, x]
                ramp = " .:-=+*#%@"
                line.append(ramp[min(9, int(v * 10))])
            else:
                if alpha[y, x]:
                    line.append("~")
                elif dark[y, x]:
                    line.append("#")
                elif red[y, x]:
                    line.append("R" if lum[y, x] > 0.45 else "r")
                elif white[y, x]:
                    line.append(" ")
                else:
                    v = lum[y, x]
                    line.append("+" if v > 0.5 else ":")
        lines.append("".join(line))
    return lines


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--cols", type=int, default=110)
    ap.add_argument("--mode", default="both", choices=["color", "gray", "both"])
    ap.add_argument("--crop", default="")
    args = ap.parse_args()

    img = Image.open(args.image).convert("RGB")
    if args.crop:
        x0, y0, x1, y1 = [float(v) for v in args.crop.split(",")]
        w, h = img.size
        img = img.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
    w, h = img.size
    a, red, dark, white, gray = classify(img)
    n = a.shape[0] * a.shape[1]
    print(f"size={w}x{h}  black={dark.mean():.3f} red={red.mean():.3f} white={white.mean():.3f} gray/other={gray.mean():.3f}")
    mean = a.reshape(-1, 3).mean(axis=0)
    print(f"mean_rgb=({mean[0]:.0f},{mean[1]:.0f},{mean[2]:.0f})")
    # 粗略估计"文字/细节"密度：局部高对比边缘占比
    lum = a.mean(axis=-1)
    gx = np.abs(np.diff(lum, axis=1)).mean()
    gy = np.abs(np.diff(lum, axis=0)).mean()
    print(f"edge_energy gx={gx:.1f} gy={gy:.1f}")

    if args.mode in ("color", "both"):
        print("--- color map (# black, R red, space white, +/: gray) ---")
        for line in render(img, args.cols, "color"):
            print("|" + line + "|")
    if args.mode in ("gray", "both"):
        print("--- gray map ---")
        for line in render(img, args.cols, "gray"):
            print("|" + line + "|")


if __name__ == "__main__":
    sys.exit(main())

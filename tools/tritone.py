#!/usr/bin/env python
"""把生成图处理成 P5 三色（黑 / 红 / 白）+ 网点印刷质感，可选抠出主体（透明底 + 白色描边）。

用法:
    python tritone.py in.jpg out.png [--width 1400] [--dot 6] [--angle 45]
                      [--crop x0,y0,x1,y1] [--cutout auto|white|none] [--outline 8]
                      [--keep 0.25] [--bg black|red|white]
输出: 三色 PNG（cutout 时为 RGBA），并在 stdout 打印统计信息。
"""
import argparse
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BLACK = (11, 11, 11)
RED = (230, 0, 18)
WHITE = (244, 241, 234)
PALETTE = np.array([BLACK, RED, WHITE], dtype=np.float32)
NAMES = "BRW"


def screen(h, w, dot, angle):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    th = np.deg2rad(angle)
    u = (xx * np.cos(th) + yy * np.sin(th)) / dot
    v = (-xx * np.sin(th) + yy * np.cos(th)) / dot
    return 0.5 + 0.25 * (np.cos(2 * np.pi * u) + np.cos(2 * np.pi * v))


def tritone_index(img, dot, angle, blur=1.2):
    """返回每个像素的调色板索引 (0 黑 / 1 红 / 2 白)，过渡区用网点抖动。"""
    a = np.asarray(img, dtype=np.float32)
    h, w = a.shape[:2]
    if blur > 0:
        a = np.stack(
            [
                np.asarray(Image.fromarray(a[..., k].astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(blur)))
                for k in range(3)
            ],
            -1,
        ).astype(np.float32)
    d = np.stack([((a - c) ** 2).sum(-1) for c in PALETTE], -1)
    order = np.argsort(d, axis=-1)
    ca, cb = order[..., 0], order[..., 1]
    da = np.take_along_axis(d, ca[..., None], -1)[..., 0]
    db = np.take_along_axis(d, cb[..., None], -1)[..., 0]
    conf = (db - da) / (db + da + 1e-6)
    s = screen(h, w, dot, angle)
    return np.where(conf < s, cb, ca).astype(np.uint8)


def components(mask):
    """连通域（4 邻域），用行程编码 + 并查集。返回 labels(h,w) 与各域面积。"""
    h, w = mask.shape
    parent = []

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[max(ra, rb)] = min(ra, rb)

    prev = []
    labels = np.zeros((h, w), dtype=np.int32)
    for y in range(h):
        row = mask[y]
        if not row.any():
            prev = []
            continue
        edges = np.flatnonzero(np.diff(np.concatenate(([0], row.view(np.int8), [0]))))
        runs = list(zip(edges[0::2], edges[1::2]))
        cur = []
        for x0, x1 in runs:
            lid = len(parent)
            parent.append(lid)
            labels[y, x0:x1] = lid
            cur.append((x0, x1, lid))
        for x0, x1, lid in cur:
            for px0, px1, plid in prev:
                if px0 < x1 and x0 < px1:
                    union(lid, plid)
        prev = cur
    roots = np.array([find(i) for i in range(len(parent))], dtype=np.int32)
    uniq, inv = np.unique(roots, return_inverse=True)
    labels = inv[labels]
    areas = np.bincount(labels.ravel(), minlength=len(uniq))
    return labels, areas


def cutout_mask(idx, mode):
    """从四条边界向内漫水填充背景。auto=非黑都算背景候选；white=只有白算。"""
    h, w = idx.shape
    cand = (idx != 0) if mode == "auto" else (idx == 2)
    # 注意：Pillow 12 下 Image.fromarray 得到的图像直接 floodfill 不生效，必须先 new+putdata
    m = Image.new("L", (w, h), 0)
    m.putdata((cand * 255).astype(np.uint8).ravel().tolist())
    for x in range(w):
        for y in (0, h - 1):
            if m.getpixel((x, y)) == 255:
                ImageDraw.floodfill(m, (x, y), 128, thresh=0)
    for y in range(h):
        for x in (0, w - 1):
            if m.getpixel((x, y)) == 255:
                ImageDraw.floodfill(m, (x, y), 128, thresh=0)
    return np.asarray(m) == 128


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--width", type=int, default=1400)
    ap.add_argument("--dot", type=float, default=6.0)
    ap.add_argument("--angle", type=float, default=45.0)
    ap.add_argument("--blur", type=float, default=1.2)
    ap.add_argument("--crop", default="")
    ap.add_argument("--cutout", default="none", choices=["none", "auto", "white"])
    ap.add_argument("--outline", type=int, default=8)
    ap.add_argument("--keep", type=float, default=0.25, help="保留面积 >= 最大连通域该比例的连通域")
    ap.add_argument("--bg", default="white", choices=["black", "red", "white"], help="cutout 描边颜色")
    args = ap.parse_args()

    img = Image.open(args.src).convert("RGB")
    if args.crop:
        x0, y0, x1, y1 = [float(v) for v in args.crop.split(",")]
        W, H = img.size
        img = img.crop((int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)))
    w = args.width
    h = max(1, round(img.height * w / img.width))
    img = img.resize((w, h), Image.LANCZOS)

    idx = tritone_index(img, args.dot, args.angle, args.blur)
    rgb = PALETTE[idx].astype(np.uint8)
    frac = [(idx == k).mean() for k in range(3)]
    print(f"size={w}x{h} black={frac[0]:.3f} red={frac[1]:.3f} white={frac[2]:.3f}")

    if args.cutout == "none":
        Image.fromarray(rgb, "RGB").save(args.dst, optimize=True)
        print("cutout=none")
        return 0

    bg = cutout_mask(idx, args.cutout)
    subj = ~bg
    labels, areas = components(subj)
    if len(areas) == 0:
        print("cutout FAILED: subject empty")
        return 2
    order = np.argsort(-areas)
    keep_ids = [i for i in order if areas[i] >= args.keep * areas[order[0]]]
    keep = np.isin(labels, keep_ids)
    ys, xs = np.nonzero(keep)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    print(
        f"cutout={args.cutout} removed_bg={bg.mean():.3f} subject={keep.mean():.3f} "
        f"components={len(areas)} kept={len(keep_ids)} bbox={bbox} "
        f"bbox_frac=({(bbox[2]-bbox[0])/w:.2f}x{(bbox[3]-bbox[1])/h:.2f})"
    )
    alpha = Image.fromarray((keep * 255).astype(np.uint8), "L")
    if args.outline > 0:
        k = 2 * args.outline + 1
        halo = alpha.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.GaussianBlur(0.8))
        halo = halo.point(lambda v: 255 if v > 96 else 0)
        out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        edge = Image.new("RGBA", (w, h), {"white": WHITE, "black": BLACK, "red": RED}[args.bg] + (255,))
        out.paste(edge, (0, 0), halo)
        out.paste(Image.fromarray(rgb, "RGB").convert("RGBA"), (0, 0), alpha)
    else:
        out = Image.fromarray(rgb, "RGB").convert("RGBA")
        out.putalpha(alpha)
    out.save(args.dst, optimize=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())

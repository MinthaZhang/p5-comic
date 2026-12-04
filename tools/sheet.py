# -*- coding: utf-8 -*-
"""把若干张截图拼成 3 列联系表（每格 640x360），用于盲验时一次看多场。
用法: python tools/sheet.py out.png a.png b.png ...
"""
import sys
from PIL import Image, ImageDraw

TW, TH, COLS = 640, 360, 3


def main():
    out = sys.argv[1]
    files = sys.argv[2:]
    rows = (len(files) + COLS - 1) // COLS
    sheet = Image.new("RGB", (TW * COLS, TH * rows), (60, 60, 60))
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        im = Image.open(f).convert("RGB").resize((TW, TH), Image.LANCZOS)
        x, y = (i % COLS) * TW, (i // COLS) * TH
        sheet.paste(im, (x, y))
        d.rectangle([x, y, x + TW - 1, y + TH - 1], outline=(0, 0, 0), width=2)
        label = f.split("/")[-1].rsplit(".", 1)[0]
        d.rectangle([x, y, x + 8 * len(label) + 10, y + 16], fill=(0, 0, 0))
        d.text((x + 4, y + 2), label, fill=(255, 255, 0))
    sheet.save(out)
    print(out, sheet.size)


if __name__ == "__main__":
    main()

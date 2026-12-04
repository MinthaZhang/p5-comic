# -*- coding: utf-8 -*-
"""Batch-convert every raw image into the P5 tri-tone look (assets/img)."""
import os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PY = sys.executable
RAW = os.path.normpath(os.path.join(HERE, "..", "assets", "raw"))
OUT = os.path.normpath(os.path.join(HERE, "..", "assets", "img"))
os.makedirs(OUT, exist_ok=True)

# name: (output width, extra args)
WIDE = dict(width=1600, dot=7.0)
FOUR = dict(width=1300, dot=6.5)
JOBS = [
    ("c1_call", WIDE, ".jpg"),
    ("c1_store", WIDE, ".jpg"),
    ("c1_bill", FOUR, ".jpg"),
    ("c1_water", WIDE, ".jpg"),
    ("c1_stun", FOUR, ".jpg"),
    ("c2_gate", WIDE, ".jpg"),
    ("c2_buy", FOUR, ".jpg"),
    ("c2_wait", WIDE, ".jpg"),
    ("c2_bite", FOUR, ".jpg"),
    ("c2_give", WIDE, ".jpg"),
    ("c2_face", FOUR, ".jpg"),
    ("c7_roommates", WIDE, ".jpg"),
    ("c7_shoes", FOUR, ".jpg"),
    ("c7_soup", WIDE, ".jpg"),
    ("c7_shock", WIDE, ".jpg"),
    ("c7_whistle", FOUR, ".jpg"),
    ("hero", WIDE, ".jpg"),
    ("cut_hero", dict(width=900, dot=6.0, cutout="white", outline=7, keep=0.2), ".png"),
    ("cut_x", dict(width=900, dot=6.0, cutout="white", outline=7, keep=0.2), ".png"),
]

only = set(sys.argv[1:])
fail = 0
for name, opt, ext in JOBS:
    if only and name not in only:
        continue
    src = os.path.join(RAW, name + ".jpg")
    dst = os.path.join(OUT, name + ext)
    cmd = [PY, os.path.join(HERE, "tritone.py"), src, dst]
    for k, v in opt.items():
        cmd += ["--" + k, str(v)]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    line = (r.stdout or "").strip().splitlines()[-1] if r.stdout.strip() else ""
    if r.returncode != 0:
        fail += 1
        print("FAIL", name, (r.stderr or "")[-400:])
        continue
    print("%-13s %-40s %8.0f KB" % (name, line, os.path.getsize(dst) / 1024))
sys.exit(1 if fail else 0)

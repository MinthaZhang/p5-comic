# -*- coding: utf-8 -*-
"""Map generated images to stable names using the plugin index (prompt keywords),
copy them to assets/raw and write a manifest with the upstream revised prompts."""
import json, os, shutil, sys

SRC_DIR = r"C:\Users\amint\.dsh\dsh-imagegen"
DST = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "raw"))
MIN_TS = 1796374000000  # only entries created in this session

RULES = [
    ("c1_call", "一只手举着手机贴在耳边"),
    ("c1_store", "服装店里"),
    ("c1_bill", "眉头紧锁"),
    ("c1_water", "水房里"),
    ("c1_stun", "手机夹在肩膀和耳朵之间"),
    ("c2_gate", "挥手走向一栋教学楼的大门"),
    ("c2_buy", "便利店柜台前"),
    ("c2_wait", "考场外的长椅上"),
    ("c2_bite", "张大嘴咬下一块巧克力排"),
    ("c2_give", "把一块被咬掉一角的巧克力排递给"),
    ("c2_face", "手里捏着一块缺了一角的巧克力排"),
    ("c7_roommates", "两位室友并肩坐在床边说笑"),
    ("c7_shoes", "一双穿着黑色运动鞋的脚踩在"),
    ("c7_soup", "端着一大碗冒着热气的油汤"),
    ("c7_shock", "宿舍门口，两位室友"),
    ("c7_whistle", "吹口哨"),
    ("hero", "身体前倾，一只手向前伸出"),
    ("cut_hero", "全身站立，双手插兜"),
]

with open(os.path.join(SRC_DIR, "index.json"), encoding="utf-8") as f:
    idx = json.load(f)

entries = [e for e in idx["entries"] if e.get("createdAt", 0) >= MIN_TS and e.get("mode") == "text"]
found = {}
for e in entries:
    p = e.get("prompt", "")
    for name, key in RULES:
        if key in p and name not in found:
            found[name] = e
            break

os.makedirs(DST, exist_ok=True)
manifest = {}
for name, e in found.items():
    img = e["images"][0]
    src = os.path.join(SRC_DIR, "images", img["file"])
    dst = os.path.join(DST, name + ".jpg")
    shutil.copyfile(src, dst)
    manifest[name] = {
        "id": e["id"],
        "file": img["file"],
        "size": e.get("size"),
        "width": img.get("width"),
        "height": img.get("height"),
        "prompt": e.get("prompt"),
        "revised": img.get("revisedPrompt"),
    }
    print("%-13s %-42s %s  %sx%s" % (name, e["id"], e.get("size"), img.get("width"), img.get("height")))

# the remaining 3:4 portrait created in this session is cut_x
rest = [e for e in entries if e["id"] not in {v["id"] for v in found.values()}]
for e in rest:
    if e.get("size") == "3:4":
        img = e["images"][0]
        shutil.copyfile(os.path.join(SRC_DIR, "images", img["file"]), os.path.join(DST, "cut_x.jpg"))
        manifest["cut_x"] = {
            "id": e["id"], "file": img["file"], "size": e.get("size"),
            "width": img.get("width"), "height": img.get("height"),
            "prompt": e.get("prompt"), "revised": img.get("revisedPrompt"),
        }
        print("%-13s %-42s %s  %sx%s" % ("cut_x", e["id"], e.get("size"), img.get("width"), img.get("height")))

with open(os.path.join(DST, "manifest.json"), "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)

missing = [n for n, _ in RULES] + ["cut_x"]
missing = [n for n in missing if n not in manifest]
print("total:", len(manifest), "missing:", missing)
sys.exit(1 if missing else 0)

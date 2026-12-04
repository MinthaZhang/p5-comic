# -*- coding: utf-8 -*-
"""Copy generated images from the dsh-imagegen folder into assets/raw with stable names."""
import os, shutil, sys

SRC = r"C:\Users\amint\.dsh\dsh-imagegen\images"
DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "raw")

MAP = {
    "c1_call": "c6a1f45f-8b6a-45ba-b431-a7330456390b",
    "c1_store": "db0d880b-d4cd-476e-a3c4-5d800cdaba68",
    "c1_bill": "12a6f476-115a-48f4-b29c-f5a40e4d05c4",
    "c1_water": "eafc6d86-8930-46d7-bdf4-c67863fc43c2",
    "c1_stun": "9e8be8e7-6800-45fb-a8fc-55e95fe13968",
    "c2_gate": "d0430aed-61e1-43a0-a104-ba261cb22de6",
    "c2_buy": "fa101606-e69c-4161-81ed-d2f369f83d35",
    "c2_wait": "5e59a612-f987-49da-b4d8-85dcbbf7d17f",
    "c2_bite": "2b252737-5665-432b-ad8e-f8e4c1b805db",
    "c2_give": "25a81ac2-09dc-4d57-9863-23dd0b4f65fe",
    "c2_face": "28fb4375-ba38-4fa7-8c5b-36270c695304",
    "c7_roommates": "a64bd1a5-117c-44b4-b536-56cf455ad713",
    "c7_shoes": "2624b770-b695-47d0-ae7c-52f79fa4ea46",
    "c7_soup": "4b81c961-cf1f-43c6-a048-85e9a571f43c",
    "c7_shock": "fca54e08-4614-4318-b913-7d2a1cbbfe1b",
    "c7_whistle": "fd6f57a3-bdaa-457f-a31d-50c5e67f3ae0",
    "hero": "16ce1dc4-4d03-4998-9f54-2346fcbd61b4",
    "cut_hero": "0e7576f3-755a-45ff-b264-be487f9d4f03",
    "cut_x": "46813c30-9244-4a70-bf92-219d9cb913f1",
}

os.makedirs(DST, exist_ok=True)
missing = []
for name, uid in MAP.items():
    src = os.path.join(SRC, uid + "-0.jpg")
    if not os.path.exists(src):
        # fall back: any file starting with the uuid
        cands = [f for f in os.listdir(SRC) if f.startswith(uid)]
        if not cands:
            missing.append(name)
            continue
        src = os.path.join(SRC, cands[0])
    dst = os.path.join(DST, name + ".jpg")
    shutil.copyfile(src, dst)
    print("%-14s %8d bytes" % (name, os.path.getsize(dst)))
if missing:
    print("MISSING:", missing)
    sys.exit(1)
print("OK ->", os.path.abspath(DST))

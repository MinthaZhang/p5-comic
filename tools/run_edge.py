# -*- coding: utf-8 -*-
"""Headless Edge 小工具（无 playwright/puppeteer 环境下的替代品）

用法:
  python tools/run_edge.py shot "<query>" out.png        # 截图，例如 "?shot=title&t=3"
  python tools/run_edge.py dom  "<query>" [out.txt]      # 打印渲染后的 DOM（配合 ?lint）
  python tools/run_edge.py shoturl "<full url>" out.png
"""
import os
import shutil
import subprocess
import sys
import tempfile

EDGE = r"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
HERE = os.path.dirname(os.path.abspath(__file__))
INDEX = os.path.dirname(HERE).replace("\\", "/") + "/index.html"


def run(args, timeout=120):
    # 临时目录里 Edge 建不了锁文件（沙箱拒绝访问），改用工程内的 profile 目录
    base = os.path.join(os.path.dirname(HERE), "build")
    os.makedirs(base, exist_ok=True)
    prof = tempfile.mkdtemp(prefix="p5edge-", dir=base)
    cmd = [EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--mute-audio",
           "--no-first-run", "--no-default-browser-check", "--disable-extensions",
           "--allow-file-access-from-files", "--force-device-scale-factor=1",
           "--window-size=1920,1080", "--user-data-dir=" + prof] + args
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
        return p.returncode, p.stdout, p.stderr
    finally:
        shutil.rmtree(prof, ignore_errors=True)


def main():
    mode = sys.argv[1]
    if mode == "shot":
        query, out = sys.argv[2], sys.argv[3]
        url = "file:///" + INDEX + query
        code, so, se = run(["--virtual-time-budget=6000", "--screenshot=" + os.path.abspath(out), url])
    elif mode == "shoturl":
        url, out = sys.argv[2], sys.argv[3]
        code, so, se = run(["--virtual-time-budget=6000", "--screenshot=" + os.path.abspath(out), url])
    elif mode == "dom":
        query = sys.argv[2]
        url = "file:///" + INDEX + query
        code, so, se = run(["--virtual-time-budget=40000", "--dump-dom", url])
        if len(sys.argv) > 3:
            with open(sys.argv[3], "w", encoding="utf-8") as f:
                f.write(so)
        else:
            sys.stdout.write(so)
    else:
        print("unknown mode", mode)
        return 2
    if code != 0:
        print("[edge exit %s]" % code)
    if se.strip():
        tail = [l for l in se.splitlines() if l.strip()][-12:]
        print("[stderr]\n" + "\n".join(tail))
    return 0


if __name__ == "__main__":
    sys.exit(main())

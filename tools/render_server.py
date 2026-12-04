# -*- coding: utf-8 -*-
"""本地无头 Edge 渲染服务（必须在沙箱外运行）

背景：DSH 沙箱的受限令牌下，Edge 无法创建进程间通信用的命名管道，启动即崩溃
（mojo platform_channel CHECK failed / Lock file can not be created），所以截图与
排版校验必须用完全权限运行一次 Edge。本服务把这件事收拢成一个只监听 127.0.0.1
的本地接口，并且只允许渲染本工程里的两个页面，不访问外网。

接口（全部 GET）：
  /ping
  /lint                                   跑 index.html?lint，返回 #lint-out 文本
  /dom?page=index.html&query=?lint        返回 --dump-dom 的完整输出
  /shot?page=index.html&query=?&out=a.png 截图到 build/shots/a.png
"""
import html
import http.server
import json
import os
import re
import subprocess
import threading
import time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
EDGE = r"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
PROFILE = os.path.join(ROOT, "build", "edgeprof")
SHOTS = os.path.join(ROOT, "build", "shots")
PAGES = {
    "index.html": os.path.join(ROOT, "index.html"),
    "audio_test.html": os.path.join(HERE, "audio_test.html"),
    "flow_test.html": os.path.join(HERE, "flow_test.html"),
}
LOCK = threading.Lock()


def edge(args, timeout=240):
    cmd = [EDGE, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--mute-audio",
           "--no-first-run", "--no-default-browser-check", "--disable-extensions",
           "--allow-file-access-from-files", "--force-device-scale-factor=1",
           "--window-size=1946,1220", "--user-data-dir=" + PROFILE] + args
    t = time.time()
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    err = [l for l in p.stderr.splitlines() if l.strip() and "crashpad" not in l and "google_update" not in l]
    return {"code": p.returncode, "secs": round(time.time() - t, 1), "out": p.stdout, "err": "\n".join(err[-15:])}


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, fmt, *a):
        print("%s %s" % (time.strftime("%H:%M:%S"), fmt % a), flush=True)

    def reply(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        if u.path == "/ping":
            return self.reply({"ok": True})
        page = q.get("page", ["index.html"])[0]
        query = q.get("query", [""])[0]
        if u.path == "/lint":
            page, query = "index.html", "?lint"
            if q.get("q"):
                query = "?lint&" + q["q"][0]
            if not re.fullmatch(r"\?[A-Za-z0-9_=&.\-]*", query):
                return self.reply({"error": "bad q", "query": query}, 400)
        if page not in PAGES or not re.fullmatch(r"\?[A-Za-z0-9_=&.\-]*", query):
            return self.reply({"error": "bad request", "page": page, "query": query}, 400)
        url = "file:///" + PAGES[page].replace("\\", "/") + query
        with LOCK:
            try:
                if u.path == "/shot":
                    out = q.get("out", ["shot.png"])[0]
                    if not re.fullmatch(r"[A-Za-z0-9_.\-]+\.png", out):
                        return self.reply({"error": "bad out"}, 400)
                    os.makedirs(SHOTS, exist_ok=True)
                    dst = os.path.join(SHOTS, out)
                    if os.path.exists(dst):
                        os.remove(dst)
                    r = edge(["--virtual-time-budget=8000", "--screenshot=" + dst, url])
                    r["png"] = dst if os.path.exists(dst) else None
                    return self.reply(r)
                if u.path == "/dom":
                    return self.reply(edge(["--virtual-time-budget=60000", "--dump-dom", url]))
                if u.path == "/lint":
                    r = edge(["--virtual-time-budget=90000", "--dump-dom", "file:///" + PAGES["index.html"].replace("\\", "/") + query])
                    m = re.search(r'<pre id="lint-out">(.*?)</pre>', r["out"], re.S)
                    r["lint"] = html.unescape(m.group(1)) if m else None
                    r["out"] = ""
                    return self.reply(r)
            except Exception as e:  # noqa
                return self.reply({"error": repr(e)}, 500)
        return self.reply({"error": "not found"}, 404)


def main():
    os.makedirs(PROFILE, exist_ok=True)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print("render server on http://127.0.0.1:%d  root=%s" % (port, ROOT), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    import sys
    main()

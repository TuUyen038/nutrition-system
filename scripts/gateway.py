"""Reverse proxy nhỏ: 1 domain ngrok -> nhiều service theo tiền tố path (chỉ dùng thư viện chuẩn).
  /ai-service/...      -> localhost:8000/...
  /search-service/...  -> localhost:8001/...
Dùng:  python gateway.py [port]   (mặc định 8080)
"""
import sys
import time
import uuid
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROUTES = {"/ai-service": "http://127.0.0.1:8000", "/search-service": "http://127.0.0.1:8001"}
HOP = {"connection", "keep-alive", "transfer-encoding", "host", "content-length", "upgrade"}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _proxy(self):
        self._t0 = time.perf_counter()
        self._rid = self.headers.get("X-Request-Id") or uuid.uuid4().hex[:8]
        for prefix, target in ROUTES.items():
            if self.path == prefix or self.path.startswith(prefix + "/") or self.path.startswith(prefix + "?"):
                url = target + (self.path[len(prefix):] or "/")
                break
        else:
            return self._send(404, b'{"detail":"unknown service prefix"}', "application/json")
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)) or None
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP}
        headers["X-Request-Id"] = self._rid
        req = urllib.request.Request(url, data=body, headers=headers, method=self.command)
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                self._send(r.status, r.read(), r.headers.get("Content-Type"), r.headers)
        except urllib.error.HTTPError as e:
            self._send(e.code, e.read(), e.headers.get("Content-Type"), e.headers)
        except Exception as e:  # service chưa chạy / timeout
            self._send(502, ('{"detail":"upstream error: %s"}' % e).encode(), "application/json")

    def _send(self, code, body, ctype, src=None):
        self.send_response(code)
        for k, v in (src.items() if src else []):
            if k.lower() not in HOP and k.lower() != "content-type":
                self.send_header(k, v)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = do_HEAD = _proxy

    def log_message(self, fmt, *args):
        pass  # tắt log mặc định, dùng log_request bên dưới

    def log_request(self, code="-", size="-"):
        ms = round((time.perf_counter() - getattr(self, "_t0", time.perf_counter())) * 1000)
        ts = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()) + ".%03dZ" % (time.time() * 1000 % 1000)
        print(f"{ts} {self.client_address[0]} [gateway] {self.command} {self.path} → {code} ({ms}ms) req={getattr(self, '_rid', '-')}", flush=True)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()

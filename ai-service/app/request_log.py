"""Middleware log 1 dòng/request (dùng chung format với backend):
<ISO time> <IP> [<service>] GET /path?query → 200 (387ms) req=<id>
"""
import re
import time
import uuid
from datetime import datetime, timezone

from starlette.requests import Request

_SENSITIVE = re.compile(r"(token|password|secret|key|authorization)", re.I)
_SKIP = ("/health", "/docs", "/openapi.json", "/redoc")


def _mask(url: str) -> str:
    return re.sub(
        r"([?&])([^=&]+)=([^&]*)",
        lambda m: f"{m[1]}{m[2]}=***" if _SENSITIVE.search(m[2]) else m[0],
        url,
    )


def install(app, service: str):
    @app.middleware("http")
    async def _log(request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:8]
        start = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-Id"] = rid
            return response
        finally:
            path = request.url.path
            if request.method != "OPTIONS" and not path.startswith(_SKIP) and path != "/":
                ms = round((time.perf_counter() - start) * 1000)
                fwd = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
                ip = fwd or (request.client.host if request.client else "-")
                url = _mask(path + (f"?{request.url.query}" if request.url.query else ""))
                ts = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
                print(f"{ts} {ip} [{service}] {request.method} {url} → {status} ({ms}ms) req={rid}", flush=True)

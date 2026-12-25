"""Đo độ trễ Intent Router: cold start, p50/p95/p99 khi chạy trong tiến trình, và (tùy chọn) qua HTTP /router/classify.

Đo riêng:
  - cold start: tải model embedding, dựng router (embed các exemplar), câu classify đầu tiên.
  - warm: classify từng câu của data/eval/router_test.jsonl, lặp --repeats lần sau khi khởi động (warm-up bỏ ra ngoài).
    Báo cáo chung và theo cách router quyết định (keyword / embedding / ambiguous...), vì nhánh từ khóa không gọi model nên rất nhanh.
  - http (khi có --http): thời gian đi vòng qua mạng của một request (đo phía client) cùng `latency_ms` do server tự báo.

Ví dụ:
    venv/bin/python scripts/eval_router_latency.py
    venv/bin/python scripts/eval_router_latency.py --repeats 10 --http http://localhost:8000
    venv/bin/python scripts/eval_router_latency.py --http https://<ngrok>.ngrok-free.app --name remote
"""
import argparse
import json
import platform
import sys
import time
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config, embedding  # noqa: E402

RESULTS_DIR = config.EVAL_DIR / "results"


def pct(xs, q):
    return round(float(np.percentile(xs, q)), 2) if xs else None


def stats(xs):
    return {"n": len(xs), "mean": round(float(np.mean(xs)), 2) if xs else None, "p50": pct(xs, 50),
            "p95": pct(xs, 95), "p99": pct(xs, 99), "max": round(float(max(xs)), 2) if xs else None}


def load_texts(path):
    return [json.loads(l)["text"] for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]


def post_classify(base, text, timeout=15):
    req = urllib.request.Request(
        base.rstrip("/") + "/router/classify", data=json.dumps({"text": text}).encode("utf-8"),
        headers={"Content-Type": "application/json", **({"x-internal-key": config.INTERNAL_KEY} if config.INTERNAL_KEY else {})})
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = json.loads(r.read().decode("utf-8"))
    return (time.perf_counter() - t0) * 1000, body


def md_row(name, s):
    return f"| {name} | {s['n']} | {s['mean']} | {s['p50']} | {s['p95']} | {s['p99']} | {s['max']} |"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", type=Path, default=config.EVAL_DIR / "router_test.jsonl")
    ap.add_argument("--repeats", type=int, default=5)
    ap.add_argument("--warmup", type=int, default=10)
    ap.add_argument("--http", metavar="URL", default=None, help="đo thêm qua HTTP tới ai-service đang chạy")
    ap.add_argument("--name", default="router_latency")
    args = ap.parse_args()

    texts = load_texts(args.file)
    report = {"meta": {"date": time.strftime("%Y-%m-%d %H:%M"), "platform": platform.platform(),
                       "processor": platform.processor(), "embed_model": config.EMBED_MODEL,
                       "n_texts": len(texts), "repeats": args.repeats, "warmup": args.warmup}}

    # --- cold start
    t0 = time.perf_counter()
    embedding.get_model()
    t_model = (time.perf_counter() - t0) * 1000
    from app.intent_router import IntentRouter  # import sau để tách thời gian tải model
    t0 = time.perf_counter()
    router = IntentRouter()
    t_router = (time.perf_counter() - t0) * 1000
    t0 = time.perf_counter()
    router.classify(texts[0])
    t_first = (time.perf_counter() - t0) * 1000
    report["cold_start_ms"] = {"load_embedding_model": round(t_model, 1), "build_router": round(t_router, 1),
                               "first_classify": round(t_first, 1)}

    # --- warm, trong tiến trình
    for t in (texts * 2)[: args.warmup]:
        router.classify(t)
    allx, by_method, by_intent = [], defaultdict(list), defaultdict(list)
    for _ in range(args.repeats):
        for t in texts:
            t0 = time.perf_counter()
            res = router.classify(t)
            ms = (time.perf_counter() - t0) * 1000
            allx.append(ms)
            by_method[res.get("method", "?")].append(ms)
            by_intent[res.get("intent", "?")].append(ms)
    report["in_process_ms"] = {"all": stats(allx),
                               "by_method": {k: stats(v) for k, v in sorted(by_method.items())},
                               "by_intent": {k: stats(v) for k, v in sorted(by_intent.items())}}

    # --- qua HTTP
    if args.http:
        for t in texts[: args.warmup]:
            post_classify(args.http, t)
        client_ms, server_ms = [], []
        for _ in range(max(1, args.repeats // 2)):
            for t in texts:
                ms, body = post_classify(args.http, t)
                client_ms.append(ms)
                if body.get("latency_ms") is not None:
                    server_ms.append(float(body["latency_ms"]))
        report["http_ms"] = {"url": args.http, "client_round_trip": stats(client_ms), "server_reported": stats(server_ms)}

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    (RESULTS_DIR / f"{args.name}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    hdr = ["| Nhóm | n | trung bình | p50 | p95 | p99 | max |", "|---|---|---|---|---|---|---|"]
    md = [f"# Độ trễ Intent Router ({report['meta']['date']})", "",
          f"- Máy: {report['meta']['platform']} | embedding `{config.EMBED_MODEL}` | {len(texts)} câu x {args.repeats} lần (warm-up {args.warmup})", "",
          "## Cold start (ms)", "",
          f"- Tải model embedding: {report['cold_start_ms']['load_embedding_model']}",
          f"- Dựng router (embed exemplar): {report['cold_start_ms']['build_router']}",
          f"- Câu classify đầu tiên: {report['cold_start_ms']['first_classify']}", "",
          "## Warm, trong tiến trình (ms)", ""] + hdr + [md_row("tất cả", report["in_process_ms"]["all"])]
    md += [md_row(f"method={k}", v) for k, v in report["in_process_ms"]["by_method"].items()]
    md += [md_row(f"intent={k}", v) for k, v in report["in_process_ms"]["by_intent"].items()]
    if args.http:
        md += ["", f"## Qua HTTP `{args.http}` (ms)", ""] + hdr
        md += [md_row("client (vòng đi về)", report["http_ms"]["client_round_trip"]),
               md_row("server tự báo", report["http_ms"]["server_reported"])]
    (RESULTS_DIR / f"{args.name}.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md))
    print(f"\nĐã lưu {RESULTS_DIR / f'{args.name}.json'} và .md")


if __name__ == "__main__":
    main()

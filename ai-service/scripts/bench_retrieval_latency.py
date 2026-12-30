"""Đo độ trễ truy xuất (/rag/retrieve chạy trong tiến trình, không gồm mạng): cold start và p50/p95/p99 khi đã warm.

Mỗi câu của bộ đánh giá truy xuất (138 câu) được chạy --repeats lần sau --warmup câu khởi động; tách riêng câu có dấu
và câu không dấu (câu không dấu bật thêm BM25 nên chậm hơn). Dùng số trong file kết quả này khi nói "p95 truy xuất".

Ví dụ:
    venv/bin/python scripts/bench_retrieval_latency.py
    venv/bin/python scripts/bench_retrieval_latency.py --collection kb_e5_base --name e5     # dùng bởi compare_embed_models.py
    venv/bin/python scripts/bench_retrieval_latency.py --hybrid off
"""
import argparse
import json
import platform
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import bm25, config, embedding, retriever  # noqa: E402
from eval_retrieval import DEFAULT_FILES, load_rows  # noqa: E402

RESULTS_DIR = config.EVAL_DIR / "results"


def pct(xs, p):
    return round(float(np.percentile(xs, p)), 1) if xs else None


def stats(xs):
    return {"n": len(xs), "mean": round(float(np.mean(xs)), 1) if xs else None,
            "p50": pct(xs, 50), "p95": pct(xs, 95), "p99": pct(xs, 99), "max": round(max(xs), 1) if xs else None}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--collection", default=config.CHROMA_COLLECTION)
    ap.add_argument("--hybrid", choices=["off", "unaccented", "always"], default=None)
    ap.add_argument("--top-k", type=int, default=5)
    ap.add_argument("--repeats", type=int, default=5)
    ap.add_argument("--warmup", type=int, default=10)
    ap.add_argument("--name", default=None, help="lưu data/eval/results/retrieval_latency_<name>.json/.md")
    args = ap.parse_args()

    questions = [r["question"] for r in load_rows(DEFAULT_FILES)]
    t0 = time.perf_counter()
    embedding.get_model()
    load_ms = (time.perf_counter() - t0) * 1000
    t0 = time.perf_counter()
    if (args.hybrid or config.HYBRID_MODE) != "off":
        bm25.get_index(args.collection)
    bm25_ms = (time.perf_counter() - t0) * 1000
    t0 = time.perf_counter()
    retriever.retrieve(questions[0], top_k=args.top_k, collection=args.collection, rerank=False, hybrid=args.hybrid)
    first_ms = (time.perf_counter() - t0) * 1000
    for q in (questions * 2)[: args.warmup]:
        retriever.retrieve(q, top_k=args.top_k, collection=args.collection, rerank=False, hybrid=args.hybrid)

    all_ms, accented, unaccented = [], [], []
    for _ in range(args.repeats):
        for q in questions:
            t0 = time.perf_counter()
            retriever.retrieve(q, top_k=args.top_k, collection=args.collection, rerank=False, hybrid=args.hybrid)
            ms = (time.perf_counter() - t0) * 1000
            all_ms.append(ms)
            (unaccented if bm25.is_unaccented_vietnamese(q) else accented).append(ms)

    result = {
        "meta": {"date": time.strftime("%Y-%m-%d %H:%M"), "platform": platform.platform(), "embed_model": config.EMBED_MODEL,
                 "collection": args.collection, "hybrid": args.hybrid or config.HYBRID_MODE, "top_k": args.top_k,
                 "questions": len(questions), "repeats": args.repeats, "warmup": args.warmup},
        "cold_ms": {"load_model": round(load_ms, 1), "build_bm25": round(bm25_ms, 1), "first_query": round(first_ms, 1)},
        "warm_ms": {"all": stats(all_ms), "accented": stats(accented), "unaccented": stats(unaccented)},
    }
    w = result["warm_ms"]
    md = [f"# Độ trễ truy xuất ({result['meta']['date']})", "",
          f"- Máy: {result['meta']['platform']} | embedding `{config.EMBED_MODEL}` | collection `{args.collection}` | "
          f"hybrid `{result['meta']['hybrid']}` | top_k {args.top_k}",
          f"- {len(questions)} câu x {args.repeats} lần (warm-up {args.warmup} câu). Đo trong tiến trình, chưa gồm mạng và HTTP.",
          "", f"Cold start: tải model {result['cold_ms']['load_model']} ms, dựng BM25 {result['cold_ms']['build_bm25']} ms, "
          f"câu đầu tiên {result['cold_ms']['first_query']} ms.", "",
          "| Nhóm câu | n | trung bình | p50 | p95 | p99 | max |", "|---|---|---|---|---|---|---|"]
    for k, label in (("all", "tất cả"), ("accented", "có dấu"), ("unaccented", "không dấu (có BM25)")):
        s = w[k]
        md.append(f"| {label} | {s['n']} | {s['mean']} | {s['p50']} | {s['p95']} | {s['p99']} | {s['max']} |")
    text = "\n".join(md) + "\n"
    print(text)
    if args.name:
        RESULTS_DIR.mkdir(parents=True, exist_ok=True)
        (RESULTS_DIR / f"retrieval_latency_{args.name}.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
        (RESULTS_DIR / f"retrieval_latency_{args.name}.md").write_text(text, encoding="utf-8")
        print(f"Đã lưu data/eval/results/retrieval_latency_{args.name}.json/.md")


if __name__ == "__main__":
    main()

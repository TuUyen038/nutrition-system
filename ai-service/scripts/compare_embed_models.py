"""So sánh đối chứng hai model embedding: intfloat/multilingual-e5-base (đề cương) và BAAI/bge-m3 (đang dùng).

Cùng tài liệu, cùng cách chunk, cùng bộ 138 câu (126 có đáp án + 12 ngoài kho), cùng quy trình truy xuất của chatbot.
Các bước (mỗi bước chạy trong một tiến trình con với biến môi trường của model đó, nên không phải sửa .env):
  1. Nạp kho cho e5 vào collection riêng `kb_e5_base` (chỉ lần đầu, hoặc khi có --reingest). Collection bge-m3 giữ nguyên.
     e5 cần tiền tố "query: " / "passage: " (theo model card), bge-m3 thì không.
  2. eval_retrieval.py cho từng model, hai chế độ: chỉ vector (hybrid off, so model thuần) và cấu hình chatbot (hybrid mặc định).
  3. bench_retrieval_latency.py cho từng model (p50/p95 khi đã warm).
  4. Gộp bảng: chỉ số tổng, tách câu CHÉO NGÔN NGỮ (câu hỏi tiếng Việt, đáp án nằm trong tài liệu tiếng Anh) với câu cùng ngôn ngữ,
     câu không dấu; Usable@5/Reject@5 dùng ngưỡng tốt nhất của TỪNG model (thang cosine hai model khác nhau, dùng chung ngưỡng là không công bằng).

Ví dụ (ở thư mục ai-service, lần đầu tải e5 ~1 GB, nạp kho mất vài phút):
    venv/bin/python scripts/compare_embed_models.py
    venv/bin/python scripts/compare_embed_models.py --skip-latency          # nhanh hơn
    venv/bin/python scripts/compare_embed_models.py --report-only           # chỉ gộp lại bảng từ kết quả đã có
Kết quả: data/eval/results/embed_compare.md (+ .json)
"""
import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import config, vector_store  # noqa: E402

RESULTS_DIR = config.EVAL_DIR / "results"
MODELS = {
    "e5": {"label": "multilingual-e5-base", "collection": "kb_e5_base",
           "env": {"EMBED_MODEL": "intfloat/multilingual-e5-base", "EMBED_QUERY_PREFIX": "query: ",
                   "EMBED_PASSAGE_PREFIX": "passage: ", "EMBED_MAX_SEQ_LEN": "512"}},
    "bge": {"label": "bge-m3", "collection": config.CHROMA_COLLECTION,
            "env": {"EMBED_MODEL": "BAAI/bge-m3", "EMBED_QUERY_PREFIX": "", "EMBED_PASSAGE_PREFIX": "",
                    "EMBED_MAX_SEQ_LEN": "1024"}},
}
GRID = [round(0.30 + 0.02 * i, 2) for i in range(31)]  # 0.30 .. 0.90


def run(cmd, env_extra):
    env = {**os.environ, **env_extra}
    print("\n$ " + " ".join(cmd), flush=True)
    subprocess.run(cmd, cwd=ROOT, env=env, check=True)


def collection_exists(name):
    try:
        return vector_store.get_collection(name, create=False).count() > 0
    except Exception:
        return False


def doc_langs(collection):
    metas = vector_store.get_collection(collection, create=False).get(include=["metadatas"]).get("metadatas") or []
    return {m.get("doc_id"): m.get("lang") for m in metas if m}


def gold_lang_group(q_row, langs):
    """cheo = mọi tài liệu đáp án là tiếng Anh (câu hỏi luôn tiếng Việt); cung = có đáp án tiếng Việt."""
    labs = q_row.get("relevant", [])
    ls = {langs.get(l["doc_id"]) for l in labs}
    return "cheo" if ls and ls <= {"en"} else "cung"


def usable_reject(questions, thr):
    ans = [q for q in questions if q["kind"] == "answerable"]
    none = [q for q in questions if q["kind"] == "none"]
    ok = lambda c: c["vector_score"] is not None and c["vector_score"] >= thr.get(c["lang"], 1)
    usable = sum(any(c["grade"] and ok(c) for c in q["top"][:5]) for q in ans) / max(len(ans), 1)
    reject = sum(not any(ok(c) for c in q["top"][:5]) for q in none) / max(len(none), 1)
    f1 = 2 * usable * reject / (usable + reject) if usable + reject else 0.0
    return round(usable, 3), round(reject, 3), round(f1, 3)


def best_thresholds(questions):
    best = None
    for vi in GRID:
        for en in GRID:
            u, r, f = usable_reject(questions, {"vi": vi, "en": en})
            if best is None or f > best[0] or (f == best[0] and u > best[2]):
                best = (f, {"vi": vi, "en": en}, u, r)
    return best


def group_metrics(questions, rows_by_q, langs, pred):
    qs = [q for q in questions if q["kind"] == "answerable" and pred(q, rows_by_q[q["question"]], langs)]
    if not qs:
        return {"n": 0}
    m = lambda k: round(sum(q[k] for q in qs) / len(qs), 3)
    return {"n": len(qs), "hit@1": m("hit@1"), "hit@5": m("hit@5"), "mrr": m("rr"), "ndcg@5": m("ndcg@5")}


def report(args):
    sys.path.insert(0, str(ROOT / "scripts"))
    from eval_retrieval import DEFAULT_FILES, load_rows  # noqa: E402
    rows_by_q = {r["question"]: r for r in load_rows(DEFAULT_FILES)}
    out = {"date": time.strftime("%Y-%m-%d %H:%M"), "models": {}}
    for key, m in MODELS.items():
        langs = doc_langs(m["collection"])
        entry = {"label": m["label"], "collection": m["collection"]}
        for mode in ("dense", "system"):
            f = RESULTS_DIR / f"embcmp_{key}_{mode}.json"
            if not f.exists():
                continue
            res = json.loads(f.read_text(encoding="utf-8"))
            qs, s = res["questions"], res["summary"]
            f1, thr, u, r = best_thresholds(qs)
            entry[mode] = {
                "summary": {k: s.get(k) for k in ("n_answerable", "n_none", "hit@1", "hit@3", "hit@5", "hit@10", "ndcg@5", "mrr",
                                                  "en_share@5", "latency_p50_ms", "latency_p95_ms")},
                "best_thresholds": thr, "usable@5": u, "reject@5": r, "f1": f1,
                "cross_lingual": group_metrics(qs, rows_by_q, langs, lambda q, row, L: gold_lang_group(row, L) == "cheo"),
                "same_language": group_metrics(qs, rows_by_q, langs, lambda q, row, L: gold_lang_group(row, L) == "cung"),
                "unaccented": group_metrics(qs, rows_by_q, langs, lambda q, row, L: q.get("style") == "khong_dau"),
            }
        lat = RESULTS_DIR / f"retrieval_latency_embcmp_{key}.json"
        if lat.exists():
            entry["latency"] = json.loads(lat.read_text(encoding="utf-8"))
        out["models"][key] = entry
    (RESULTS_DIR / "embed_compare.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

    e, b = out["models"].get("e5", {}), out["models"].get("bge", {})
    md = [f"# So sánh multilingual-e5-base và bge-m3 ({out['date']})", "",
          "Cùng kho tài liệu, cùng cách chunk, cùng 138 câu (126 có đáp án, 12 ngoài kho) và cùng quy trình truy xuất của chatbot.",
          "Câu chéo ngôn ngữ = câu hỏi tiếng Việt mà đáp án chỉ nằm trong tài liệu tiếng Anh.", ""]

    def cell(entry, mode, path):
        v = entry.get(mode)
        for p in path:
            if not isinstance(v, dict):
                return "-"
            v = v.get(p)
        return "-" if v is None else str(v)

    for mode, title in (("dense", "Chỉ truy xuất vector (so sánh model thuần, không BM25)"),
                        ("system", "Cấu hình chatbot đang dùng (có BM25 cho câu không dấu)")):
        if mode not in e and mode not in b:
            continue
        md += [f"## {title}", "", "| Chỉ số | e5-base | bge-m3 |", "|---|---|---|"]
        rows = [("Hit@1", ["summary", "hit@1"]), ("Hit@5 (= Recall@5)", ["summary", "hit@5"]), ("MRR", ["summary", "mrr"]),
                ("nDCG@5", ["summary", "ndcg@5"]),
                ("Câu chéo Việt–Anh: số câu", ["cross_lingual", "n"]), ("Câu chéo Việt–Anh: Hit@5", ["cross_lingual", "hit@5"]),
                ("Câu chéo Việt–Anh: MRR", ["cross_lingual", "mrr"]),
                ("Câu cùng ngôn ngữ: Hit@5", ["same_language", "hit@5"]), ("Câu cùng ngôn ngữ: MRR", ["same_language", "mrr"]),
                ("Câu không dấu: Hit@5", ["unaccented", "hit@5"]),
                ("Ngưỡng tốt nhất (vi / en)", None),
                ("Usable@5 (ngưỡng tốt nhất)", ["usable@5"]), ("Reject@5 (ngưỡng tốt nhất)", ["reject@5"]),
                ("Độ trễ p95 trong lần đánh giá (ms)", ["summary", "latency_p95_ms"])]
        for name, path in rows:
            if path is None:
                f = lambda x: (f"{x[mode]['best_thresholds']['vi']} / {x[mode]['best_thresholds']['en']}" if mode in x else "-")
                md.append(f"| {name} | {f(e)} | {f(b)} |")
            else:
                md.append(f"| {name} | {cell(e, mode, path)} | {cell(b, mode, path)} |")
        md.append("")
    if "latency" in e or "latency" in b:
        md += ["## Độ trễ truy xuất khi đã warm (138 câu x nhiều lần, cấu hình chatbot)", "",
               "| | e5-base | bge-m3 |", "|---|---|---|"]
        for k, name in (("p50", "p50 (ms)"), ("p95", "p95 (ms)"), ("p99", "p99 (ms)")):
            g = lambda x: x.get("latency", {}).get("warm_ms", {}).get("all", {}).get(k, "-")
            md.append(f"| {name} | {g(e)} | {g(b)} |")
        g = lambda x: x.get("latency", {}).get("cold_ms", {}).get("load_model", "-")
        md.append(f"| Tải model lúc khởi động (ms) | {g(e)} | {g(b)} |")
        md.append("")
    md += ["Ghi chú: Hit@5 bằng Recall@5 vì mỗi câu được tính trúng khi có ít nhất một đoạn đúng trong top-5. "
           "Usable/Reject dùng ngưỡng cosine tốt nhất (F1) của từng model trên chính bộ này, nên là mức trần của mỗi model."]
    text = "\n".join(md) + "\n"
    (RESULTS_DIR / "embed_compare.md").write_text(text, encoding="utf-8")
    print("\n" + text + f"\nĐã lưu {RESULTS_DIR / 'embed_compare.md'}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reingest", action="store_true", help="nạp lại kho cho e5 dù đã có")
    ap.add_argument("--skip-latency", action="store_true")
    ap.add_argument("--report-only", action="store_true")
    args = ap.parse_args()
    py = sys.executable
    if not args.report_only:
        e5 = MODELS["e5"]
        if args.reingest or not collection_exists(e5["collection"]):
            run([py, "scripts/ingest.py", "--collection", e5["collection"], "--reset"], e5["env"])
        for key, m in MODELS.items():
            run([py, "scripts/eval_retrieval.py", "--collection", m["collection"], "--hybrid", "off",
                 "--save", f"embcmp_{key}_dense"], m["env"])
            run([py, "scripts/eval_retrieval.py", "--collection", m["collection"], "--save", f"embcmp_{key}_system"], m["env"])
            if not args.skip_latency:
                run([py, "scripts/bench_retrieval_latency.py", "--collection", m["collection"], "--name", f"embcmp_{key}"], m["env"])
    report(args)


if __name__ == "__main__":
    main()

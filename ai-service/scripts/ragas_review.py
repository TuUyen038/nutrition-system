"""Xuất ragas_qa.jsonl ra file dễ đọc để QC reference, rồi nhập ngược lại.

JSONL mỗi câu một dòng nên khó rà. `export` ghi file JSON thụt lề (mỗi trường một dòng) và kèm `gold_text`
(nguyên văn đoạn tài liệu đúng nhãn) để đối chiếu reference ngay trong file, không phải mở tài liệu gốc.

Quy trình:
    venv/bin/python scripts/ragas_review.py export            # -> data/eval/ragas_qa_review.json
    # mở file, với từng câu: sửa "reference" nếu sai, đổi "reference_status" thành "reviewed"
    #   (muốn bỏ câu không dùng được: đổi thành "rejected")
    venv/bin/python scripts/ragas_review.py import            # ghi ngược vào data/eval/ragas_qa.jsonl (có bản sao .bak)
    venv/bin/python scripts/ragas_review.py status            # đếm số câu theo trạng thái
"""
import argparse
import json
import shutil
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config  # noqa: E402

DEFAULT_JSONL = config.EVAL_DIR / "ragas_qa.jsonl"
DEFAULT_REVIEW = config.EVAL_DIR / "ragas_qa_review.json"


def read_jsonl(p):
    return [json.loads(l) for l in p.read_text(encoding="utf-8").splitlines() if l.strip()]


def gold_texts(rows, collection):
    """{(doc_id, section): text} cho mọi đoạn gold của các câu hỏi."""
    from app import vector_store
    col = vector_store.get_collection(collection, create=False)
    cache, out = {}, {}
    for r in rows:
        for g in r.get("gold", []):
            d = g["doc_id"]
            if d not in cache:
                data = col.get(where={"doc_id": d}, include=["documents", "metadatas"])
                cache[d] = list(zip(data["documents"], data["metadatas"]))
            for text, meta in cache[d]:
                if meta.get("section") == g["section"]:
                    out[(d, g["section"])] = text
                    break
    return out


def cmd_export(a):
    rows = read_jsonl(a.jsonl)
    texts = {} if a.no_gold_text else gold_texts(rows, a.collection)
    items = []
    for i, r in enumerate(rows, 1):
        seen, gold = set(), []
        for g in r.get("gold", []):  # hai đoạn gold cùng mục chỉ hiện một lần
            if (g["doc_id"], g["section"]) not in seen:
                seen.add((g["doc_id"], g["section"]))
                gold.append(g)
        item = {"id": i, "question": r["question"], "reference": r["reference"],
                "reference_status": r.get("reference_status", "draft"),
                "topic": r.get("topic"), "style": r.get("style"), "reference_model": r.get("reference_model"),
                "gold": gold}
        if not a.no_gold_text:
            item["gold_text"] = [texts.get((g["doc_id"], g["section"]), "(không tìm thấy đoạn)") for g in gold]
        items.append(item)
    a.review.write_text(json.dumps(items, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Đã ghi {len(items)} câu -> {a.review}")


def cmd_import(a):
    items = json.loads(a.review.read_text(encoding="utf-8"))
    if a.mark_all_reviewed:
        for it in items:
            if it.get("reference_status") == "draft":
                it["reference_status"] = "reviewed"
    kept = [it for it in items if it.get("reference_status") != "rejected"]
    shutil.copy(a.jsonl, a.jsonl.with_suffix(".jsonl.bak"))
    drop = {"id", "gold_text"}
    a.jsonl.write_text("\n".join(json.dumps({k: v for k, v in it.items() if k not in drop}, ensure_ascii=False)
                                 for it in kept) + "\n", encoding="utf-8")
    print(f"Đã ghi {len(kept)} câu -> {a.jsonl} (bỏ {len(items) - len(kept)} câu rejected; bản cũ: {a.jsonl.name}.bak)")


def cmd_status(a):
    src = a.review if a.review.exists() and a.from_review else a.jsonl
    rows = json.loads(src.read_text(encoding="utf-8")) if src.suffix == ".json" else read_jsonl(src)
    print(src, dict(Counter(r.get("reference_status", "draft") for r in rows)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["export", "import", "status"])
    ap.add_argument("--jsonl", type=Path, default=DEFAULT_JSONL)
    ap.add_argument("--review", type=Path, default=DEFAULT_REVIEW)
    ap.add_argument("--collection", default=config.CHROMA_COLLECTION)
    ap.add_argument("--no-gold-text", action="store_true", help="không kèm nguyên văn đoạn tài liệu")
    ap.add_argument("--mark-all-reviewed", action="store_true", help="khi import: đổi mọi câu còn 'draft' thành 'reviewed'")
    ap.add_argument("--from-review", action="store_true", help="khi status: đếm từ file review thay vì jsonl")
    a = ap.parse_args()
    {"export": cmd_export, "import": cmd_import, "status": cmd_status}[a.cmd](a)


if __name__ == "__main__":
    main()

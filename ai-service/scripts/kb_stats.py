"""Thống kê kho tri thức đang dùng: số tài liệu, số chunk, theo ngôn ngữ và cơ quan ban hành.

Đọc thẳng metadata trong ChromaDB (không cần tải model), nên ra đúng con số của collection chatbot đang dùng.
Dùng số này khi viết báo cáo / trả lời hội đồng, thay vì đếm file trong data/raw (có file bị loại trong sources.yaml).

Ví dụ:
    venv/bin/python scripts/kb_stats.py                          # collection trong .env
    venv/bin/python scripts/kb_stats.py --collection nutrition_kb --save   # lưu data/eval/results/kb_stats_<collection>.md
"""
import argparse
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config, vector_store  # noqa: E402


def org_group(org: str) -> str:
    o = (org or "").lower()
    if "ods" in o or "dietary supplements" in o:
        return "NIH ODS"
    if "acsm" in o or "sports medicine" in o:
        return "ACSM"
    if "hhs" in o or "health and human services" in o:
        return "HHS (Hoa Kỳ)"
    if "who" in o or "world health" in o or "y tế thế giới" in o:
        return "WHO"
    if "viện dinh dưỡng" in o:
        return "Viện Dinh dưỡng Quốc gia"
    if "bộ y tế" in o:
        return "Bộ Y tế"
    return org or "(không ghi)"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--collection", default=config.CHROMA_COLLECTION)
    ap.add_argument("--save", action="store_true")
    args = ap.parse_args()

    col = vector_store.get_collection(args.collection, create=False)
    metas = [m for m in (col.get(include=["metadatas"]).get("metadatas") or []) if m]
    chunks_per_doc = Counter(m.get("doc_id") for m in metas)
    doc_meta = {}
    for m in metas:
        doc_meta.setdefault(m.get("doc_id"), m)

    by_group = defaultdict(lambda: [0, 0])
    by_lang = defaultdict(lambda: [0, 0])
    for doc, n in chunks_per_doc.items():
        m = doc_meta[doc]
        g = org_group(m.get("org"))
        by_group[g][0] += 1
        by_group[g][1] += n
        by_lang[m.get("lang") or "?"][0] += 1
        by_lang[m.get("lang") or "?"][1] += n

    sizes = sorted(chunks_per_doc.values())
    md = [f"# Thống kê kho tri thức `{args.collection}` ({time.strftime('%Y-%m-%d %H:%M')})", "",
          f"- Model embedding (.env): `{config.EMBED_MODEL}`",
          f"- **{len(chunks_per_doc)} tài liệu, {len(metas)} chunk** "
          f"(trung bình {len(metas) / max(len(chunks_per_doc), 1):.1f} chunk/tài liệu, ít nhất {sizes[0] if sizes else 0}, nhiều nhất {sizes[-1] if sizes else 0})",
          "", "| Nguồn | Số tài liệu | Số chunk |", "|---|---|---|"]
    for g, (d, n) in sorted(by_group.items(), key=lambda x: -x[1][1]):
        md.append(f"| {g} | {d} | {n} |")
    md += ["", "| Ngôn ngữ | Số tài liệu | Số chunk |", "|---|---|---|"]
    for g, (d, n) in sorted(by_lang.items()):
        md.append(f"| {g} | {d} | {n} |")
    md += ["", "## Từng tài liệu", "", "| doc_id | Cơ quan | Năm | Ngôn ngữ | Số chunk |", "|---|---|---|---|---|"]
    for doc, n in sorted(chunks_per_doc.items()):
        m = doc_meta[doc]
        md.append(f"| {doc} | {m.get('org') or ''} | {m.get('year') or ''} | {m.get('lang') or ''} | {n} |")
    text = "\n".join(md) + "\n"
    print(text)
    if args.save:
        out = config.EVAL_DIR / "results" / f"kb_stats_{args.collection}.md"
        out.write_text(text, encoding="utf-8")
        print(f"Đã lưu {out}")


if __name__ == "__main__":
    main()

"""Đo mức "gần đủ": cứu được bao nhiêu câu có đáp án, và để lọt bao nhiêu câu kho không có đáp án.

Chỉ hỏi LLM với các câu KHÔNG có chunk nào đạt ngưỡng nhưng có chunk `near` nên chạy vài phút.
  - Câu có đáp án: "cứu đúng" khi chunk được giữ khớp nhãn relevant/accept.
  - Câu ngoài kho: "lọt" khi LLM vẫn trích được câu gốc. Phải đọc lại từng câu lọt: nhãn "ngoài kho" cũng có thể sai.

    venv/bin/python scripts/eval_near.py                       # Ollama qwen2.5:7b-instruct
    venv/bin/python scripts/eval_near.py --provider gemini --model gemini-2.5-flash-lite
Kết quả: data/eval/results/<name>.md
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import config, evaluation, retriever  # noqa: E402
import evidence  # noqa: E402
import llm_clients  # noqa: E402

FILES = ["retrieval_exercise", "retrieval_qa", "retrieval_ods", "retrieval_generic"]


def load_rows():
    rows = []
    for name in FILES:
        for line in (config.EVAL_DIR / f"{name}.jsonl").read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            has_gold = bool(r.get("relevant") or r.get("accept"))
            if name == "retrieval_generic" and r.get("expect") != "none":
                continue  # bộ generic chỉ lấy câu ngoài kho (giống eval_ablation.py)
            rows.append({**r, "has_gold": has_gold})
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", choices=["ollama", "gemini"], default="ollama")
    ap.add_argument("--model", default="qwen2.5:7b-instruct")
    ap.add_argument("--name", default="near_evidence_v2")
    args = ap.parse_args()
    if args.provider == "ollama":
        llm_clients.ollama_check([args.model])

    count = {True: {"n": 0, "pass": 0, "near": 0, "kept": 0, "correct": 0},
             False: {"n": 0, "pass": 0, "near": 0, "kept": 0, "correct": 0}}
    detail = []
    for r in load_rows():
        c = count[r["has_gold"]]
        c["n"] += 1
        chunks = retriever.retrieve(r["question"], top_k=5, rerank=False)["chunks"]
        if any(x["relevant"] for x in chunks):
            c["pass"] += 1
            continue
        near = [x for x in chunks if x["near"]]
        if not near:
            continue
        c["near"] += 1
        t0 = time.perf_counter()
        calls = []

        def ask(prompt):
            calls.append(prompt)
            return llm_clients.generate(args.provider, args.model, prompt)

        kept = evidence.select_near_chunks(ask, r["question"], near)
        correct = r["has_gold"] and any(evaluation.grade(x, r) for x in kept)
        c["kept"] += bool(kept)
        c["correct"] += bool(correct)
        refused = "từ chối (câu trích lạc đề)" if len(calls) > 1 else "từ chối"
        verdict = refused if not kept else ("cứu đúng" if correct else "SAI ĐOẠN" if r["has_gold"] else "LỌT")
        detail.append((r["question"], "có" if r["has_gold"] else "không", verdict,
                       " / ".join(x["quote"].replace("|", " ").replace("\n", " ")[:160] for x in kept) or "-"))
        print(f"{verdict:<9} {time.perf_counter() - t0:5.1f}s | {r['question']}", flush=True)

    a, n = count[True], count[False]
    md = [f"# Mức \"gần đủ\" ({time.strftime('%Y-%m-%d %H:%M')})", "",
          f"- Collection `{config.CHROMA_COLLECTION}` | `{args.model}` | RAG_NEAR_DELTA {config.RAG_NEAR_DELTA}", "",
          "| | Câu có đáp án | Câu ngoài kho |", "|---|---|---|",
          f"| Tổng | {a['n']} | {n['n']} |",
          f"| Đạt ngưỡng sẵn | {a['pass']} | {n['pass']} (lọt từ trước) |",
          f"| Rơi vào mức gần đủ | {a['near']} | {n['near']} |",
          f"| LLM trích được câu gốc | {a['kept']} (đúng đoạn {a['correct']}) | {n['kept']} (lọt thêm) |",
          "", "| Câu hỏi | Kho có đáp án | Kết quả | Câu gốc được trích |", "|---|---|---|---|",
          *[f"| {q} | {g} | {v} | {t} |" for q, g, v, t in detail]]
    out = config.EVAL_DIR / "results" / f"{args.name}.md"
    out.write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n" + "\n".join(md) + f"\n\nĐã lưu {out}")


if __name__ == "__main__":
    main()

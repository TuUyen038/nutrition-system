"""Soạn NHÁP đáp án chuẩn (`reference`) cho bộ câu hỏi Ragas, từ chính đoạn tài liệu đã gán nhãn.

Context Recall của Ragas bắt buộc có `reference`. Script lấy các câu hỏi có đáp án trong data/eval/retrieval_*.jsonl,
tìm đoạn tài liệu đúng nhãn (doc_id + section) giống câu hỏi nhất, nhờ LLM (mặc định Ollama chạy local) viết đáp án 1-3 câu CHỈ từ đoạn đó.
Kết quả là bản nháp: cần người rà lại (mở file, sửa `reference`, đổi `reference_status` thành "reviewed").

Ví dụ:
    venv/bin/python scripts/draft_ragas_refs.py                       # Ollama, qwen2.5:7b-instruct
    venv/bin/python scripts/draft_ragas_refs.py --provider gemini --model gemini-2.5-flash   # dùng Gemini (cần khóa)
    venv/bin/python scripts/draft_ragas_refs.py --per-topic 12 --seed 7   # lấy mẫu mỗi nhóm tối đa 12 câu
    venv/bin/python scripts/draft_ragas_refs.py --out data/eval/ragas_qa.jsonl
    venv/bin/python scripts/draft_ragas_refs.py --per-topic 12 --seed 7 --resume   # chỉ làm lại các câu còn thiếu/bị bỏ, giữ nguyên câu đã có
"""
import argparse
import json
import random
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import config, embedding, vector_store  # noqa: E402
from eval_retrieval import load_rows  # noqa: E402
import llm_clients  # noqa: E402

NO_INFO = "KHONG_DU_THONG_TIN"
PROMPT = """Bạn viết đáp án chuẩn cho bộ đánh giá hệ thống hỏi đáp dinh dưỡng và vận động.

Câu hỏi: {question}

Đoạn tài liệu (nguồn duy nhất được dùng):
{chunks}

Yêu cầu:
- Trả lời bằng tiếng Việt, 1 đến 3 câu, chỉ dùng thông tin có trong đoạn tài liệu.
- Giữ nguyên số liệu và đơn vị như trong tài liệu; không suy diễn, không thêm kiến thức ngoài.
- Nếu đoạn tài liệu không đủ để trả lời câu hỏi, chỉ trả đúng một từ: {no_info}
"""


RETRY_NOTE = """
Lưu ý: đoạn tài liệu có thể bằng tiếng Anh; hãy đọc kỹ và dịch ý sang tiếng Việt. Nếu tài liệu nêu kết luận "không cải thiện", "chưa rõ" hoặc "kết quả không nhất quán" thì đó chính là câu trả lời, hãy nói đúng như vậy. Chỉ trả {no_info} khi tài liệu hoàn toàn không đề cập chủ đề của câu hỏi.
"""
CJK_RE = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]")


def _plain(text):
    t = unicodedata.normalize("NFD", text or "").replace("đ", "d").replace("Đ", "D")
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"[^A-Za-z0-9]", "", t).upper()


def bad_reference(ref):
    """Trả về lý do nếu đáp án nháp không dùng được, ngược lại None."""
    if not ref or not ref.strip():
        return "rỗng"
    plain = _plain(ref)
    if "KHONGDUTHONGTIN" in plain or (len(plain) < 40 and plain.startswith("KHONGDU")):
        return "model báo không đủ thông tin"
    if CJK_RE.search(ref):
        return "lẫn chữ Trung/Nhật/Hàn"
    return None


def gold_chunks(col, row, qvec, top=2):
    """Các đoạn thuộc nhãn `relevant` của câu hỏi, xếp theo cosine với câu hỏi."""
    found = []
    for lab in row.get("relevant", []):
        data = col.get(where={"doc_id": lab["doc_id"]}, include=["documents", "metadatas", "embeddings"])
        sec = (lab.get("section") or "").lower()
        for cid, doc, meta, vec in zip(data["ids"], data["documents"], data["metadatas"], data["embeddings"]):
            if sec and sec not in (meta.get("section") or "").lower():
                continue
            v = np.asarray(vec, dtype=float)
            cos = float(qvec @ v / ((np.linalg.norm(qvec) * np.linalg.norm(v)) or 1.0))
            found.append((cos, cid, doc, meta))
    found.sort(key=lambda x: x[0], reverse=True)
    return found[:top]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", type=Path, nargs="+", default=[
        config.EVAL_DIR / "retrieval_qa.jsonl", config.EVAL_DIR / "retrieval_exercise.jsonl",
        config.EVAL_DIR / "retrieval_ods.jsonl"])
    ap.add_argument("--collection", default=config.CHROMA_COLLECTION)
    ap.add_argument("--provider", choices=["ollama", "gemini"], default="ollama")
    ap.add_argument("--model", default="qwen2.5:7b-instruct", help="model soạn đáp án nháp (đừng dùng lại làm giám khảo Ragas)")
    ap.add_argument("--per-topic", type=int, default=None, help="tối đa N câu mỗi nhóm (lấy mẫu ngẫu nhiên)")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", type=Path, default=config.EVAL_DIR / "ragas_qa.jsonl")
    ap.add_argument("--resume", action="store_true", help="giữ các câu đã có trong --out, chỉ soạn thêm câu còn thiếu")
    ap.add_argument("--top", type=int, default=2, help="số đoạn gold đưa cho model lần đầu")
    ap.add_argument("--retry-top", type=int, default=4, help="số đoạn gold khi thử lại câu bị bỏ (0 = không thử lại)")
    ap.add_argument("--skipped-out", type=Path, default=config.EVAL_DIR / "ragas_qa_skipped.jsonl")
    args = ap.parse_args()

    rows = [r for r in load_rows(args.file) if r.get("relevant") and r.get("expect") != "none"]
    if args.per_topic:
        groups = defaultdict(list)
        for r in rows:
            groups[r["topic"]].append(r)
        rng = random.Random(args.seed)
        rows = [r for g in groups.values() for r in rng.sample(g, min(args.per_topic, len(g)))]
    print(f"{len(rows)} câu hỏi; collection={args.collection}")

    embedding.get_model()
    col = vector_store.get_collection(args.collection, create=False)
    if args.provider == "ollama":
        llm_clients.ollama_check([args.model])
    out, skipped = [], []
    done = set()
    if args.resume and args.out.exists():
        out = [json.loads(l) for l in args.out.read_text(encoding="utf-8").splitlines() if l.strip()]
        done = {x["question"] for x in out}
        print(f"--resume: giữ {len(out)} câu đã có")
    for i, r in enumerate(rows, 1):
        if r["question"] in done:
            continue
        qvec = np.asarray(embedding.embed_queries([r["question"]])[0], dtype=float)
        pool = gold_chunks(col, r, qvec, top=max(args.top, args.retry_top))
        if not pool:
            print(f"[{i}] bỏ qua (không thấy đoạn đúng nhãn): {r['question']}")
            skipped.append({"question": r["question"], "topic": r["topic"], "reason": "không thấy đoạn đúng nhãn"})
            continue

        def ask(chunks, retry=False):
            text = "\n\n".join(f"[{m.get('title')} | {m.get('section')}]\n{d}" for _, _, d, m in chunks)
            prompt = PROMPT.format(question=r["question"], chunks=text, no_info=NO_INFO)
            if retry:
                prompt += RETRY_NOTE.format(no_info=NO_INFO)
            return llm_clients.generate(args.provider, args.model, prompt)

        gold = pool[:args.top]
        ref = ask(gold)
        why = bad_reference(ref)
        if why and args.retry_top and len(pool) > 0:
            print(f"[{i}] lần 1 không dùng được ({why}), thử lại với {min(args.retry_top, len(pool))} đoạn")
            gold = pool[:args.retry_top]
            ref = ask(gold, retry=True)
            why = bad_reference(ref)
        if why:
            print(f"[{i}] bỏ qua ({why}): {r['question']}")
            skipped.append({"question": r["question"], "topic": r["topic"], "reason": why,
                            "gold": [{"doc_id": m.get("doc_id"), "section": m.get("section")} for _, _, _, m in pool]})
            continue
        out.append({
            "question": r["question"], "reference": ref.strip(), "reference_status": "draft", "reference_model": f"{args.provider}:{args.model}",
            "topic": r["topic"], "style": r.get("style"),
            "gold": [{"doc_id": m.get("doc_id"), "section": m.get("section")} for _, _, _, m in gold],
        })
        print(f"[{i}/{len(rows)}] {r['question']}\n    -> {ref}", flush=True)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in out) + "\n", encoding="utf-8")
    args.skipped_out.write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in skipped) + ("\n" if skipped else ""), encoding="utf-8")
    print(f"\nĐã ghi {len(out)} câu (bỏ qua {len(skipped)}, danh sách + lý do -> {args.skipped_out}) -> {args.out}\nNHỚ rà lại `reference` rồi đổi reference_status thành \"reviewed\".")


if __name__ == "__main__":
    main()

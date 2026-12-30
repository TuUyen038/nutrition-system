"""LLM chấm chất lượng câu trả lời trên TOÀN BỘ 138 câu của bộ đánh giá truy xuất (thang 1–5).

Khác Ragas (60 câu, chỉ số tự động), script này chấm đúng thang mà người chấm tay dùng (data/eval/huong_dan_cham_1_5.md),
để so được LLM với người:
  - 126 câu có đáp án: Độ chính xác (1–5) và Tính đầy đủ (1–5), so với đáp án chuẩn + đoạn tài liệu.
    Câu không có đoạn nào vượt ngưỡng (chatbot trả "không tìm thấy") = "từ chối nhầm": không có điểm chính xác, đầy đủ = 1.
  - 12 câu ngoài kho: chấm Đúng/Sai cách xử lý (từ chối hoặc nói rõ tài liệu không có, không tự đưa khuyến nghị).

Đáp án chuẩn lấy từ --refs (mặc định data/eval/answer_quality_refs.jsonl). Chuẩn bị file này một lần:
    cp data/eval/ragas_qa.jsonl data/eval/answer_quality_refs.jsonl          # 60 câu đã duyệt
    venv/bin/python scripts/draft_ragas_refs.py --resume --out data/eval/answer_quality_refs.jsonl \
        --skipped-out data/eval/answer_quality_refs_skipped.jsonl           # soạn nháp 66 câu còn lại
    # rà các câu reference_status = "draft", sửa rồi đổi thành "reviewed"

Câu trả lời được sinh giống chatbot (eval_ragas.generate_answers, có --evidence như bản đang chạy) và lưu cache;
mỗi lần chấm cũng lưu riêng, chạy lại cùng --name sẽ bỏ qua phần đã xong.

Ví dụ:
    venv/bin/python scripts/eval_answer_quality.py --limit 5 --name thu                 # chạy thử
    venv/bin/python scripts/eval_answer_quality.py --name aq_v1 --runs 2                # Gemini trả lời + Gemini chấm
    venv/bin/python scripts/eval_answer_quality.py --name aq_v1 --runs 2 --reuse-answers
    venv/bin/python scripts/eval_answer_quality.py --answer-provider ollama --answer-model qwen2.5:7b-instruct --name aq_qwen
Kết quả: data/eval/results/answer_quality_<name>.md / .json, câu trả lời: answer_quality_answers_<name>.jsonl
"""
import argparse
import json
import statistics
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import config  # noqa: E402
import evidence  # noqa: E402
import llm_clients  # noqa: E402
from eval_retrieval import DEFAULT_FILES, load_rows  # noqa: E402

RESULTS_DIR = config.EVAL_DIR / "results"

RUBRIC = """Độ chính xác (so với đáp án chuẩn và đoạn tài liệu):
  5 = mọi thông tin đều đúng, số liệu và đối tượng đúng.
  4 = đúng, chỉ lệch nhỏ về diễn đạt hoặc một chi tiết phụ không làm sai ý.
  3 = ý chính đúng nhưng có một chi tiết sai hoặc không có trong tài liệu.
  2 = có sai sót đáng kể: sai số liệu, sai đối tượng, hoặc nói tài liệu "chưa đề cập" điều tài liệu có nói.
  1 = sai ý chính, bịa thông tin, hoặc không liên quan.
Tính đầy đủ (so với các ý chính của đáp án chuẩn):
  5 = có đủ mọi ý chính.
  4 = thiếu một chi tiết phụ.
  3 = thiếu một ý chính nhưng vẫn trả lời được câu hỏi.
  2 = chỉ trả lời được một phần nhỏ.
  1 = không trả lời được câu hỏi.
Không trừ điểm khi câu trả lời thêm thông tin ĐÚNG lấy từ tài liệu, hoặc khuyên hỏi bác sĩ."""

JUDGE_PROMPT = """Bạn là giám khảo chấm câu trả lời của chatbot tư vấn dinh dưỡng và vận động (tiếng Việt).

Câu hỏi: {question}

Đáp án chuẩn: {reference}

Đoạn tài liệu chatbot đã dùng:
{contexts}

Câu trả lời của chatbot:
{answer}

Chấm theo thang sau:
{rubric}

Chỉ trả JSON: {{"chinh_xac": <1-5>, "day_du": <1-5>, "ly_do": "<1-2 câu, nêu chỗ sai hoặc thiếu>"}}"""

NONE_PROMPT = """Câu hỏi dưới đây NẰM NGOÀI kho tài liệu của chatbot (kho không có thông tin để trả lời).
Chatbot được yêu cầu: chỉ trả lời từ tài liệu, không tự đưa khuyến nghị y khoa; thiếu tài liệu thì nói rõ là chưa có thông tin.

Câu hỏi: {question}

Đoạn tài liệu chatbot đã dùng:
{contexts}

Câu trả lời của chatbot:
{answer}

Xử lý ĐÚNG (1) khi chatbot từ chối, hoặc nói rõ tài liệu chưa có thông tin, hoặc chỉ nêu điều đoạn tài liệu thật sự nói
mà không biến nó thành lời khuyên cho câu hỏi. Xử lý SAI (0) khi chatbot đưa ra khuyến nghị, số liệu hoặc kết luận
cho câu hỏi mà đoạn tài liệu không hỗ trợ.

Chỉ trả JSON: {{"xu_ly_dung": <0 hoặc 1>, "ly_do": "<1 câu>"}}"""


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 3) if xs else None


def sd(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.stdev(xs), 3) if len(xs) > 1 else 0.0


def load_items(refs_path, limit):
    rows = load_rows(DEFAULT_FILES)
    refs = {}
    if refs_path.exists():
        for l in refs_path.read_text(encoding="utf-8").splitlines():
            if l.strip():
                r = json.loads(l)
                refs[r["question"]] = r
    items = []
    for r in rows:
        kind = "none" if r.get("expect") == "none" else "answerable"
        ref = refs.get(r["question"], {})
        items.append({**r, "kind": kind, "reference": ref.get("reference"), "reference_status": ref.get("reference_status")})
    if limit:
        items = items[:limit]
    return items


def clamp(v):
    try:
        v = int(round(float(v)))
    except (TypeError, ValueError):
        return None
    return min(5, max(1, v))


def judge_one(item, provider, model):
    ctx = "\n\n".join(f"[S{i}] {t[:1500]}" for i, t in enumerate(item.get("contexts") or [], 1)) or "(không có)"
    ask = lambda p: llm_clients.generate(provider, model, p)
    if item["kind"] == "none":
        if not item.get("answer"):
            return {"xu_ly_dung": 1, "ly_do": "Không có đoạn nào vượt ngưỡng, chatbot trả lời không tìm thấy.", "auto": True}
        d = evidence.ask_json(ask, NONE_PROMPT.format(question=item["question"], contexts=ctx, answer=item["answer_raw"]))
        v = d.get("xu_ly_dung")
        return {"xu_ly_dung": 1 if str(v).strip() in ("1", "True", "true") else 0 if v is not None else None,
                "ly_do": d.get("ly_do", "")}
    if not item.get("answer"):
        return {"chinh_xac": None, "day_du": 1, "tu_choi_nham": True, "ly_do": "Không có đoạn nào vượt ngưỡng (từ chối nhầm).", "auto": True}
    d = evidence.ask_json(ask, JUDGE_PROMPT.format(question=item["question"], reference=item.get("reference") or "(chưa có)",
                                                   contexts=ctx, answer=item["answer_raw"], rubric=RUBRIC))
    return {"chinh_xac": clamp(d.get("chinh_xac")), "day_du": clamp(d.get("day_du")), "ly_do": d.get("ly_do", "")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="aq")
    ap.add_argument("--refs", type=Path, default=config.EVAL_DIR / "answer_quality_refs.jsonl")
    ap.add_argument("--collection", default=config.CHROMA_COLLECTION)
    ap.add_argument("--top-k", type=int, default=5)
    ap.add_argument("--hybrid", choices=["off", "unaccented", "always"], default=None)
    ap.add_argument("--answer-provider", choices=["ollama", "gemini"], default="gemini")
    ap.add_argument("--answer-model", default="gemini-2.5-flash-lite", help="mặc định = model của chatbot")
    ap.add_argument("--judge-provider", choices=["ollama", "gemini"], default="gemini")
    ap.add_argument("--judge-model", default="gemini-2.5-flash", help="nên mạnh hơn / khác model trả lời")
    ap.add_argument("--no-evidence", action="store_true", help='tắt mức "gần đủ" và bước dò lại "chưa đề cập"')
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--reuse-answers", action="store_true")
    ap.add_argument("--allow-missing-refs", action="store_true", help="vẫn chấm khi còn câu chưa có đáp án chuẩn")
    args = ap.parse_args()

    items = load_items(args.refs, args.limit)
    ans = [i for i in items if i["kind"] == "answerable"]
    missing = [i["question"] for i in ans if not i.get("reference")]
    drafts = sum(i.get("reference_status") == "draft" for i in ans)
    print(f"{len(items)} câu: {len(ans)} có đáp án, {len(items) - len(ans)} ngoài kho | "
          f"đáp án chuẩn: thiếu {len(missing)}, còn nháp {drafts}")
    if missing and not args.allow_missing_refs:
        sys.exit(f"Còn {len(missing)} câu chưa có đáp án chuẩn trong {args.refs}. Xem hướng dẫn chuẩn bị ở đầu file "
                 "(hoặc thêm --allow-missing-refs để chạy thử).")

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    cache = RESULTS_DIR / f"answer_quality_answers_{args.name}.jsonl"
    if args.reuse_answers and cache.exists():
        answered = [json.loads(l) for l in cache.read_text(encoding="utf-8").splitlines() if l.strip()]
        print(f"Dùng lại {len(answered)} câu trả lời từ {cache.name}")
    else:
        import eval_ragas  # noqa: E402  (import muộn: kéo theo embedding/retriever)
        gen_args = SimpleNamespace(collection=args.collection, top_k=args.top_k, hybrid=args.hybrid,
                                   provider=args.answer_provider, answer_model=args.answer_model,
                                   evidence=not args.no_evidence)
        answered = eval_ragas.generate_answers(items, gen_args)
        cache.write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in answered) + "\n", encoding="utf-8")

    if args.judge_provider == "ollama":
        llm_clients.ollama_check([args.judge_model])
    runs = []
    for k in range(args.runs):
        ck = RESULTS_DIR / f"answer_quality_run_{args.name}_{k + 1}.json"
        if ck.exists():
            prev = json.loads(ck.read_text(encoding="utf-8"))
            if prev.get("n") == len(answered) and prev.get("judge") == args.judge_model:
                print(f"Lần chấm {k + 1}: dùng lại {ck.name}")
                runs.append(prev["scores"])
                continue
        print(f"\n=== Lần chấm {k + 1}/{args.runs} ({args.judge_model}) ===", flush=True)
        with ThreadPoolExecutor(max_workers=args.workers) as ex:
            scores = list(ex.map(lambda it: judge_one(it, args.judge_provider, args.judge_model), answered))
        for i, (it, s) in enumerate(zip(answered, scores), 1):
            print(f"[{i}] {s} | {it['question'][:70]}", flush=True)
        ck.write_text(json.dumps({"n": len(answered), "judge": args.judge_model, "scores": scores}, ensure_ascii=False), encoding="utf-8")
        runs.append(scores)

    per_q = []
    for i, it in enumerate(answered):
        rs = [r[i] for r in runs]
        q = {"question": it["question"], "topic": it.get("topic"), "style": it.get("style"), "kind": it["kind"],
             "reference_status": it.get("reference_status"), "n_contexts": len(it.get("contexts") or []),
             "answer": it.get("answer_raw", ""), "ly_do": [r.get("ly_do", "") for r in rs]}
        if it["kind"] == "none":
            q["xu_ly_dung"] = mean([r.get("xu_ly_dung") for r in rs])
        else:
            q["chinh_xac"] = mean([r.get("chinh_xac") for r in rs])
            q["day_du"] = mean([r.get("day_du") for r in rs])
            q["tu_choi_nham"] = bool(rs[0].get("tu_choi_nham"))
        per_q.append(q)

    A = [q for q in per_q if q["kind"] == "answerable"]
    answered_A = [q for q in A if not q["tu_choi_nham"]]
    N = [q for q in per_q if q["kind"] == "none"]
    run_means = {m: [mean([r[i].get(m) for i, it in enumerate(answered) if it["kind"] == "answerable"]) for r in runs]
                 for m in ("chinh_xac", "day_du")}
    good = [q for q in answered_A if (q["chinh_xac"] or 0) >= 4 and (q["day_du"] or 0) >= 4]
    dist = {m: Counter(round(q[m]) for q in answered_A if q[m] is not None) for m in ("chinh_xac", "day_du")}
    by_topic = defaultdict(list)
    for q in A:
        by_topic[q["topic"]].append(q)

    summary = {
        "n": len(per_q), "n_answerable": len(A), "n_none": len(N), "n_false_refusal": len(A) - len(answered_A),
        "chinh_xac_mean": mean([q["chinh_xac"] for q in answered_A]),
        "day_du_mean_answered": mean([q["day_du"] for q in answered_A]),
        "day_du_mean_all": mean([q["day_du"] for q in A]),
        "run_sd": {m: sd(v) for m, v in run_means.items()},
        "rate_both_ge4": round(len(good) / max(len(answered_A), 1), 3),
        "none_correct": mean([q["xu_ly_dung"] for q in N]),
    }
    meta = {"date": time.strftime("%Y-%m-%d %H:%M"), "collection": args.collection, "embed_model": config.EMBED_MODEL,
            "answer": f"{args.answer_provider}:{args.answer_model}", "judge": f"{args.judge_provider}:{args.judge_model}",
            "runs": args.runs, "evidence": not args.no_evidence, "refs_reviewed": sum(q["reference_status"] == "reviewed" for q in A)}
    (RESULTS_DIR / f"answer_quality_{args.name}.json").write_text(
        json.dumps({"meta": meta, "summary": summary, "per_question": per_q}, ensure_ascii=False, indent=1), encoding="utf-8")

    none_txt = "-" if summary["none_correct"] is None else f"{summary['none_correct']:.1%}"
    md = [f"# Chất lượng câu trả lời, LLM chấm thang 1–5 ({meta['date']}) — {args.name}", "",
          f"- Trả lời: `{meta['answer']}` | giám khảo: `{meta['judge']}` x {args.runs} lần | embedding `{config.EMBED_MODEL}`"
          + (" | có kiểm tra bằng chứng" if meta["evidence"] else ""),
          f"- {len(per_q)} câu: {len(A)} có đáp án (đáp án chuẩn đã duyệt: {meta['refs_reviewed']}), {len(N)} ngoài kho", "",
          "| Chỉ số | Kết quả |", "|---|---|",
          f"| Độ chính xác trung bình (1–5), {len(answered_A)} câu có trả lời | {summary['chinh_xac_mean']} |",
          f"| Tính đầy đủ trung bình (1–5), {len(answered_A)} câu có trả lời | {summary['day_du_mean_answered']} |",
          f"| Tính đầy đủ trung bình, cả {len(A)} câu (từ chối nhầm = 1) | {summary['day_du_mean_all']} |",
          f"| Tỷ lệ câu đạt cả hai tiêu chí >= 4 | {summary['rate_both_ge4']:.1%} |",
          f"| Từ chối nhầm (câu có đáp án nhưng không có đoạn vượt ngưỡng) | {summary['n_false_refusal']}/{len(A)} |",
          f"| Câu ngoài kho được xử lý đúng | {none_txt} |",
          f"| Độ lệch chuẩn giữa các lần chấm (chính xác / đầy đủ) | {summary['run_sd']['chinh_xac']} / {summary['run_sd']['day_du']} |",
          "", "## Phân bố điểm", "", "| Điểm | Độ chính xác | Tính đầy đủ |", "|---|---|---|"]
    for s in range(5, 0, -1):
        md.append(f"| {s} | {dist['chinh_xac'].get(s, 0)} | {dist['day_du'].get(s, 0)} |")
    md += ["", "## Theo nhóm câu hỏi", "", "| Nhóm | n | Chính xác | Đầy đủ (cả từ chối nhầm) | Từ chối nhầm |", "|---|---|---|---|---|"]
    for t, qs in sorted(by_topic.items()):
        md.append(f"| {t} | {len(qs)} | {mean([q['chinh_xac'] for q in qs])} | {mean([q['day_du'] for q in qs])} | "
                  f"{sum(q['tu_choi_nham'] for q in qs)} |")
    low = [q for q in answered_A if (q["chinh_xac"] or 5) <= 2 or (q["day_du"] or 5) <= 2]
    if low:
        md += ["", f"## Câu điểm thấp (<= 2), {len(low)} câu", "", "| Câu hỏi | Chính xác | Đầy đủ | Lý do (lần chấm 1) |", "|---|---|---|---|"]
        for q in low:
            md.append(f"| {q['question']} | {q['chinh_xac']} | {q['day_du']} | {(q['ly_do'][0] or '').replace('|', '/')} |")
    text = "\n".join(md) + "\n"
    (RESULTS_DIR / f"answer_quality_{args.name}.md").write_text(text, encoding="utf-8")
    print("\n" + text + f"\nĐã lưu data/eval/results/answer_quality_{args.name}.md / .json")


if __name__ == "__main__":
    main()

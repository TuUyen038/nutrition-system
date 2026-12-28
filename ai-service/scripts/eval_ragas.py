"""Đánh giá RAG bằng Ragas: Faithfulness, Answer Relevancy, Context Precision, Context Recall.

Quy trình (mô phỏng bước trả lời có nguồn của chatbot, backend/services/chatTools.executor.js + grounding.service.js):
  1. Với mỗi câu hỏi: retriever.retrieve(top_k=5), chỉ giữ chunk `relevant` (giống _retrieveRag bên Node).
     Không có chunk nào -> không có ngữ cảnh: ghi nhận riêng, không chấm Ragas.
     Có --evidence: thêm mức "gần đủ" và bước dò lại câu "chưa đề cập" như backend/services/evidence.service.js.
  2. LLM (mặc định Ollama local) sinh câu trả lời với đúng GROUNDED_RULES + khối nguồn [S1]... như chatbot (bước chọn tool thì bỏ qua).
  3. Ragas chấm bằng một LLM giám khảo (mặc định Ollama local, KHÁC model soạn reference), embedding bge-m3 (cùng model của hệ thống) cho Answer Relevancy.
Câu trả lời được lưu cache để chạy lại phần chấm không phải sinh lại.

Cần (cài riêng, xem requirements-eval.txt):  pip install -r requirements-eval.txt
Cần Ollama đang chạy và đã `ollama pull` các model (xem --answer-model, --judge-model). Dùng Gemini thì thêm --provider gemini + GEMINI_API_KEY.  Bộ câu hỏi: tạo bằng scripts/draft_ragas_refs.py rồi rà `reference`.

Ví dụ:
    venv/bin/python scripts/eval_ragas.py --limit 5                      # chạy thử 5 câu
    venv/bin/python scripts/eval_ragas.py --name kb_v2 --runs 3          # chạy đủ, chấm 3 lần lấy trung bình/độ lệch
    venv/bin/python scripts/eval_ragas.py --collection nutrition_kb --name kb_old   # so với kho cũ
    venv/bin/python scripts/eval_ragas.py --evidence --name kb_v2_evidence   # có mức "gần đủ" + dò lại "chưa đề cập"
    venv/bin/python scripts/eval_ragas.py --reuse-answers --name kb_v2   # dùng lại câu trả lời đã sinh, chỉ chấm lại
"""
import argparse
import json
import os
import platform
import re
import statistics
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import config, embedding, grounding, retriever  # noqa: E402
import evidence  # noqa: E402
import llm_clients  # noqa: E402

RESULTS_DIR = config.EVAL_DIR / "results"
CITATION_RE = re.compile(r"\[\s*S\d+(?:\s*[,;]\s*S\d+)*\s*\]", re.I)

# Sao chép nguyên văn từ backend/services/grounding.service.js (GROUNDED_RULES): sửa bên Node thì sửa cả ở đây
GROUNDED_RULES = """
QUY TẮC TRẢ LỜI TỪ TÀI LIỆU (khi đã gọi rag_retrieve):
1. CHỈ dùng thông tin nằm trong các khối nguồn [S1], [S2]... do rag_retrieve trả về.
   KHÔNG dùng kiến thức riêng của bạn để bổ sung số liệu, khuyến nghị hay tên tổ chức.
2. Mỗi câu có con số, mức khuyến nghị hoặc khẳng định y khoa PHẢI kết thúc bằng mã nguồn, VD:
   "Người lớn nên vận động 150–300 phút mỗi tuần ở cường độ vừa [S1]."
   Dùng nhiều nguồn thì ghi [S1, S2]. Chỉ dùng mã nguồn có thật trong lượt này.
3. Chép đúng con số và đơn vị như trong nguồn. KHÔNG tự quy đổi (phút -> giờ, g -> kg),
   KHÔNG làm tròn, KHÔNG tự tính ra con số mới.
4. Nguồn chỉ trả lời được một phần -> trả lời phần có trong nguồn, rồi nói rõ:
   "Tài liệu hiện có chưa đề cập đến ...". Không đoán phần còn lại.
   Chỉ nêu phần USER ĐÃ HỎI mà nguồn thiếu. Nguồn đã trả lời đủ câu hỏi -> KHÔNG thêm câu này,
   KHÔNG nêu đối tượng/khía cạnh user không hỏi. Đối tượng của user nằm trong nhóm nguồn nêu
   (VD 10 tuổi thuộc nhóm 5-17 tuổi) thì coi là nguồn có đề cập.
   Nguồn có nói một phần về ý đó -> nêu phần có, KHÔNG viết là "chưa đề cập". Chỉ liệt kê một số ý trong
   nhiều ý của nguồn -> viết "Một số ... là", KHÔNG viết là tài liệu chưa đề cập ý khác.
5. Nguồn nói về đối tượng khác (trẻ em, người cao tuổi, phụ nữ mang thai...) thì phải nêu rõ đối tượng,
   không áp cho user khi không khớp. Các nguồn khác nhau nói khác nhau thì nêu cả hai.
6. Nguồn tiếng Anh: dịch sang tiếng Việt nhưng giữ nguyên số liệu.
7. KHÔNG chẩn đoán, KHÔNG kê thuốc/liều dùng. User có bệnh nền, đang mang thai, đau/chấn thương
   -> khuyên hỏi bác sĩ trước khi áp dụng.
8. KHÔNG tự viết danh sách nguồn ở cuối câu trả lời. Chỉ ghi mã [Sx] trong câu.
"""
SYSTEM = "Bạn là trợ lý dinh dưỡng và vận động NutriCare, trả lời bằng tiếng Việt, ngắn gọn.\n" + GROUNDED_RULES


def source_block(i, c):
    label = " — ".join(x for x in [c.get("title"), ", ".join(y for y in [c.get("org"), str(c.get("year") or "")] if y)] if x)
    sec = f"\nMục: {c['section']}" if c.get("section") else ""
    return f"[S{i}] {label}{sec}\n{c.get('text', '')}"


def load_questions(path, limit, topics):
    rows = [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]
    if topics:
        rows = [r for r in rows if r.get("topic") in topics]
    if limit:
        rows = rows[:limit]
    return rows


def generate_answers(rows, args):
    """Truy xuất + sinh câu trả lời. Trả danh sách dict, đã có `contexts` (list text chunk đưa cho Gemini)."""
    embedding.get_model()
    retriever.retrieve("warmup", top_k=1, collection=args.collection, rerank=False)
    if args.provider == "ollama":
        llm_clients.ollama_check([args.answer_model])

    def ask(prompt):
        return llm_clients.generate(args.provider, args.answer_model, prompt)

    out = []
    for i, r in enumerate(rows, 1):
        t0 = time.perf_counter()
        res = retriever.retrieve(r["question"], top_k=args.top_k, collection=args.collection,
                                 rerank=False, hybrid=args.hybrid)
        retrieve_ms = (time.perf_counter() - t0) * 1000
        chunks = [c for c in res["chunks"] if c.get("relevant") is not False]
        near_only = args.evidence and not chunks
        if near_only:
            chunks = evidence.select_near_chunks(ask, r["question"], [c for c in res["chunks"] if c.get("near")])
        item = {**r, "retrieve_ms": round(retrieve_ms, 1), "contexts": [c["text"] for c in chunks],
                "sources": [{"doc_id": c.get("doc_id"), "section": c.get("section")} for c in chunks]}
        if chunks:
            blocks = "\n\n".join(source_block(n, c) for n, c in enumerate(chunks, 1))
            prompt = (f"Câu hỏi của người dùng: {r['question']}\n\n"
                      f"Kết quả rag_retrieve: tìm thấy {len(chunks)} đoạn tài liệu đã kiểm duyệt "
                      f"(mã {', '.join(f'S{n}' for n in range(1, len(chunks) + 1))}). "
                      + (evidence.near_note(chunks) if near_only else "")
                      + "Chỉ trả lời bằng thông tin trong các đoạn dưới đây:\n\n" + blocks)
            answer = llm_clients.generate(args.provider, args.answer_model, prompt, SYSTEM)
            if args.evidence:
                item["near_only"] = near_only
                item["answer_before"] = answer
                src = [{"id": f"S{n}", **{k: c.get(k) for k in ("text", "title", "org", "year", "section", "lang")}}
                       for n, c in enumerate(chunks, 1)]
                answer, item["not_covered"] = evidence.fix_not_covered(
                    ask,
                    lambda p, a=answer: llm_clients.generate(
                        args.provider, args.answer_model, f"{prompt}\n\nCâu trả lời trước của bạn:\n{a}\n\n{p}", SYSTEM),
                    lambda text: grounding.verify(text, src, allowed_context=[r["question"]], semantic=False)["passed"],
                    r["question"], answer, [(s["id"], s["text"]) for s in src])
            item["answer_raw"] = answer
            item["answer"] = CITATION_RE.sub("", item["answer_raw"]).strip()
        else:
            item["answer_raw"] = item["answer"] = ""
        out.append(item)
        print(f"[{i}/{len(rows)}] {len(chunks)} chunk | {r['question']}", flush=True)
    return out


def build_ragas(args):
    """Khởi tạo giám khảo và embedding. Import trong hàm để --help chạy được khi chưa cài ragas."""
    from langchain_core.embeddings import Embeddings
    from ragas.embeddings import LangchainEmbeddingsWrapper
    from ragas.llms import LangchainLLMWrapper

    class BgeM3(Embeddings):
        def embed_documents(self, texts):
            return embedding.embed_passages(list(texts)).tolist()

        def embed_query(self, text):
            return embedding.embed_queries([text])[0].tolist()

    if args.provider == "ollama":
        from langchain_ollama import ChatOllama
        llm_clients.ollama_check([args.judge_model])
        chat = ChatOllama(model=args.judge_model, temperature=0.0, base_url=llm_clients.OLLAMA_URL,
                          num_ctx=llm_clients.NUM_CTX)
    else:
        from langchain_google_genai import ChatGoogleGenerativeAI
        chat = ChatGoogleGenerativeAI(model=args.judge_model, temperature=0.0, google_api_key=os.getenv("GEMINI_API_KEY"))
    llm = LangchainLLMWrapper(chat)
    return llm, LangchainEmbeddingsWrapper(BgeM3())


def score_once(items, llm, emb, workers):
    from ragas import EvaluationDataset, evaluate
    from ragas.metrics import Faithfulness, LLMContextPrecisionWithReference, LLMContextRecall, ResponseRelevancy
    from ragas.run_config import RunConfig

    ds = EvaluationDataset.from_list([
        {"user_input": it["question"], "response": it["answer"],
         "retrieved_contexts": it["contexts"], "reference": it["reference"]} for it in items])
    res = evaluate(
        ds, metrics=[Faithfulness(), ResponseRelevancy(), LLMContextPrecisionWithReference(), LLMContextRecall()],
        llm=llm, embeddings=emb, run_config=RunConfig(max_workers=workers, timeout=240),
        raise_exceptions=False, show_progress=True)
    df = res.to_pandas()
    cols = [c for c in df.columns if c not in {"user_input", "response", "retrieved_contexts", "reference"}
            and str(df[c].dtype) in ("float64", "float32", "int64")]
    return {c: [None if v != v else float(v) for v in df[c].tolist()] for c in cols}  # NaN -> None


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 4) if xs else None


def sd(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.pstdev(xs), 4) if len(xs) > 1 else 0.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", type=Path, default=config.EVAL_DIR / "ragas_qa.jsonl")
    ap.add_argument("--collection", default=config.CHROMA_COLLECTION)
    ap.add_argument("--name", default="ragas")
    ap.add_argument("--top-k", type=int, default=5)
    ap.add_argument("--hybrid", choices=["off", "unaccented", "always"], default=None)
    ap.add_argument("--provider", choices=["ollama", "gemini"], default="ollama")
    ap.add_argument("--answer-model", default="qwen2.5:7b-instruct", help="model sinh câu trả lời")
    ap.add_argument("--judge-model", default="llama3.1:8b",
                    help="model giám khảo của Ragas; nên KHÁC model soạn reference để bớt thiên lệch")
    ap.add_argument("--runs", type=int, default=1, help="số lần chấm lại (giám khảo LLM dao động)")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--topics", nargs="*", default=None)
    ap.add_argument("--evidence", action="store_true",
                    help='bật mức "gần đủ" và bước dò lại câu "chưa đề cập"')
    ap.add_argument("--reuse-answers", action="store_true", help="dùng lại câu trả lời đã sinh của lần chạy trước (cùng --name)")
    ap.add_argument("--only-reviewed", action="store_true", help="chỉ lấy câu có reference_status=reviewed")
    args = ap.parse_args()

    rows = load_questions(args.file, args.limit, args.topics)
    if args.only_reviewed:
        rows = [r for r in rows if r.get("reference_status") == "reviewed"]
    if not rows:
        sys.exit(f"Không có câu hỏi nào trong {args.file}")
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    cache = RESULTS_DIR / f"ragas_answers_{args.name}.jsonl"

    if args.reuse_answers and cache.exists():
        items = [json.loads(l) for l in cache.read_text(encoding="utf-8").splitlines() if l.strip()]
        print(f"Dùng lại {len(items)} câu trả lời từ {cache}")
    else:
        items = generate_answers(rows, args)
        cache.write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in items) + "\n", encoding="utf-8")

    scored = [it for it in items if it["contexts"] and it["answer"]]
    no_ctx = len(items) - len(scored)
    if args.evidence:
        near = sum(bool(it.get("near_only") and it["contexts"]) for it in items)
        fixed = Counter(it.get("not_covered") for it in items if it.get("not_covered"))
        print(f"\nMức gần đủ: thêm {near} câu trả lời được. Câu 'chưa đề cập': {dict(fixed) or 'không có'}")
    print(f"\nChấm Ragas: {len(scored)} câu có ngữ cảnh, {no_ctx} câu không có chunk nào vượt ngưỡng.")
    if not scored:
        sys.exit("Không có câu nào để chấm.")

    llm, emb = build_ragas(args)
    # Mỗi lần chấm được lưu ngay khi xong; chạy lại cùng --name sẽ bỏ qua các lần đã có (tắt giữa chừng không mất).
    runs = []
    for k in range(args.runs):
        ck = RESULTS_DIR / f"ragas_run_{args.name}_{k + 1}.json"
        if ck.exists():
            prev = json.loads(ck.read_text(encoding="utf-8"))
            if prev.get("n") == len(scored) and prev.get("judge") == args.judge_model:
                print(f"\n=== Lần chấm {k + 1}/{args.runs}: dùng lại kết quả đã lưu ({ck.name}) ===", flush=True)
                runs.append(prev["scores"])
                continue
        print(f"\n=== Lần chấm {k + 1}/{args.runs} ===", flush=True)
        sc = score_once(scored, llm, emb, args.workers)
        ck.write_text(json.dumps({"n": len(scored), "judge": args.judge_model, "scores": sc}, ensure_ascii=False), encoding="utf-8")
        runs.append(sc)
    metrics = sorted(runs[0].keys())

    # trung bình theo từng câu qua các lần chấm, rồi gộp theo nhóm
    per_q = []
    for i, it in enumerate(scored):
        per_q.append({"question": it["question"], "topic": it.get("topic"), "style": it.get("style"),
                      **{m: mean([r[m][i] for r in runs]) for m in metrics}})
    summary = {m: {"mean": mean([q[m] for q in per_q]),
                   "run_means": [mean(r[m]) for r in runs], "run_sd": sd([mean(r[m]) for r in runs]),
                   "n_scored": sum(q[m] is not None for q in per_q)} for m in metrics}
    by_topic = defaultdict(list)
    for q in per_q:
        by_topic[q["topic"]].append(q)
    topic_tbl = {t: {"n": len(qs), **{m: mean([q[m] for q in qs]) for m in metrics}} for t, qs in sorted(by_topic.items())}

    meta = {"date": time.strftime("%Y-%m-%d %H:%M"), "collection": args.collection, "embed_model": config.EMBED_MODEL,
            "provider": args.provider, "answer_model": args.answer_model, "judge_model": args.judge_model, "runs": args.runs,
            "top_k": args.top_k, "hybrid": args.hybrid or config.HYBRID_MODE, "n_questions": len(items),
            "n_scored": len(scored), "n_no_context": no_ctx, "evidence": args.evidence, "platform": platform.platform(),
            "retrieve_ms_mean": mean([it["retrieve_ms"] for it in items]),
            "questions_file": str(args.file)}
    (RESULTS_DIR / f"ragas_{args.name}.json").write_text(
        json.dumps({"meta": meta, "summary": summary, "by_topic": topic_tbl, "per_question": per_q},
                   ensure_ascii=False, indent=2), encoding="utf-8")

    md = [f"# Ragas ({meta['date']}) — {args.name}", "",
          f"- Collection `{args.collection}` | embedding `{config.EMBED_MODEL}` | hybrid `{meta['hybrid']}` | top_k {args.top_k}"
          + (" | mức gần đủ + dò lại 'chưa đề cập'" if args.evidence else ""),
          f"- Sinh câu trả lời: `{args.answer_model}` | giám khảo: `{args.judge_model}` | số lần chấm: {args.runs}",
          f"- {len(items)} câu hỏi: {len(scored)} được chấm, {no_ctx} câu không có chunk vượt ngưỡng (không chấm)", "",
          "| Chỉ số | Trung bình | Độ lệch giữa các lần chấm | Số câu có điểm |", "|---|---|---|---|"]
    for m in metrics:
        s = summary[m]
        md.append(f"| {m} | {s['mean']} | {s['run_sd']} | {s['n_scored']} |")
    md += ["", "## Theo nhóm câu hỏi", "", "| Nhóm | n | " + " | ".join(metrics) + " |",
           "|---|---|" + "---|" * len(metrics)]
    for t, v in topic_tbl.items():
        md.append(f"| {t} | {v['n']} | " + " | ".join(str(v[m]) for m in metrics) + " |")
    (RESULTS_DIR / f"ragas_{args.name}.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n" + "\n".join(md))
    print(f"\nĐã lưu {RESULTS_DIR / f'ragas_{args.name}.json'} và .md")


if __name__ == "__main__":
    main()

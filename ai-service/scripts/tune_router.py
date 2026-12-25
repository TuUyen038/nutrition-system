"""So sánh các cấu hình Intent Router và chọn cấu hình tốt nhất: chọn trên DEV, báo cáo trên TEST.

  A. Hiện trạng cũ: kNN câu mẫu + luật "ambiguous" sớm + luật "cách nấu -> knowledge"
  B. A, bỏ luật "ambiguous" sớm
  C. B, bỏ luật "cách nấu -> knowledge"
  D. C, grid search ROUTER_MARGIN / ROUTER_KEYWORD_BOOST / ROUTER_OOS_MARGIN
  E. Logistic regression trên embedding + cờ từ khóa, huấn luyện từ câu mẫu, grid search C / RULE_WEIGHT / MIN_PROB
  F. E, huấn luyện thêm bằng các câu đã duyệt nhãn (data/intents/labeled_questions.jsonl). Vì các câu này chính là DEV,
     điểm DEV của F lấy từ kiểm tra chéo 5 phần: mỗi câu được đoán bởi mô hình không học câu đó.

DEV = router_test.jsonl + _v2 + _v3 (đã dùng để phân tích lỗi). TEST = router_test_v4.jsonl: chưa ai dùng để chỉnh router.
Chưa có file TEST thì script chỉ in kết quả DEV (không dùng làm số báo cáo).
Các lần đo trước: results/router_ablation.md, router_ablation_v2.md, router_final.md (TEST = v3, trước khi có F).

Không dùng TEST để chọn tham số. TEST không được trùng câu nào trong dữ liệu huấn luyện (script tự kiểm tra).
Mỗi câu chỉ được embed một lần nên cả script chạy trong vài phút.

Ví dụ:
    venv/bin/python scripts/tune_router.py
    venv/bin/python scripts/tune_router.py --test data/eval/router_test_v4.jsonl --name router_final_v2
Kết quả: data/eval/results/router_ablation_v3.{md,json}, kèm danh sách câu đoán sai
"""
import argparse
import itertools
import json
import math
import sys
import time
import zlib
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config  # noqa: E402
from app.embedding import embed_queries  # noqa: E402
from app.intent_router import IntentRouter, normalize_text, strip_accents, top_of  # noqa: E402

RESULTS_DIR = config.EVAL_DIR / "results"
RAG = {"knowledge", "mixed"}
KNN_GRID = {
    "ROUTER_MARGIN": [0.0, 0.005, 0.01, 0.015, 0.02, 0.03],
    "ROUTER_KEYWORD_BOOST": [0.0, 0.03, 0.05, 0.08, 0.1],
    "ROUTER_OOS_MARGIN": [0.0, 0.005, 0.01, 0.02],
}
LR_FIT_GRID = {"ROUTER_LR_C": [3.0, 10.0, 30.0], "ROUTER_LR_RULE_WEIGHT": [0.3, 0.6]}
CV_FOLDS = 5
NEAR_DUPLICATE = 0.8  # độ giống chuỗi (đã bỏ dấu) từ mức này thì coi là câu gần trùng dữ liệu học
LR_MIN_PROB = [0.0, 0.3, 0.35, 0.4, 0.45, 0.5, 0.6]


def load(path):
    return [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]


def is_unaccented(text):
    return strip_accents(text) == text.lower()


class CachedRouter(IntentRouter):
    """Router dùng lại embedding đã tính, để thử nhiều cấu hình mà không phải embed lại."""

    def prepare(self, texts):
        texts = list(dict.fromkeys(normalize_text(t) for t in texts))
        self.cache = dict(zip(texts, embed_queries(texts)))
        self.sims = {t: super(CachedRouter, self)._leaf_scores(t) for t in texts}

    def _embed(self, text):
        return self.cache[normalize_text(text)]

    def _leaf_scores(self, text):
        return dict(self.sims[normalize_text(text)])


def settings(**kw):
    for k, v in kw.items():
        if not hasattr(config, k):
            raise KeyError(k)
        setattr(config, k, v)


def not_near_duplicate(rows, train_texts):
    """Bỏ các câu gần giống câu đã học, để kiểm tra điểm TEST có bị đẩy lên nhờ trùng lặp không."""
    train = {strip_accents(t).strip(" ?!.") for t in train_texts}
    return [r for r in rows if all(SequenceMatcher(None, strip_accents(r["text"]).strip(" ?!."), t).ratio() < NEAR_DUPLICATE
                                   for t in train)]


def predict(router, rows):
    return [router.classify(r["text"]) for r in rows]


def behavior(label):
    return "rag" if label in RAG else label


def metrics(rows, preds):
    gold = [top_of(r["label"]) for r in rows]
    pred = [p["intent"] for p in preds]
    n = len(rows)
    ok = [g == p for g, p in zip(gold, pred)]
    f1s = []
    for lab in sorted(set(gold)):
        tp = sum(g == p == lab for g, p in zip(gold, pred))
        f1s.append(2 * tp / ((gold.count(lab) + pred.count(lab)) or 1))
    una = [o for r, o in zip(rows, ok) if is_unaccented(r["text"])]
    acc = sum(ok) / n
    z = 1.96  # khoảng tin cậy Wilson 95%
    mid, half = (acc + z * z / (2 * n)) / (1 + z * z / n), z * math.sqrt(acc * (1 - acc) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return {
        "n": n, "accuracy": acc, "ci95": [mid - half, mid + half], "macro_f1": sum(f1s) / len(f1s),
        "behavior_accuracy": sum(behavior(g) == behavior(p) for g, p in zip(gold, pred)) / n,
        "unaccented_n": len(una), "unaccented_accuracy": sum(una) / len(una) if una else None,
        "confusion": {f"{g} -> {p}": c for (g, p), c in Counter(zip(gold, pred)).most_common() if g != p},
        "recall": {lab: sum(g == p == lab for g, p in zip(gold, pred)) / gold.count(lab) for lab in sorted(set(gold))},
    }


def grid(spec):
    for values in itertools.product(*spec.values()):
        yield dict(zip(spec, values))


def score(m):
    return round(m["accuracy"], 6), round(m["macro_f1"], 6)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dev", type=Path, nargs="+",
                    default=[config.EVAL_DIR / "router_test.jsonl", config.EVAL_DIR / "router_test_v2.jsonl",
                             config.EVAL_DIR / "router_test_v3.jsonl"])
    ap.add_argument("--test", type=Path, default=config.EVAL_DIR / "router_test_v4.jsonl")
    ap.add_argument("--name", default="router_ablation_v3")
    args = ap.parse_args()

    dev = [r for p in args.dev for r in load(p)]
    test = load(args.test) if args.test.exists() else []
    overlap = {r["text"] for r in dev} & {r["text"] for r in test}
    learned = {r["text"].strip().lower() for r in load(config.LABELED_QUESTIONS_FILE)} if config.LABELED_QUESTIONS_FILE.exists() else set()
    overlap |= {r["text"] for r in test if r["text"].strip().lower() in learned}
    if overlap:
        sys.exit(f"TEST trùng câu đã dùng để huấn luyện/chỉnh: {sorted(overlap)[:5]}")
    print(f"DEV {len(dev)} câu, TEST {len(test)} câu. Đang tải model và embed...", flush=True)

    settings(ROUTER_CLASSIFIER="knn")
    router = CachedRouter()
    # Bản bỏ hết dấu của cùng bộ câu hỏi: đo riêng ảnh hưởng của việc gõ không dấu
    stripped = [dict(r, text=strip_accents(r["text"])) for r in (test or dev)]
    router.prepare(list(dict.fromkeys(r["text"] for r in dev + test + stripped)))
    train = {t.strip().lower() for texts in [*router.leaves.values(), router.ambiguous_texts] for t in texts}
    dup = [r["text"] for r in dev + test if r["text"].strip().lower() in train]
    if dup:
        print(f"CẢNH BÁO: {len(dup)} câu đánh giá trùng câu mẫu: {dup[:5]}")

    # Tham số kNN gốc, cố định để A/B/C không phụ thuộc .env đang dùng
    base = dict(ROUTER_MARGIN=0.015, ROUTER_KEYWORD_BOOST=0.05, ROUTER_OOS_MARGIN=0.005)
    out = []

    def record(name, params, dev_metrics=None):
        d = dev_metrics or metrics(dev, predict(router, dev))
        t = metrics(test, predict(router, test)) if test else None
        out.append({"name": name, "params": params, "dev": d, "test": t,
                    "stripped_accuracy": None if dev_metrics and not test
                    else metrics(stripped, predict(router, stripped))["accuracy"]})
        print(f"{name:<52} dev {d['accuracy']:.3f} | test {t['accuracy'] if t else float('nan'):.3f}", flush=True)

    for name, early, recipe in (("A. Cũ (kNN + 2 luật)", True, True), ("B. A, bỏ luật ambiguous sớm", False, True),
                                ("C. B, bỏ luật cách nấu -> knowledge", False, False)):
        params = dict(base, ROUTER_CLASSIFIER="knn", ROUTER_EARLY_AMBIGUOUS=early, ROUTER_RECIPE_AS_KNOWLEDGE=recipe)
        settings(**params)
        record(name, params)

    fixed = dict(ROUTER_EARLY_AMBIGUOUS=False, ROUTER_RECIPE_AS_KNOWLEDGE=False)
    best = None
    for g in grid(KNN_GRID):
        settings(**g)
        s = score(metrics(dev, predict(router, dev)))
        if best is None or s > best[0]:
            best = (s, g)
    params = dict(best[1], ROUTER_CLASSIFIER="knn", **fixed)
    settings(**params)
    record("D. C + grid search kNN", params)

    best = None
    for g in grid(LR_FIT_GRID):
        router.fit_lr(c=g["ROUTER_LR_C"], rule_weight=g["ROUTER_LR_RULE_WEIGHT"], use_labeled=False)
        for mp in LR_MIN_PROB:
            settings(ROUTER_LR_MIN_PROB=mp)
            s = score(metrics(dev, predict(router, dev)))
            if best is None or s > best[0]:
                best = (s, dict(g, ROUTER_LR_MIN_PROB=mp))
    params = dict(best[1], ROUTER_CLASSIFIER="lr", ROUTER_LR_USE_LABELED=False, **fixed)
    settings(**params)
    router.fit_lr()
    record("E. Logistic regression, chỉ câu mẫu", params)

    # F: chọn tham số bằng kiểm tra chéo trên DEV, rồi huấn luyện lại trên toàn bộ để đo TEST
    order = sorted(range(len(dev)), key=lambda i: zlib.crc32(dev[i]["text"].encode("utf-8")))
    folds = [order[k::CV_FOLDS] for k in range(CV_FOLDS)]
    best = None
    for g in grid(LR_FIT_GRID):
        preds = {mp: [None] * len(dev) for mp in LR_MIN_PROB}
        for fold in folds:
            router.fit_lr(c=g["ROUTER_LR_C"], rule_weight=g["ROUTER_LR_RULE_WEIGHT"], use_labeled=True,
                          exclude={dev[i]["text"] for i in fold})
            for mp in LR_MIN_PROB:
                settings(ROUTER_LR_MIN_PROB=mp)
                for i in fold:
                    preds[mp][i] = router.classify(dev[i]["text"])
        for mp, p in preds.items():
            m = metrics(dev, p)
            if best is None or score(m) > best[0]:
                best = (score(m), dict(g, ROUTER_LR_MIN_PROB=mp), m, p)
        print(f"  F {g}: xong", flush=True)
    params = dict(best[1], ROUTER_CLASSIFIER="lr", ROUTER_LR_USE_LABELED=True, **fixed)
    dev_cv = best[3]
    settings(**params)
    router.fit_lr()
    record("F. E + câu đã duyệt nhãn (DEV: kiểm tra chéo)", params, best[2])

    chosen = max(out, key=lambda r: score(r["dev"]))
    print(f"\nChọn theo DEV: {chosen['name']}")
    settings(**chosen["params"])
    router.lr = None
    if chosen["params"]["ROUTER_CLASSIFIER"] == "lr":
        router.fit_lr()

    part, rows = ("test", test) if test else ("dev", dev)
    label = part.upper()
    use_cv = not test and chosen["params"].get("ROUTER_LR_USE_LABELED")
    wrong = [(r, p) for r, p in zip(rows, dev_cv if use_cv else predict(router, rows)) if top_of(r["label"]) != p["intent"]]
    chosen["errors"] = [{"text": r["text"], "label": r["label"], "pred": p["intent"], "scores": p["scores"]} for r, p in wrong]

    fresh_note = []
    if test:
        fresh = not_near_duplicate(test, [*train, *(r["text"] for r in dev)])
        m = metrics(fresh, predict(router, fresh))
        fresh_note = [f"Bỏ {len(test) - len(fresh)} câu gần giống dữ liệu học: accuracy {m['accuracy']:.3f} trên {len(fresh)} câu "
                      f"(KTC 95% {m['ci95'][0]:.3f}–{m['ci95'][1]:.3f}).", ""]

    draft = sum(r.get("label_status") in ("draft", "check") for r in rows)
    env = [f"{k}={int(v) if isinstance(v, bool) else v}" for k, v in chosen["params"].items()]
    pct = lambda v: "-" if v is None else f"{v:.3f}"  # noqa: E731
    md = [f"# So sánh cấu hình Intent Router ({time.strftime('%Y-%m-%d %H:%M')})", "",
          f"- Embedding `{config.EMBED_MODEL}` | DEV {len(dev)} câu | TEST {len(test)} câu | "
          f"{sum(map(len, router.leaves.values())) + len(json.loads(config.INTENTS_FILE.read_text(encoding='utf-8')).get('ambiguous', []))} câu mẫu",
          "- Tham số chỉ chọn trên DEV. Theo hành vi = gộp knowledge và mixed.",
          *([] if test else ["- **Chưa có TEST:** các số dưới đây đo trên DEV, không dùng để báo cáo."]),
          *([f"- **Chưa chính thức:** {draft} câu {label} có nhãn chưa được người duyệt."] if draft else []), "",
          f"| Cấu hình |{' DEV acc |' if test else ''} {label} acc | KTC 95% | macro-F1 | Theo hành vi | Câu gõ không dấu ({out[0][part]['unaccented_n']}) | Bỏ dấu cả bộ |",
          "|---" * (8 if test else 7) + "|"]
    for r in out:
        t = r[part]
        md.append(f"| {r['name']} |{' ' + pct(r['dev']['accuracy']) + ' |' if test else ''} {pct(t['accuracy'])} | {pct(t['ci95'][0])}–{pct(t['ci95'][1])} "
                  f"| {pct(t['macro_f1'])} | {pct(t['behavior_accuracy'])} | {pct(t['unaccented_accuracy'])} | {pct(r['stripped_accuracy'])} |")
    md += ["", f"## Cấu hình chọn theo DEV: {chosen['name']}", "", "Chép vào `.env`:", "```", *env, "```", "",
           f"Recall từng nhóm trên {label}: " + ", ".join(f"{k} {v:.2f}" for k, v in chosen[part]["recall"].items()), "",
           *fresh_note,
           f"## Câu đoán sai trên {label} ({len(wrong)})", "", "| Câu hỏi | Đúng | Đoán |", "|---|---|---|",
           *[f"| {r['text']} | {r['label']} | {p['intent']} |" for r, p in wrong]]
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    (RESULTS_DIR / f"{args.name}.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    (RESULTS_DIR / f"{args.name}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\n" + "\n".join(md))


if __name__ == "__main__":
    main()

"""Chấm tay 30–50 câu theo thang 1–5 (Độ chính xác, Tính đầy đủ) và so độ khớp với LLM chấm.

Bước 1 — tạo phiếu chấm (sau khi đã chạy eval_answer_quality.py để có câu trả lời):
    venv/bin/python scripts/manual_grading.py make --name aq_v1 --n 40 --graders uyen vy
  -> data/eval/cham_tay_1_5_uyen.csv, data/eval/cham_tay_1_5_vy.csv (cùng câu, cùng thứ tự, KHÔNG có điểm của LLM).
     Câu được chọn ngẫu nhiên có phân tầng theo nhóm nguồn (who, hhs, acsm, ods, qa...) và giữ tỷ lệ câu không dấu,
     chỉ lấy câu chatbot có trả lời (câu từ chối nhầm không có gì để chấm).
     Mỗi người chấm ĐỘC LẬP theo data/eval/huong_dan_cham_1_5.md, điền cột chinh_xac, day_du (1-5) và ghi_chu.

Bước 2 — tính độ khớp:
    venv/bin/python scripts/manual_grading.py compare --name aq_v1 --graders uyen vy
  -> data/eval/results/cham_tay_1_5_<name>.md: điểm trung bình của từng người và LLM, tỷ lệ khớp tuyệt đối, khớp lệch <= 1,
     Cohen's kappa có trọng số bậc hai và Spearman giữa hai người, giữa trung bình hai người và LLM.
"""
import argparse
import csv
import json
import random
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config  # noqa: E402

RESULTS_DIR = config.EVAL_DIR / "results"
FIELDS = ["stt", "nhom", "cau_hoi", "dap_an_chuan", "cau_tra_loi", "doan_tai_lieu", "chinh_xac", "day_du", "ghi_chu"]
CRITERIA = (("chinh_xac", "Độ chính xác"), ("day_du", "Tính đầy đủ"))


def sheet_path(grader):
    return config.EVAL_DIR / f"cham_tay_1_5_{grader}.csv"


def make(args):
    cache = RESULTS_DIR / f"answer_quality_answers_{args.name}.jsonl"
    if not cache.exists():
        sys.exit(f"Chưa có {cache}. Chạy eval_answer_quality.py --name {args.name} trước.")
    items = [json.loads(l) for l in cache.read_text(encoding="utf-8").splitlines() if l.strip()]
    pool = [it for it in items if it.get("kind") == "answerable" and it.get("answer")]
    groups = defaultdict(list)
    for it in pool:
        groups[it.get("topic") or "?"].append(it)
    rng = random.Random(args.seed)
    n = min(args.n, len(pool))
    # phân bổ theo tỷ lệ, mỗi nhóm ít nhất 1 câu
    quota = {g: max(1, round(n * len(v) / len(pool))) for g, v in groups.items()}
    while sum(quota.values()) > n:
        g = max(quota, key=lambda k: quota[k])
        quota[g] -= 1
    while sum(quota.values()) < n:
        g = max(groups, key=lambda k: len(groups[k]) - quota[k])
        quota[g] += 1
    chosen = []
    for g, v in sorted(groups.items()):
        chosen += rng.sample(v, min(quota[g], len(v)))
    rng.shuffle(chosen)
    for grader in args.graders:
        p = sheet_path(grader)
        if p.exists() and not args.force:
            sys.exit(f"{p} đã có (có thể đã chấm dở). Thêm --force nếu muốn tạo lại.")
        with p.open("w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, fieldnames=FIELDS)
            w.writeheader()
            for i, it in enumerate(chosen, 1):
                ctx = "\n---\n".join(t[:800] for t in (it.get("contexts") or []))
                w.writerow({"stt": i, "nhom": it.get("topic"), "cau_hoi": it["question"],
                            "dap_an_chuan": it.get("reference") or "", "cau_tra_loi": it.get("answer_raw", ""),
                            "doan_tai_lieu": ctx, "chinh_xac": "", "day_du": "", "ghi_chu": ""})
        print(f"Đã tạo {p} ({len(chosen)} câu)")
    print("Phân bổ theo nhóm: " + ", ".join(f"{g} {quota[g]}" for g in sorted(quota)))


def read_sheet(grader):
    p = sheet_path(grader)
    if not p.exists():
        sys.exit(f"Không thấy {p}")
    out = {}
    with p.open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            row = {}
            for k, _ in CRITERIA:
                v = (r.get(k) or "").strip().replace(",", ".")
                row[k] = float(v) if v else None
            out[r["cau_hoi"]] = row
    return out


def qwk(a, b, lo=1, hi=5):
    """Cohen's kappa có trọng số bậc hai (thang thứ bậc 1-5). Điểm lẻ (.5) được làm tròn."""
    a = [int(round(x)) for x in a]
    b = [int(round(x)) for x in b]
    k = hi - lo + 1
    O = np.zeros((k, k))
    for x, y in zip(a, b):
        O[x - lo, y - lo] += 1
    W = np.array([[(i - j) ** 2 / (k - 1) ** 2 for j in range(k)] for i in range(k)])
    E = np.outer(O.sum(1), O.sum(0)) / max(O.sum(), 1)
    den = (W * E).sum()
    return round(1 - (W * O).sum() / den, 3) if den else None


def spearman(a, b):
    # xếp hạng trung bình cho giá trị bằng nhau
    def avg_rank(x):
        x = np.asarray(x, dtype=float)
        order = np.argsort(x, kind="stable")
        ranks = np.empty(len(x))
        i = 0
        while i < len(x):
            j = i
            while j + 1 < len(x) and x[order[j + 1]] == x[order[i]]:
                j += 1
            ranks[order[i:j + 1]] = (i + j) / 2
            i = j + 1
        return ranks
    ra, rb = avg_rank(a), avg_rank(b)
    if ra.std() == 0 or rb.std() == 0:
        return None
    return round(float(np.corrcoef(ra, rb)[0, 1]), 3)


def agree(a, b):
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    return {"n": len(a), "mean_a": round(float(a.mean()), 3), "mean_b": round(float(b.mean()), 3),
            "exact": round(float((np.round(a) == np.round(b)).mean()), 3),
            "within1": round(float((np.abs(a - b) <= 1).mean()), 3),
            "mae": round(float(np.abs(a - b).mean()), 3), "qwk": qwk(a, b), "spearman": spearman(a, b)}


def compare(args):
    res = RESULTS_DIR / f"answer_quality_{args.name}.json"
    if not res.exists():
        sys.exit(f"Chưa có {res}")
    llm = {q["question"]: q for q in json.loads(res.read_text(encoding="utf-8"))["per_question"]}
    sheets = {g: read_sheet(g) for g in args.graders}
    questions = list(next(iter(sheets.values())).keys())
    md = [f"# Chấm tay thang 1–5 so với LLM — {args.name}", "",
          f"- Người chấm: {', '.join(args.graders)} | {len(questions)} câu | giám khảo LLM: điểm trung bình các lần chấm trong "
          f"answer_quality_{args.name}.json", ""]
    out = {}
    for key, label in CRITERIA:
        md += [f"## {label}", "", "| Cặp so sánh | n | TB bên 1 | TB bên 2 | Khớp tuyệt đối | Lệch <= 1 | MAE | Kappa (QWK) | Spearman |",
               "|---|---|---|---|---|---|---|---|---|"]
        rows = []
        valid = [q for q in questions if all(sheets[g][q][key] is not None for g in args.graders) and llm.get(q, {}).get(key) is not None]
        if len(args.graders) >= 2:
            g1, g2 = args.graders[:2]
            rows.append((f"{g1} vs {g2}", agree([sheets[g1][q][key] for q in valid], [sheets[g2][q][key] for q in valid])))
        human = [float(np.mean([sheets[g][q][key] for g in args.graders])) for q in valid]
        rows.append(("Trung bình người chấm vs LLM", agree(human, [llm[q][key] for q in valid])))
        for g in args.graders:
            rows.append((f"{g} vs LLM", agree([sheets[g][q][key] for q in valid], [llm[q][key] for q in valid])))
        for name, s in rows:
            md.append(f"| {name} | {s['n']} | {s['mean_a']} | {s['mean_b']} | {s['exact']:.0%} | {s['within1']:.0%} | {s['mae']} | {s['qwk']} | {s['spearman']} |")
        md.append("")
        out[key] = dict(rows)
    md += ["Cách đọc: Kappa có trọng số bậc hai > 0,6 là khớp tốt, 0,4–0,6 là khớp vừa. "
           "Hai người chấm khớp nhau là điều kiện để tin điểm chấm tay; người và LLM khớp thì có thể dùng LLM chấm cho cả 138 câu."]
    text = "\n".join(md) + "\n"
    (RESULTS_DIR / f"cham_tay_1_5_{args.name}.md").write_text(text, encoding="utf-8")
    (RESULTS_DIR / f"cham_tay_1_5_{args.name}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(text)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("make")
    m.add_argument("--name", required=True)
    m.add_argument("--n", type=int, default=40)
    m.add_argument("--seed", type=int, default=2026)
    m.add_argument("--graders", nargs="+", default=["nguoi1", "nguoi2"])
    m.add_argument("--force", action="store_true")
    c = sub.add_parser("compare")
    c.add_argument("--name", required=True)
    c.add_argument("--graders", nargs="+", default=["nguoi1", "nguoi2"])
    args = ap.parse_args()
    make(args) if args.cmd == "make" else compare(args)


if __name__ == "__main__":
    main()

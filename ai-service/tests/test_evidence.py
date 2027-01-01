"""Unit test cho scripts/evidence.py (bản Python của backend/services/evidence.service.js).

    venv/bin/python -m unittest tests.test_evidence -v
"""
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import evidence  # noqa: E402

VOLUME = "Muscle hypertrophy was enhanced by higher volumes (≥10 sets/wk) and eccentric overload."
QUESTION = "Tập bao nhiêu set mỗi tuần?"
WRONG = "Nên tập 2-3 set mỗi bài [S1]. Tài liệu hiện có chưa đề cập đến số set mỗi tuần."


def reply(value):
    return lambda prompt: json.dumps(value, ensure_ascii=False)


def fix(verdict, rewritten="", ok=True, text=WRONG):
    return evidence.fix_not_covered(reply({"ket_qua": [verdict]}), lambda p: rewritten, lambda t: ok,
                                    QUESTION, text, [("S1", VOLUME)])


class TestEvidence(unittest.TestCase):
    def test_near_chunk_needs_a_real_quote(self):
        chunks = [{"text": VOLUME}]

        def run(quote, answers):
            def ask(prompt):
                second = "y_chinh_cau_hoi" in prompt
                return json.dumps({"ket_qua": [{"cau": 1, "tra_loi": answers}]} if second else {"doan": [{"id": "D1", "trich": quote}]})
            return evidence.select_near_chunks(ask, QUESTION, chunks)

        self.assertEqual(len(run(VOLUME, True)), 1)
        self.assertEqual(run(VOLUME, False), [])  # câu có thật nhưng không trả lời câu hỏi
        self.assertEqual(run("At least 20 sets per week", True), [])
        self.assertEqual(evidence.select_near_chunks(lambda p: "không phải JSON", QUESTION, chunks), [])

    def test_wrong_claim_is_rewritten(self):
        new = "Tập từ 10 set mỗi tuần giúp tăng cơ tốt hơn [S1]."
        self.assertEqual(fix({"cau": 1, "loai": "co", "nguon": "S1", "trich": VOLUME}, new), (new, "rewritten"))

    def test_failed_rewrite_falls_back_to_removing(self):
        text, action = fix({"cau": 1, "loai": "co", "nguon": "S1", "trich": VOLUME}, "Tập 99 set [S1].", ok=False)
        self.assertEqual((text, action), ("Nên tập 2-3 set mỗi bài [S1].", "removed"))

    def test_true_gap_or_fake_quote_is_kept(self):
        self.assertEqual(fix({"cau": 1, "loai": "khong_co"}), (WRONG, "kept"))
        self.assertEqual(fix({"cau": 1, "loai": "co", "nguon": "S1", "trich": "At least 20 sets per week"}), (WRONG, "kept"))

    def test_prompts_match_node(self):
        """Mỗi dòng hướng dẫn trong prompt Python phải có trong file Node (hai bên không bị lệch nhau)."""
        node_file = ROOT.parent / "backend" / "services" / "evidence.service.js"
        if not node_file.exists():
            self.skipTest("không có backend/")
        node = re.sub(r'\\n|["\'+\s]', "", node_file.read_text(encoding="utf-8"))
        review = {"wrong": [], "unasked": [], "evidence": []}
        prompts = [evidence.near_prompt("", []), evidence.quote_check_prompt("", []), evidence.not_covered_prompt("", [], []), evidence.rewrite_prompt(review)]
        for line in "\n".join(prompts).splitlines():
            key = re.sub(r'["\'+\s]', "", line)
            if len(key) > 20:
                self.assertIn(key, node)


if __name__ == "__main__":
    unittest.main()

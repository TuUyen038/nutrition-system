"""Kiểm tra luật router, không cần tải model: thay embed_queries bằng vector n-gram ký tự đơn giản."""
import sys
import unittest
import zlib
from pathlib import Path
from unittest import mock

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config, intent_router  # noqa: E402


def fake_embed(texts, batch_size=32):
    out = np.zeros((len(texts), 256))
    for i, t in enumerate(texts):
        t = f"  {t.lower()}  "
        for j in range(len(t) - 2):
            out[i, zlib.crc32(t[j:j + 3].encode()) % 256] += 1
    return out / np.linalg.norm(out, axis=1, keepdims=True)


class RouterTest(unittest.TestCase):
    def setUp(self):
        for p in (mock.patch.object(intent_router, "embed_queries", fake_embed),
                  mock.patch.multiple(config, ROUTER_CLASSIFIER="knn", ROUTER_EARLY_AMBIGUOUS=False,
                                      ROUTER_RECIPE_AS_KNOWLEDGE=False, ROUTER_MARGIN=0.0)):
            p.start()
            self.addCleanup(p.stop)

    def test_early_ambiguous_only_when_enabled(self):
        router, text = intent_router.IntentRouter(), "Tập kháng lực khác gì tập aerobic?"
        self.assertNotEqual(router.classify(text)["intent"], "ambiguous")
        with mock.patch.object(config, "ROUTER_EARLY_AMBIGUOUS", True):
            self.assertEqual(router.classify(text)["intent"], "ambiguous")

    def test_recipe_question_is_not_forced_to_knowledge(self):
        router, text = intent_router.IntentRouter(), "Tìm công thức nấu canh chua cá"
        self.assertEqual(router.classify(text)["intent"], "personal")
        with mock.patch.object(config, "ROUTER_RECIPE_AS_KNOWLEDGE", True):
            self.assertEqual(router.classify(text)["intent"], "knowledge")

    def test_logistic_regression(self):
        with mock.patch.object(config, "ROUTER_CLASSIFIER", "lr"):
            router = intent_router.IntentRouter()
        res = router.classify("Lịch tập tuần này của tôi")
        self.assertEqual((res["intent"], res["sub_intent"], res["method"]), ("personal", "workout", "lr"))
        self.assertAlmostEqual(sum(res["scores"].values()), 1.0, places=2)
        with mock.patch.object(config, "ROUTER_LR_MIN_PROB", 1.1):
            self.assertEqual(router.classify("Lịch tập tuần này của tôi")["intent"], "ambiguous")

    def test_ambiguous_examples_used_only_by_lr(self):
        self.assertNotIn("ambiguous", intent_router.IntentRouter().matrix)
        with mock.patch.object(config, "ROUTER_CLASSIFIER", "lr"):
            router = intent_router.IntentRouter()
        self.assertIn("ambiguous", router.lr.classes_)
        self.assertEqual(router.classify("Bạn tư vấn cho mình nhé")["intent"], "ambiguous")

    def test_normalize_text(self):
        n = intent_router.normalize_text
        self.assertEqual(n("Mình 48t, tập bnhieu phút thì đc ko"), "Mình 48 tuổi, tập bao nhiêu phút thì được không")
        self.assertEqual(n("hom nay t an pho dc ko"), "hom nay toi an pho duoc khong")
        self.assertEqual(n("Vitamin K và vitamin E có tác dụng gì"), "Vitamin K và vitamin E có tác dụng gì")

    def test_excluded_questions_are_not_used_for_training(self):
        with mock.patch.object(config, "ROUTER_CLASSIFIER", "lr"):
            router = intent_router.IntentRouter()
        everything = {r["text"] for r in router.labeled}
        self.assertGreater(len(router._labeled_training_rows(set())[2]), len(everything))
        self.assertEqual(router._labeled_training_rows(everything)[2], [])

    def test_greeting_skips_embedding(self):
        router = intent_router.IntentRouter()
        with mock.patch.object(router, "_embed", side_effect=AssertionError):
            self.assertEqual(router.classify("Xin chào")["intent"], "chitchat")


if __name__ == "__main__":
    unittest.main()

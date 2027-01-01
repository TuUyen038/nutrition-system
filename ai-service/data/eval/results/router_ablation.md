# So sánh cấu hình Intent Router (2026-12-25 23:57)

- Embedding `BAAI/bge-m3` | DEV `router_test.jsonl` 140 câu | TEST `router_test_v2.jsonl` 116 câu (43 câu không dấu)
- Tham số chỉ chọn trên DEV. Theo hành vi = gộp knowledge và mixed.

| Cấu hình | DEV acc | TEST acc | KTC 95% | TEST macro-F1 | TEST theo hành vi | TEST không dấu |
|---|---|---|---|---|---|---|
| A. Cũ (kNN + 2 luật) | 0.693 | 0.457 | 0.369–0.547 | 0.493 | 0.483 | 0.419 |
| B. A, bỏ luật ambiguous sớm | 0.814 | 0.638 | 0.547–0.720 | 0.599 | 0.698 | 0.465 |
| C. B, bỏ luật cách nấu -> knowledge | 0.850 | 0.681 | 0.592–0.759 | 0.622 | 0.741 | 0.488 |
| D. C + grid search kNN | 0.864 | 0.690 | 0.601–0.767 | 0.600 | 0.750 | 0.558 |
| E. Logistic regression + grid search | 0.929 | 0.724 | 0.637–0.797 | 0.675 | 0.776 | 0.698 |

## Cấu hình chọn theo DEV: E. Logistic regression + grid search

Chép vào `.env`:
```
ROUTER_LR_C=10.0
ROUTER_LR_RULE_WEIGHT=0.3
ROUTER_LR_MIN_PROB=0.5
ROUTER_CLASSIFIER=lr
ROUTER_EARLY_AMBIGUOUS=0
ROUTER_RECIPE_AS_KNOWLEDGE=0
```

Recall từng nhóm trên TEST: ambiguous 0.60, chitchat 0.75, knowledge 0.68, mixed 0.45, out_of_scope 0.80, personal 0.90

Nhầm lẫn trên TEST: knowledge -> ambiguous (8), mixed -> knowledge (6), ambiguous -> chitchat (3), mixed -> out_of_scope (2), mixed -> ambiguous (2), chitchat -> ambiguous (2), out_of_scope -> ambiguous (2), knowledge -> personal (1), mixed -> personal (1), personal -> out_of_scope (1), personal -> knowledge (1), personal -> mixed (1), personal -> ambiguous (1), ambiguous -> out_of_scope (1)

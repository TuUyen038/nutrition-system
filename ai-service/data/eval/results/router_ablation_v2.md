# So sánh cấu hình Intent Router (2026-12-26 00:10)

- Embedding `BAAI/bge-m3` | DEV 256 câu | TEST 0 câu | 464 câu mẫu
- Tham số chỉ chọn trên DEV. Theo hành vi = gộp knowledge và mixed.
- **Chưa có TEST:** các số dưới đây đo trên DEV, cao hơn thực tế, không dùng để báo cáo.

| Cấu hình | DEV acc | KTC 95% | macro-F1 | Theo hành vi | Không dấu |
|---|---|---|---|---|---|
| A. Cũ (kNN + 2 luật) | 0.617 | 0.556–0.675 | 0.619 | 0.633 | 0.554 |
| B. A, bỏ luật ambiguous sớm | 0.781 | 0.727–0.828 | 0.709 | 0.828 | 0.679 |
| C. B, bỏ luật cách nấu -> knowledge | 0.820 | 0.769–0.862 | 0.728 | 0.867 | 0.714 |
| D. C + grid search kNN | 0.824 | 0.773–0.866 | 0.729 | 0.871 | 0.732 |
| E. Logistic regression + grid search | 0.949 | 0.915–0.970 | 0.942 | 0.957 | 0.893 |

## Cấu hình chọn theo DEV: E. Logistic regression + grid search

Chép vào `.env`:
```
ROUTER_LR_C=30.0
ROUTER_LR_RULE_WEIGHT=0.3
ROUTER_LR_MIN_PROB=0.0
ROUTER_CLASSIFIER=lr
ROUTER_EARLY_AMBIGUOUS=0
ROUTER_RECIPE_AS_KNOWLEDGE=0
```

Recall từng nhóm trên DEV: ambiguous 0.94, chitchat 1.00, knowledge 0.96, mixed 0.89, out_of_scope 0.92, personal 0.97

## Câu đoán sai trên DEV (13)

| Câu hỏi | Đúng | Đoán |
|---|---|---|
| Cho xem chi tiết bài deadlift | personal.workout | out_of_scope |
| Cách làm bài tập lập trình Java về vòng lặp | out_of_scope | personal |
| Mình muốn hỏi về sức khỏe | ambiguous | mixed |
| nhin an gian doan co hieu qua khong | knowledge.nutrition | personal |
| sau sinh bao lau thi tap lai duoc | knowledge.exercise | mixed |
| Mình ngồi văn phòng 9 tiếng, làm gì để bù lại? | mixed | ambiguous |
| Tôi uống thuốc huyết áp thì cần tránh thực phẩm nào? | mixed | knowledge |
| minh 30 tuoi can bao nhieu canxi mot ngay | mixed | personal |
| minh gay qua muon len can thi an sao | mixed | personal |
| chan toi hay bi chuot rut thi thieu chat gi | mixed | out_of_scope |
| Cho xem video hướng dẫn hít đất | personal.workout | out_of_scope |
| 100g bơ chứa bao nhiêu chất béo? | personal.recipe | knowledge |
| ngay mai co mua khong | out_of_scope | ambiguous |

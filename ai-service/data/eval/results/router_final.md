# So sánh cấu hình Intent Router (2026-12-26 00:32)

- Embedding `BAAI/bge-m3` | DEV 256 câu | TEST 122 câu | 464 câu mẫu
- Tham số chỉ chọn trên DEV. Theo hành vi = gộp knowledge và mixed.

| Cấu hình | DEV acc | TEST acc | KTC 95% | macro-F1 | Theo hành vi | Câu gõ không dấu (7) | Bỏ dấu cả bộ |
|---|---|---|---|---|---|---|---|
| A. Cũ (kNN + 2 luật) | 0.617 | 0.467 | 0.381–0.555 | 0.548 | 0.475 | 0.286 | 0.352 |
| B. A, bỏ luật ambiguous sớm | 0.781 | 0.713 | 0.627–0.786 | 0.647 | 0.795 | 0.571 | 0.541 |
| C. B, bỏ luật cách nấu -> knowledge | 0.820 | 0.738 | 0.653–0.808 | 0.645 | 0.820 | 0.714 | 0.557 |
| D. C + grid search kNN | 0.824 | 0.738 | 0.653–0.808 | 0.645 | 0.820 | 0.714 | 0.557 |
| E. Logistic regression + grid search | 0.949 | 0.803 | 0.724–0.864 | 0.770 | 0.852 | 0.571 | 0.689 |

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

Recall từng nhóm trên TEST: ambiguous 0.67, chitchat 0.50, knowledge 0.83, mixed 0.72, out_of_scope 0.67, personal 0.92

## Câu đoán sai trên TEST (24)

| Câu hỏi | Đúng | Đoán |
|---|---|---|
| Có cách nào tính lượng protein cần thiết mỗi ngày dựa trên cân nặng không? | knowledge.nutrition | mixed |
| Hôm nay tập chân mà đầu gối hơi đau thì nên nghỉ hay đổi sang bài nhẹ hơn? | mixed | knowledge |
| Cô mình 45 tuổi, bị gan nhiễm mỡ, thường xuyên ăn đồ chiên thì nên thay đổi thực đơn thế nào? | mixed | personal |
| Hom nay t an 1 to pho tai, 1 ly tra sua size M, tinh tong calo giup t nha. | personal.recipe | mixed |
| Người 30 tuổi làm văn phòng, đau lưng do ngồi nhiều thì nên vận động thế nào? | mixed | knowledge |
| nay ăn gì ta | personal.menu | knowledge |
| Bạn ơi cho mình hỏi chút, có đây ko? | chitchat | ambiguous |
| tap cardio va tap ta nen tap cai nao truoc thi tot hon | knowledge.exercise | personal |
| cái đó ăn được không vậy ad | ambiguous | knowledge |
| trời ơi nay thèm trà sữa quá đi | chitchat | personal |
| Cách tính lượng protein cần thiết cho người lớn mỗi ngày thế nào | knowledge.nutrition | personal |
| cảm ơn nha thực đơn hôm nay cả nhà mình ăn khen ngon quá trời | chitchat | personal |
| nếu lỡ ăn lố calo hôm nay thì ngày mai có cần nhịn ăn bù ko | knowledge.nutrition | mixed |
| chong minh 38t hay nhau bung bia to gio muon tap gi de giam mo bung | mixed | personal |
| Đi bộ 30 phút mỗi ngày có đủ để giảm cân ko mng | knowledge.exercise | mixed |
| E năm nay 48t, nặng 82kg, cao 1m68, huyết áp hơi cao, giờ ăn sáng nên ăn j để vừa đủ no vừa ko tăng huyết áp ạ | mixed | knowledge |
| Có bài tập nào cho người đau khớp gối ko ạ, mình ngồi nhiều nên gối kêu rắc rắc | mixed | personal |
| Bún bò huế với bún riêu cái nào ít calo hơn | personal.recipe | knowledge |
| Bên mình đang mưa to quá, mai có phải đi làm ko nhỉ | out_of_scope | mixed |
| Cơm gạo lứt với ức gà chế biến sao cho dễ ăn ạ, ăn hoài ngán quá | mixed | personal |
| Bao nhiêu calo một ngày là đủ | knowledge.nutrition | personal |
| Có cách nào nhắc mình uống thuốc huyết áp hằng ngày ko | out_of_scope | personal |
| Mình 48t cao 1m68 nặng 82kg, huyết áp cao, tập cardio bao nhiêu phút 1 tuần thì an toàn ạ | mixed | personal |
| Món này ăn được ko | ambiguous | personal |

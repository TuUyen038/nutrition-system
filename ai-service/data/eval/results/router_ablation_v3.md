# So sánh cấu hình Intent Router (2026-12-26 00:50)

- Embedding `BAAI/bge-m3` | DEV 378 câu | TEST 0 câu | 531 câu mẫu
- Tham số chỉ chọn trên DEV. Theo hành vi = gộp knowledge và mixed.
- **Chưa có TEST:** các số dưới đây đo trên DEV, không dùng để báo cáo.

| Cấu hình | DEV acc | KTC 95% | macro-F1 | Theo hành vi | Câu gõ không dấu (63) | Bỏ dấu cả bộ |
|---|---|---|---|---|---|---|
| A. Cũ (kNN + 2 luật) | 0.569 | 0.518–0.618 | 0.595 | 0.582 | 0.540 | 0.505 |
| B. A, bỏ luật ambiguous sớm | 0.767 | 0.722–0.807 | 0.693 | 0.812 | 0.651 | 0.667 |
| C. B, bỏ luật cách nấu -> knowledge | 0.799 | 0.756–0.836 | 0.706 | 0.844 | 0.698 | 0.690 |
| D. C + grid search kNN | 0.817 | 0.775–0.853 | 0.680 | 0.865 | 0.746 | 0.730 |
| E. Logistic regression, chỉ câu mẫu | 0.926 | 0.895–0.948 | 0.910 | 0.942 | 0.889 | 0.862 |
| F. E + câu đã duyệt nhãn (DEV: kiểm tra chéo) | 0.934 | 0.904–0.955 | 0.913 | 0.944 | 0.889 | - |

## Cấu hình chọn theo DEV: F. E + câu đã duyệt nhãn (DEV: kiểm tra chéo)

Chép vào `.env`:
```
ROUTER_LR_C=30.0
ROUTER_LR_RULE_WEIGHT=0.3
ROUTER_LR_MIN_PROB=0.0
ROUTER_CLASSIFIER=lr
ROUTER_LR_USE_LABELED=1
ROUTER_EARLY_AMBIGUOUS=0
ROUTER_RECIPE_AS_KNOWLEDGE=0
```

Recall từng nhóm trên DEV: ambiguous 0.82, chitchat 0.88, knowledge 0.99, mixed 0.89, out_of_scope 0.83, personal 0.97

## Câu đoán sai trên DEV (25)

| Câu hỏi | Đúng | Đoán |
|---|---|---|
| Cách làm bài tập lập trình Java về vòng lặp | out_of_scope | personal |
| Mình muốn hỏi về sức khỏe | ambiguous | mixed |
| chay bo buoi toi co hai khong | knowledge.exercise | personal |
| Tôi uống thuốc huyết áp thì cần tránh thực phẩm nào? | mixed | knowledge |
| toi bi dau da day nen an gi | mixed | personal |
| minh gay qua muon len can thi an sao | mixed | personal |
| chan toi hay bi chuot rut thi thieu chat gi | mixed | out_of_scope |
| Cho xem video hướng dẫn hít đất | personal.workout | out_of_scope |
| 100g bơ chứa bao nhiêu chất béo? | personal.recipe | knowledge |
| con thieu bao nhieu protein nua la du muc tieu hom nay | personal.profile | knowledge |
| Ai viết Truyện Kiều? | out_of_scope | knowledge |
| ngay mai co mua khong | out_of_scope | ambiguous |
| co nen khong ban | ambiguous | chitchat |
| Hôm nay tập chân mà đầu gối hơi đau thì nên nghỉ hay đổi sang bài nhẹ hơn? | mixed | knowledge |
| Người 30 tuổi làm văn phòng, đau lưng do ngồi nhiều thì nên vận động thế nào? | mixed | knowledge |
| Bạn ơi cho mình hỏi chút, có đây ko? | chitchat | ambiguous |
| cái đó ăn được không vậy ad | ambiguous | knowledge |
| trời ơi nay thèm trà sữa quá đi | chitchat | personal |
| 35 tuổi nặng 58kg cao 1m55 muốn giảm 5kg thì 1 ngày nên ăn bnhieu calo là vừa | mixed | knowledge |
| cảm ơn nha thực đơn hôm nay cả nhà mình ăn khen ngon quá trời | chitchat | personal |
| Bên mình đang mưa to quá, mai có phải đi làm ko nhỉ | out_of_scope | mixed |
| Có món nào lót dạ trước khi tập mà ko bị đầy bụng ko | personal.recipe | knowledge |
| Cơm gạo lứt với ức gà chế biến sao cho dễ ăn ạ, ăn hoài ngán quá | mixed | personal |
| Có cách nào nhắc mình uống thuốc huyết áp hằng ngày ko | out_of_scope | mixed |
| Món này ăn được ko | ambiguous | personal |

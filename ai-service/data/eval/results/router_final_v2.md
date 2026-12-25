# So sánh cấu hình Intent Router (2026-12-26 01:15)

- Embedding `BAAI/bge-m3` | DEV 378 câu | TEST 120 câu | 531 câu mẫu
- Tham số chỉ chọn trên DEV. Theo hành vi = gộp knowledge và mixed.

| Cấu hình | DEV acc | TEST acc | KTC 95% | macro-F1 | Theo hành vi | Câu gõ không dấu (20) | Bỏ dấu cả bộ |
|---|---|---|---|---|---|---|---|
| A. Cũ (kNN + 2 luật) | 0.569 | 0.458 | 0.372–0.547 | 0.389 | 0.475 | 0.350 | 0.367 |
| B. A, bỏ luật ambiguous sớm | 0.767 | 0.708 | 0.622–0.782 | 0.477 | 0.792 | 0.700 | 0.542 |
| C. B, bỏ luật cách nấu -> knowledge | 0.799 | 0.742 | 0.657–0.812 | 0.493 | 0.825 | 0.700 | 0.567 |
| D. C + grid search kNN | 0.817 | 0.742 | 0.657–0.812 | 0.486 | 0.825 | 0.700 | 0.642 |
| E. Logistic regression, chỉ câu mẫu | 0.926 | 0.833 | 0.757–0.889 | 0.781 | 0.867 | 0.750 | 0.758 |
| F. E + câu đã duyệt nhãn (DEV: kiểm tra chéo) | 0.934 | 0.892 | 0.823–0.936 | 0.863 | 0.917 | 0.850 | 0.825 |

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

Recall từng nhóm trên TEST: ambiguous 0.83, chitchat 1.00, knowledge 1.00, mixed 0.80, out_of_scope 0.50, personal 0.89

Bỏ 8 câu gần giống dữ liệu học: accuracy 0.893 trên 112 câu (KTC 95% 0.822–0.938).

## Câu đoán sai trên TEST (13)

| Câu hỏi | Đúng | Đoán |
|---|---|---|
| Tối qua t ăn hơi nhiều đồ chiên, hôm nay nên điều chỉnh thực đơn thế nào? | mixed | personal |
| Bua trua nay doi sang com suon duoc khong, t khong thich an ca. | personal.menu | mixed |
| Sân bóng gần nhà t mới sửa đẹp phết haha. | out_of_scope | personal |
| Ủa cái đó là sao? | ambiguous | chitchat |
| Gạo lứt với gạo trắng loại nào nhiều chất xơ hơn vậy app | personal.recipe | knowledge |
| cho e xin bai tap thu nho vong bung sau sinh an toan nhe | personal.workout | mixed |
| ức gà với đùi gà cái nào nhiều đạm hơn vậy | personal.recipe | knowledge |
| Uống cà phê sữa đá ngày 2 ly thì nạp khoảng bao nhiêu calo? | personal.recipe | knowledge |
| trua nao cung 2h chieu moi dc an, doi qua hay an don thi lam sao | mixed | knowledge |
| lưng với cổ tay đau do chạy xe nhiều, nên tập gì cho đỡ | mixed | knowledge |
| Ngày nào cũng chỉ có tầm 40k cho bữa trưa thì chọn món gì cho đủ đạm? | mixed | personal |
| Tối nay đá banh mấy giờ đá vậy bạn? | out_of_scope | personal |
| chạy xe ngoài nắng cả ngày thì nên uống bn nước | mixed | knowledge |

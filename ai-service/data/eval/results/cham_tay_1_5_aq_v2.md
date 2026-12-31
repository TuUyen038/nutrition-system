# Chấm tay thang 1–5 so với LLM — aq_v2

- Người chấm: ThuyVy, TuUyen | 40 câu | giám khảo LLM: điểm trung bình các lần chấm trong answer_quality_aq_v2.json

## Độ chính xác

| Cặp so sánh | n | TB bên 1 | TB bên 2 | Khớp tuyệt đối | Lệch <= 1 | MAE | Kappa (QWK) | Spearman |
|---|---|---|---|---|---|---|---|---|
| ThuyVy vs TuUyen | 40 | 4.825 | 4.825 | 82% | 98% | 0.2 | 0.488 | 0.515 |
| Trung bình người chấm vs LLM | 40 | 4.825 | 5.0 | 80% | 95% | 0.175 | 0.0 | None |
| ThuyVy vs LLM | 40 | 4.825 | 5.0 | 82% | 100% | 0.175 | 0.0 | None |
| TuUyen vs LLM | 40 | 4.825 | 5.0 | 90% | 95% | 0.175 | 0.0 | None |

## Tính đầy đủ

| Cặp so sánh | n | TB bên 1 | TB bên 2 | Khớp tuyệt đối | Lệch <= 1 | MAE | Kappa (QWK) | Spearman |
|---|---|---|---|---|---|---|---|---|
| ThuyVy vs TuUyen | 40 | 4.65 | 4.525 | 85% | 92% | 0.275 | 0.515 | 0.747 |
| Trung bình người chấm vs LLM | 40 | 4.588 | 4.225 | 70% | 92% | 0.388 | 0.687 | 0.748 |
| ThuyVy vs LLM | 40 | 4.65 | 4.225 | 65% | 92% | 0.475 | 0.429 | 0.629 |
| TuUyen vs LLM | 40 | 4.525 | 4.225 | 65% | 95% | 0.4 | 0.769 | 0.753 |

Cách đọc: Kappa có trọng số bậc hai > 0,6 là khớp tốt, 0,4–0,6 là khớp vừa. Hai người chấm khớp nhau là điều kiện để tin điểm chấm tay; người và LLM khớp thì có thể dùng LLM chấm cho cả 138 câu.

# So sánh multilingual-e5-base và bge-m3 (2026-12-30 12:07)

Cùng kho tài liệu, cùng cách chunk, cùng 138 câu (126 có đáp án, 12 ngoài kho) và cùng quy trình truy xuất của chatbot.
Câu chéo ngôn ngữ = câu hỏi tiếng Việt mà đáp án chỉ nằm trong tài liệu tiếng Anh.

## Chỉ truy xuất vector (so sánh model thuần, không BM25)

| Chỉ số | e5-base | bge-m3 |
|---|---|---|
| Hit@1 | 0.5714 | 0.7381 |
| Hit@5 (= Recall@5) | 0.8651 | 0.9206 |
| MRR | 0.6935 | 0.8144 |
| nDCG@5 | 0.5381 | 0.6176 |
| Câu chéo Việt–Anh: số câu | 97 | 97 |
| Câu chéo Việt–Anh: Hit@5 | 0.866 | 0.948 |
| Câu chéo Việt–Anh: MRR | 0.699 | 0.861 |
| Câu cùng ngôn ngữ: Hit@5 | 0.862 | 0.828 |
| Câu cùng ngôn ngữ: MRR | 0.675 | 0.659 |
| Câu không dấu: Hit@5 | 0.182 | 0.364 |
| Ngưỡng tốt nhất (vi / en) | 0.86 / 0.82 | 0.56 / 0.58 |
| Usable@5 (ngưỡng tốt nhất) | 0.619 | 0.857 |
| Reject@5 (ngưỡng tốt nhất) | 0.917 | 0.833 |
| Độ trễ p95 trong lần đánh giá (ms) | 113.6 | 118.0 |

## Cấu hình chatbot đang dùng (có BM25 cho câu không dấu)

| Chỉ số | e5-base | bge-m3 |
|---|---|---|
| Hit@1 | 0.5873 | 0.7302 |
| Hit@5 (= Recall@5) | 0.9048 | 0.9524 |
| MRR | 0.7201 | 0.8239 |
| nDCG@5 | 0.5475 | 0.6258 |
| Câu chéo Việt–Anh: số câu | 97 | 97 |
| Câu chéo Việt–Anh: Hit@5 | 0.897 | 0.959 |
| Câu chéo Việt–Anh: MRR | 0.725 | 0.862 |
| Câu cùng ngôn ngữ: Hit@5 | 0.931 | 0.931 |
| Câu cùng ngôn ngữ: MRR | 0.705 | 0.697 |
| Câu không dấu: Hit@5 | 0.636 | 0.727 |
| Ngưỡng tốt nhất (vi / en) | 0.86 / 0.82 | 0.56 / 0.58 |
| Usable@5 (ngưỡng tốt nhất) | 0.619 | 0.857 |
| Reject@5 (ngưỡng tốt nhất) | 0.917 | 0.833 |
| Độ trễ p95 trong lần đánh giá (ms) | 106.1 | 132.6 |

## Độ trễ truy xuất khi đã warm (138 câu x nhiều lần, cấu hình chatbot)

| | e5-base | bge-m3 |
|---|---|---|
| p50 (ms) | 76.8 | 98.9 |
| p95 (ms) | 109.3 | 132.6 |
| p99 (ms) | 180.0 | 181.0 |
| Tải model lúc khởi động (ms) | 4283.8 | 5889.1 |

Ghi chú: Hit@5 bằng Recall@5 vì mỗi câu được tính trúng khi có ít nhất một đoạn đúng trong top-5. Usable/Reject dùng ngưỡng cosine tốt nhất (F1) của từng model trên chính bộ này, nên là mức trần của mỗi model.

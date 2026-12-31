# Độ trễ truy xuất (2026-12-30 11:47)

- Máy: macOS-26.3.1-arm64-arm-64bit | embedding `BAAI/bge-m3` | collection `nutrition_kb_v2` | hybrid `unaccented` | top_k 5
- 138 câu x 5 lần (warm-up 10 câu). Đo trong tiến trình, chưa gồm mạng và HTTP.

Cold start: tải model 7595.8 ms, dựng BM25 2021.9 ms, câu đầu tiên 860.6 ms.

| Nhóm câu | n | trung bình | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| tất cả | 690 | 96.0 | 91.2 | 121.7 | 145.6 | 200.7 |
| có dấu | 630 | 93.2 | 90.9 | 105.8 | 133.8 | 182.3 |
| không dấu (có BM25) | 60 | 124.8 | 120.7 | 137.4 | 168.9 | 200.7 |

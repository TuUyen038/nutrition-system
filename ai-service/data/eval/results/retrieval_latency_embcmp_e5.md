# Độ trễ truy xuất (2026-12-30 12:04)

- Máy: macOS-26.3.1-arm64-arm-64bit | embedding `intfloat/multilingual-e5-base` | collection `kb_e5_base` | hybrid `unaccented` | top_k 5
- 138 câu x 5 lần (warm-up 10 câu). Đo trong tiến trình, chưa gồm mạng và HTTP.

Cold start: tải model 4283.8 ms, dựng BM25 905.2 ms, câu đầu tiên 458.3 ms.

| Nhóm câu | n | trung bình | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| tất cả | 690 | 81.9 | 76.8 | 109.3 | 180.0 | 231.0 |
| có dấu | 630 | 79.1 | 76.5 | 85.6 | 171.2 | 231.0 |
| không dấu (có BM25) | 60 | 111.6 | 107.4 | 137.4 | 185.9 | 197.5 |

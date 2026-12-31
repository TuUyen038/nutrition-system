# Độ trễ truy xuất (2026-12-30 12:07)

- Máy: macOS-26.3.1-arm64-arm-64bit | embedding `BAAI/bge-m3` | collection `nutrition_kb_v2` | hybrid `unaccented` | top_k 5
- 138 câu x 5 lần (warm-up 10 câu). Đo trong tiến trình, chưa gồm mạng và HTTP.

Cold start: tải model 5889.1 ms, dựng BM25 1281.7 ms, câu đầu tiên 929.0 ms.

| Nhóm câu | n | trung bình | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| tất cả | 690 | 104.0 | 98.9 | 132.6 | 181.0 | 299.9 |
| có dấu | 630 | 101.0 | 98.3 | 111.3 | 160.9 | 266.0 |
| không dấu (có BM25) | 60 | 135.4 | 130.5 | 145.2 | 249.9 | 299.9 |

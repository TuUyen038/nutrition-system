# Độ trễ Intent Router (2026-12-26 01:24)

- Máy: macOS-26.3.1-arm64-arm-64bit | embedding `BAAI/bge-m3` | 140 câu x 5 lần (warm-up 10)

## Cold start (ms)

- Tải model embedding: 6770.4
- Dựng router (embed exemplar): 10592.6
- Câu classify đầu tiên: 43.7

## Warm, trong tiến trình (ms)

| Nhóm | n | trung bình | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| tất cả | 700 | 30.94 | 33.01 | 38.21 | 44.45 | 100.44 |
| method=ambiguous | 30 | 32.23 | 31.93 | 37.6 | 43.09 | 44.85 |
| method=keyword | 60 | 0.05 | 0.04 | 0.07 | 0.08 | 0.08 |
| method=lr | 610 | 33.91 | 33.3 | 38.27 | 44.41 | 100.44 |
| intent=ambiguous | 30 | 32.23 | 31.93 | 37.6 | 43.09 | 44.85 |
| intent=chitchat | 60 | 19.18 | 30.54 | 35.93 | 37.62 | 38.14 |
| intent=knowledge | 130 | 33.39 | 32.98 | 38.23 | 39.85 | 45.77 |
| intent=mixed | 120 | 34.34 | 33.85 | 38.04 | 40.36 | 44.45 |
| intent=out_of_scope | 70 | 34.22 | 33.57 | 40.25 | 43.06 | 44.06 |
| intent=personal | 290 | 29.94 | 32.85 | 37.71 | 47.53 | 100.44 |

# Độ trễ Intent Router (2026-12-23 17:10)

- Máy: macOS-26.3.1-arm64-arm-64bit | embedding `BAAI/bge-m3` | 140 câu x 5 lần (warm-up 10)

## Cold start (ms)

- Tải model embedding: 6662.8
- Dựng router (embed exemplar): 4210.4
- Câu classify đầu tiên: 34.8

## Warm, trong tiến trình (ms)

| Nhóm | n | trung bình | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| tất cả | 700 | 31.68 | 32.71 | 47.44 | 94.22 | 268.5 |
| method=ambiguous | 140 | 35.42 | 32.82 | 44.5 | 78.82 | 97.92 |
| method=embedding | 85 | 39.11 | 32.88 | 59.83 | 121.57 | 268.5 |
| method=embedding+keyword | 385 | 36.07 | 33.36 | 48.62 | 95.92 | 115.47 |
| method=keyword | 90 | 0.06 | 0.05 | 0.1 | 0.3 | 0.43 |
| intent=ambiguous | 140 | 35.42 | 32.82 | 44.5 | 78.82 | 97.92 |
| intent=chitchat | 75 | 27.31 | 30.04 | 61.65 | 139.06 | 268.5 |
| intent=knowledge | 105 | 25.78 | 31.98 | 42.35 | 62.97 | 94.35 |
| intent=mixed | 90 | 37.68 | 34.41 | 55.56 | 82.72 | 108.34 |
| intent=out_of_scope | 40 | 34.78 | 32.55 | 44.29 | 57.66 | 61.49 |
| intent=personal | 250 | 30.72 | 32.73 | 46.38 | 80.01 | 115.47 |

## Qua HTTP `http://localhost:8000` (ms)

| Nhóm | n | trung bình | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| client (vòng đi về) | 280 | 32.68 | 35.9 | 42.94 | 52.56 | 80.28 |
| server tự báo | 280 | 30.79 | 33.9 | 40.22 | 47.72 | 77.6 |

# Ragas (2026-12-25 17:33) — kb_v2

- Collection `nutrition_kb_v2` | embedding `BAAI/bge-m3` | hybrid `unaccented` | top_k 5
- Sinh câu trả lời: `qwen2.5:7b-instruct` | giám khảo: `llama3.1:8b` | số lần chấm: 3
- 60 câu hỏi: 55 được chấm, 5 câu không có chunk vượt ngưỡng (không chấm)

| Chỉ số | Trung bình | Độ lệch giữa các lần chấm | Số câu có điểm |
|---|---|---|---|
| answer_relevancy | 0.7001 | 0.0275 | 53 |
| context_recall | 0.9051 | 0.0021 | 55 |
| faithfulness | 0.7964 | 0.0021 | 54 |
| llm_context_precision_with_reference | 0.8671 | 0.009 | 52 |

## Theo nhóm câu hỏi

| Nhóm | n | answer_relevancy | context_recall | faithfulness | llm_context_precision_with_reference |
|---|---|---|---|---|---|
| acsm | 5 | 0.4949 | 0.9 | 0.4667 | 0.45 |
| hhs | 11 | 0.8098 | 0.9697 | 0.9207 | 0.961 |
| moh_vn | 3 | 0.8005 | 0.9167 | 0.7103 | 0.8056 |
| ods | 9 | 0.693 | 0.8889 | 0.8509 | 0.837 |
| qa | 11 | 0.7428 | 0.8073 | 0.822 | 0.8837 |
| who | 10 | 0.6883 | 0.8981 | 0.73 | 0.9657 |
| who_factsheet | 2 | 0.4244 | 1.0 | 1.0 | 1.0 |
| who_obesity | 4 | 0.6832 | 1.0 | 0.8333 | 0.9556 |

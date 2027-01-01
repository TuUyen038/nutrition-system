# Ragas (2026-12-26 03:34) — kb_v2_rule4

- Collection `nutrition_kb_v2` | embedding `BAAI/bge-m3` | hybrid `unaccented` | top_k 5
- Sinh câu trả lời: `qwen2.5:7b-instruct` | giám khảo: `llama3.1:8b` | số lần chấm: 1
- 60 câu hỏi: 55 được chấm, 5 câu không có chunk vượt ngưỡng (không chấm)

| Chỉ số | Trung bình | Độ lệch giữa các lần chấm | Số câu có điểm |
|---|---|---|---|
| answer_relevancy | 0.685 | 0.0 | 47 |
| context_recall | 0.904 | 0.0 | 55 |
| faithfulness | 0.816 | 0.0 | 54 |
| llm_context_precision_with_reference | 0.8778 | 0.0 | 50 |

## Theo nhóm câu hỏi

| Nhóm | n | answer_relevancy | context_recall | faithfulness | llm_context_precision_with_reference |
|---|---|---|---|---|---|
| acsm | 5 | 0.6166 | 0.8333 | 0.77 | 0.45 |
| hhs | 11 | 0.7938 | 0.9697 | 0.902 | 0.961 |
| moh_vn | 3 | 0.5227 | 0.9167 | 0.7847 | 0.8056 |
| ods | 9 | 0.7904 | 0.8889 | 0.9008 | 0.9048 |
| qa | 11 | 0.743 | 0.8079 | 0.7364 | 0.8721 |
| who | 10 | 0.3769 | 0.925 | 0.6633 | 0.9657 |
| who_factsheet | 2 | 0.8845 | 1.0 | 1.0 | 1.0 |
| who_obesity | 4 | 0.816 | 1.0 | 1.0 | 0.9667 |

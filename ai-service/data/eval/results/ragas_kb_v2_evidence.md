# Ragas (2026-12-28 21:56) — kb_v2_evidence

- Collection `nutrition_kb_v2` | embedding `BAAI/bge-m3` | hybrid `unaccented` | top_k 5 | mức gần đủ + dò lại 'chưa đề cập'
- Sinh câu trả lời: `qwen2.5:7b-instruct` | giám khảo: `llama3.1:8b` | số lần chấm: 3
- 60 câu hỏi: 56 được chấm, 4 câu không có chunk vượt ngưỡng (không chấm)

| Chỉ số | Trung bình | Độ lệch giữa các lần chấm | Số câu có điểm |
|---|---|---|---|
| answer_relevancy | 0.7593 | 0.0059 | 54 |
| context_recall | 0.9023 | 0.0066 | 56 |
| faithfulness | 0.8194 | 0.008 | 53 |
| llm_context_precision_with_reference | 0.8628 | 0.0066 | 50 |

## Theo nhóm câu hỏi

| Nhóm | n | answer_relevancy | context_recall | faithfulness | llm_context_precision_with_reference |
|---|---|---|---|---|---|
| acsm | 5 | 0.5909 | 0.8778 | 0.8542 | 0.45 |
| hhs | 11 | 0.815 | 0.9697 | 0.9762 | 0.961 |
| moh_vn | 3 | 0.8101 | 0.9167 | 0.8889 | 0.8056 |
| ods | 10 | 0.6907 | 0.9 | 0.7417 | 0.8426 |
| qa | 11 | 0.8199 | 0.8079 | 0.7615 | 0.8721 |
| who | 10 | 0.7022 | 0.8838 | 0.7543 | 0.9615 |
| who_factsheet | 2 | 0.9121 | 1.0 | 0.75 | 1.0 |
| who_obesity | 4 | 0.8707 | 1.0 | 0.875 | 0.9556 |

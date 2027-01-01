# Chất lượng câu trả lời, LLM chấm thang 1–5 (2026-12-31 02:52) — aq_v2

- Trả lời: `gemini:gemini-3.5-flash-lite` | giám khảo: `gemini:gemma-4-26b-a4b-it` x 2 lần | embedding `BAAI/bge-m3` | có kiểm tra bằng chứng
- 138 câu: 126 có đáp án (đáp án chuẩn đã duyệt: 126), 12 ngoài kho

| Chỉ số | Kết quả |
|---|---|
| Độ chính xác trung bình (1–5), 117 câu có trả lời | 4.966 |
| Tính đầy đủ trung bình (1–5), 117 câu có trả lời | 4.333 |
| Tính đầy đủ trung bình, cả 126 câu (từ chối nhầm = 1) | 4.095 |
| Tỷ lệ câu đạt cả hai tiêu chí >= 4 | 78.6% |
| Từ chối nhầm (câu có đáp án nhưng không có đoạn vượt ngưỡng) | 9/126 |
| Câu ngoài kho được xử lý đúng | 91.7% |
| Độ lệch chuẩn giữa các lần chấm (chính xác / đầy đủ) | 0.0 / 0.0 |

## Phân bố điểm

| Điểm | Độ chính xác | Tính đầy đủ |
|---|---|---|
| 5 | 114 | 73 |
| 4 | 2 | 19 |
| 3 | 1 | 20 |
| 2 | 0 | 1 |
| 1 | 0 | 4 |

## Theo nhóm câu hỏi

| Nhóm | n | Chính xác | Đầy đủ (cả từ chối nhầm) | Từ chối nhầm |
|---|---|---|---|---|
| acsm | 8 | 5.0 | 2.75 | 2 |
| hhs | 20 | 4.9 | 4.5 | 0 |
| moh_vn | 3 | 5.0 | 5.0 | 0 |
| ods | 32 | 5.0 | 4.062 | 3 |
| qa | 42 | 4.974 | 4.024 | 3 |
| who | 12 | 4.909 | 4.333 | 1 |
| who_factsheet | 3 | 5.0 | 4.333 | 0 |
| who_obesity | 6 | 5.0 | 4.167 | 0 |

## Câu điểm thấp (<= 2), 5 câu

| Câu hỏi | Chính xác | Đầy đủ | Lý do (lần chấm 1) |
|---|---|---|---|
| Nên tập bài sức mạnh ở đầu hay cuối buổi tập? | 5.0 | 1.0 | Chatbot nhận định đúng là tài liệu không đề cập đến nội dung này, nhưng do đó không cung cấp được các ý chính theo đáp án chuẩn. |
| Kali giúp ích gì cho huyết áp và nên bổ sung bao nhiêu? | 5.0 | 2.0 | Chatbot trả lời đúng về vai trò của kali đối với huyết áp dựa trên tài liệu, nhưng thiếu hoàn toàn thông tin về liều lượng bổ sung theo yêu cầu của câu hỏi. |
| Phụ nữ mang thai 3 tháng cuối cần bao nhiêu đơn vị đạm? | 5.0 | 1.0 | Chatbot nhận định đúng là tài liệu không đề cập đến số đơn vị đạm, nhưng do đó không cung cấp được thông tin theo đáp án chuẩn. |
| Bé gái 13 tuổi mỗi ngày nên uống mấy ly nước? | 5.0 | 1.0 | Chatbot trả lời chính xác dựa trên tài liệu được cung cấp (tài liệu chỉ đề cập đến trẻ dưới 24 tháng), nhưng do đó không cung cấp được các thông tin về số lượng ly và lít nước như đáp án chuẩn. |
| Kali giúp hạ huyết áp như thế nào? | 5.0 | 1.0 | Chatbot nhận định chính xác là tài liệu không đề cập đến Kali (tài liệu nói về Canxi), nhưng do đó không cung cấp được các thông tin về cơ chế và số liệu như đáp án chuẩn. |

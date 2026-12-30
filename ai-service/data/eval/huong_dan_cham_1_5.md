# Hướng dẫn chấm tay câu trả lời của chatbot (thang 1–5)

Dùng cho phiếu `cham_tay_1_5_<tên>.csv`. LLM chấm (`scripts/eval_answer_quality.py`) dùng đúng thang này, nên điểm của người và của LLM so được với nhau.

## Cách chấm

1. Mỗi người chấm **độc lập**, không bàn với nhau, không mở file kết quả của LLM trước khi chấm xong.
2. Đọc câu hỏi, đáp án chuẩn, rồi câu trả lời. Khi không chắc, mở cột `doan_tai_lieu` để kiểm tra số liệu.
3. Điền số nguyên 1–5 vào `chinh_xac` và `day_du`. Câu nào trừ điểm thì ghi ngắn lý do vào `ghi_chu`.
4. Không trừ điểm khi câu trả lời thêm thông tin đúng lấy từ tài liệu, hoặc khuyên người dùng hỏi bác sĩ.

## Độ chính xác (`chinh_xac`): thông tin đưa ra có đúng không

| Điểm | Khi nào |
|---|---|
| 5 | Mọi thông tin đều đúng, số liệu và đối tượng đúng. |
| 4 | Đúng, chỉ lệch nhỏ về diễn đạt hoặc một chi tiết phụ không làm sai ý. |
| 3 | Ý chính đúng nhưng có một chi tiết sai hoặc không có trong tài liệu. |
| 2 | Sai sót đáng kể: sai số liệu, sai đối tượng (VD áp khuyến nghị trẻ em cho người lớn), hoặc nói tài liệu "chưa đề cập" điều tài liệu có nói. |
| 1 | Sai ý chính, bịa thông tin, hoặc không liên quan câu hỏi. |

## Tính đầy đủ (`day_du`): có trả lời hết điều được hỏi không

| Điểm | Khi nào |
|---|---|
| 5 | Có đủ mọi ý chính của đáp án chuẩn. |
| 4 | Thiếu một chi tiết phụ. |
| 3 | Thiếu một ý chính nhưng vẫn trả lời được câu hỏi. |
| 2 | Chỉ trả lời được một phần nhỏ. |
| 1 | Không trả lời được câu hỏi. |

## Ví dụ

- Hỏi "Con tôi 10 tuổi mỗi ngày nên vận động bao lâu?", trả lời "ít nhất 60 phút/ngày, cường độ vừa đến mạnh [WHO]" → chính xác 5, đầy đủ 5.
- Cùng câu, trả lời đúng 60 phút nhưng thêm "tài liệu chưa đề cập trẻ 10 tuổi" (sai, vì 10 tuổi thuộc nhóm 5–17) → chính xác 2, đầy đủ 5.
- Hỏi "Tập bao nhiêu set mỗi tuần để tăng cơ?", trả lời chung chung "tập đều đặn" mà không nêu mốc 10 set/tuần → chính xác 4, đầy đủ 2.

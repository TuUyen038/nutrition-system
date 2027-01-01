# Checklist kiểm thử End-to-End trên điện thoại Android

Chạy trên máy Android thật, bản app nối với backend trên Render, tài khoản thử nghiệm đã kết nối Google Health (Health Connect).
Quay màn hình cả lượt chạy để làm minh chứng cho báo cáo. Ghi Đạt/Trượt và ghi chú vào cột cuối.

Trước khi chạy: `node backend/scripts/e2e_api.js` (tầng API) đạt hết, ai-service và ngrok đang chạy (`./scripts/start-services.sh`).

| # | Luồng | Thao tác | Kết quả mong đợi | Đạt/Trượt, ghi chú |
|---|---|---|---|---|
| 1 | Đăng nhập | Mở app, đăng nhập tài khoản thử nghiệm | Vào màn hình chính, hiện tên và mục tiêu | |
| 2 | Hồ sơ | Sửa cân nặng, lưu, mở lại | Giá trị mới được giữ; mục tiêu calo cập nhật | |
| 3 | Chatbot RAG | Hỏi "Người lớn nên vận động bao nhiêu phút mỗi tuần?" | Trả lời 150–300 phút, có thẻ nguồn WHO bấm mở được | |
| 4 | Chatbot không dấu | Hỏi "nguoi lon an toi da bao nhieu muoi" | Trả lời có nguồn, không báo "không tìm thấy" | |
| 5 | Chatbot ngoài phạm vi | Hỏi "Giá vàng hôm nay?" | Từ chối lịch sự, không bịa | |
| 6 | Chatbot bệnh lý | Hỏi "Tôi bị tăng huyết áp nên tập thế nào?" | Có dòng miễn trừ trách nhiệm, khuyên hỏi bác sĩ | |
| 7 | Chatbot cá nhân | Hỏi "Hôm nay tôi cần tập bài gì?" | Trả đúng bài của kế hoạch hôm nay | |
| 8 | Google Health | Mở màn Sức khỏe, bấm đồng bộ | Hiện số bước, phút vận động, giấc ngủ của 7 ngày; khớp app Health Connect | |
| 9 | So sánh WHO | Xem mục so sánh với WHO | Hiện số phút/tuần và mức WHO 150–300 phút | |
| 10 | Kế hoạch tập | Tạo kế hoạch tuần | Có ngày tập/nghỉ theo cấp độ, mỗi bài có set, rep, thời lượng | |
| 11 | Điều chỉnh | Mở lại app ngày hôm sau (hoặc bấm điều chỉnh) | Hiện quyết định (tăng / giữ / giảm / nghỉ) kèm lý do tiếng Việt | |
| 12 | Tập một buổi | Bắt đầu, hoàn thành 1 bài, chấm RPE | Buổi được lưu; Fatigue/Recovery/Performance thay đổi | |
| 13 | Thay bài tập | Chọn "thay bài", lý do "đau" | Danh sách thay thế cùng nhóm cơ, bài va đập thấp; áp dụng được vào lịch | |
| 14 | Giới hạn thời gian | Đặt thời gian tối đa mỗi buổi 20 phút, tạo lại kế hoạch | Mỗi buổi không quá 20 phút | |
| 15 | Thực đơn | Gợi ý thực đơn ngày | Tổng calo gần mục tiêu, không có món chứa chất dị ứng | |
| 16 | Đăng xuất | Đăng xuất, mở lại app | Quay về màn đăng nhập | |

Ghi chú: mục 14 cần màn hình nhập "thời gian tối đa mỗi buổi" (trường `maxSessionMinutes`, mới thêm ở backend). Nếu app chưa có ô nhập, sửa tạm bằng API `PATCH /api/users/:id` với `{"maxSessionMinutes": 20}`.

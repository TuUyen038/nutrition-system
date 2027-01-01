# Đánh giá Adaptive Workout trên 18 hồ sơ (adaptive_profiles_holdout.json)

Sinh bởi `backend/scripts/eval_adaptive_workout.js` lúc 2026-12-29T11:24:15.876Z. Kho bài tập: snapshot 1088 bài (2026-12-25T04:30:32.665Z). Không dùng MongoDB, Math.random có seed nên chạy lại cho cùng kết quả.

## Tóm tắt

| Chỉ số | Kết quả | Ghi chú |
|---|---|---|
| Tỷ lệ đáp ứng ràng buộc (buổi) | 100.0% (62/62) | Tuần hiện tại sau điều chỉnh |
| Tỷ lệ đáp ứng ràng buộc (bài) | 100.0% (221/221) | Thiết bị, nhóm cơ tránh, chống chỉ định, va đập |
| Tỷ lệ bài phù hợp | 100.0% (221/221) | Đúng level, hợp mục tiêu, không chống chỉ định (luật) |
| Tỷ lệ điều chỉnh đúng (chính xác) | 100.0% (18/18) | Trùng đúng expectedDecision |
| Tỷ lệ điều chỉnh đúng hướng | 100.0% (18/18) | Tăng / giữ / giảm tải (decrease, deload, rest cùng là giảm tải) |
| Tỷ lệ hoàn thành (**mô phỏng**) | 81.2% (211/260) | 4 tuần, người dùng giả lập |
| Ra quyết định p50 / p95 | 2.92 / 5.65 ms | 50 lần × 18 hồ sơ |
| Sinh plan + điều chỉnh p50 / p95 | 13.34 / 23.39 ms | Không gồm thời gian truy vấn DB |

Trong 4 tuần mô phỏng, tỷ lệ đáp ứng ràng buộc theo buổi là 88.8% (231/260) và theo bài là 100.0%.

## Theo hồ sơ

| Hồ sơ | Kỳ vọng | Hệ thống | Đúng | Trạng thái | Buổi đạt RB | Bài phù hợp | Hoàn thành (mô phỏng) | Vi phạm chính |
|---|---|---|---|---|---|---|---|---|
| h01_sedentary_45 | maintain | maintain (maintain) | ✓ | normal | 3/3 | 12/12 | 66.7% | - |
| h02_beginner_regular | increase | increase (increase) | ✓ | ready | 3/3 | 9/9 | 100.0% | - |
| h03_intermediate_no_google | increase | increase (increase) | ✓ | ready | 4/4 | 20/20 | 87.5% | - |
| h04_above_who_max | decrease | decrease (reduce_intensity) | ✓ | normal | 5/5 | 28/28 | 85.0% | - |
| h05_two_skips | maintain | maintain (maintain) | ✓ | normal | 4/4 | 14/14 | 56.3% | - |
| h06_overreached | rest | rest (rest) | ✓ | overreached | 3/3 | 12/12 | 85.0% | - |
| h07_high_rpe_recovered | decrease | decrease (reduce_intensity) | ✓ | normal | 3/3 | 9/9 | 75.0% | - |
| h08_low_sleep_avg | decrease | decrease (reduce_intensity) | ✓ | normal | 3/3 | 9/9 | 91.7% | - |
| h09_very_short_night | decrease | decrease (reduce_intensity) | ✓ | normal | 4/4 | 20/20 | 75.0% | - |
| h10_busy_day | decrease | decrease (reduce_intensity) | ✓ | ready | 3/3 | 12/12 | 75.0% | - |
| h11_return_18_days | decrease | decrease (reduce_intensity) | ✓ | ready | 3/3 | 6/6 | 75.0% | - |
| h12_older_72 | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/9 | 83.3% | - |
| h13_teen_active | increase | increase (increase) | ✓ | ready | 3/3 | 9/9 | 66.7% | - |
| h14_low_back_pain | maintain | maintain (maintain) | ✓ | ready | 4/4 | 15/15 | 75.0% | - |
| h15_obese_110 | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/9 | 75.0% | - |
| h16_hypertension_60 | maintain | maintain (maintain) | ✓ | ready | 3/3 | 8/8 | 100.0% | - |
| h17_knee_dumbbell_25 | maintain | maintain (maintain) | ✓ | ready | 4/4 | 8/8 | 100.0% | - |
| h18_bodyweight_40 | increase | increase (increase) | ✓ | ready | 4/4 | 12/12 | 87.5% | - |

## Vi phạm ràng buộc theo loại (tuần hiện tại)

| Loại | Số buổi |
|---|---|

## Bài không phù hợp theo luật

| Luật | Số bài trượt |
|---|---|

## Mẫu chấm tay

Đã xuất 30 bài ngẫu nhiên (có seed) ra `docs/bao-cao/ket-qua/10_adaptive_manual_review_holdout.csv`. Người chấm điền cột `human_ok` (1 = phù hợp, 0 = không) rồi chạy lại script để có mức trùng khớp và Cohen's kappa. Chưa có số liệu chấm tay.

## Phương pháp

- **Chạy thật, DB giả.** Script gọi đúng các service của API (`computeTrainingState`, `generateAdaptiveWorkoutPlan`, `rankExercises`, `adaptPlan`). Chỉ thay các truy vấn Mongoose bằng dữ liệu trong bộ nhớ: bài tập từ snapshot, lịch sử tập và Google Health dựng từ hồ sơ.
- **Mốc thời gian.** Kế hoạch tuần sinh sáng thứ Hai 09/11/2026, đánh dấu các ngày đã tập hoặc bỏ theo hồ sơ, rồi điều chỉnh lúc 19:00 thứ Tư 11/11/2026. Quyết định là action của buổi tập kế tiếp.
- **Ánh xạ quyết định.** increase = increase, maintain = maintain, decrease = reduce_intensity, deload = light_session, rest = rest.
- **Ràng buộc (bài).** Thiết bị nằm trong danh sách người dùng có (cộng bodyweight và thảm), nhóm cơ chính không thuộc nhóm phải tránh, `avoidFor` không trùng giới hạn của người dùng, không có bài va đập cao khi hồ sơ cấm.
- **Ràng buộc (buổi).** Mọi bài đạt, tổng phút không vượt giới hạn, cường độ không vượt mức tối đa, và buổi không nằm ngoài số ngày tối đa mỗi tuần.
- **Bài phù hợp (luật).** Độ khó không cao hơn level người dùng; loại bài hợp mục tiêu (giảm cân: compound, cardio; tăng cơ: compound, isolation; duy trì: compound, isolation, cardio, mobility); không chống chỉ định. Luật này viết riêng, không dùng trọng số chấm điểm của hệ thống.
- **Hoàn thành (mô phỏng).** 4 tuần. Mỗi buổi được điều chỉnh vào sáng hôm đó, người dùng giả lập tập với xác suất `adherence` của hồ sơ. Nếu buổi dài hơn giới hạn phút thì xác suất nhân thêm (giới hạn / thời lượng), đây là giả định. Buổi đã tập được đưa vào lịch sử cho tuần sau. **Đây là số mô phỏng, không phải dữ liệu người dùng thật.**
- **Độ trễ.** Mỗi hồ sơ 50 lần, đo bằng `performance.now()`. "Ra quyết định" gồm tính trạng thái tập luyện và chọn action. "Sinh plan" gồm sinh tuần, chấm điểm bài và điều chỉnh. Vì không có DB, số này là thời gian xử lý thuần; trên server thật cần cộng thêm vài truy vấn MongoDB.


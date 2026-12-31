# Đánh giá Adaptive Workout trên 18 hồ sơ (adaptive_profiles_test2.json)

Sinh bởi `backend/scripts/eval_adaptive_workout.js` lúc 2026-12-31T17:00:49.834Z. Kho bài tập: snapshot 1088 bài (2026-12-25T04:30:32.665Z). Không dùng MongoDB, Math.random có seed nên chạy lại cho cùng kết quả.

## Tóm tắt

| Chỉ số | Kết quả | Ghi chú |
|---|---|---|
| Tỷ lệ đáp ứng ràng buộc (buổi) | 100.0% (67/67) | Tuần hiện tại sau điều chỉnh |
| Tỷ lệ đáp ứng ràng buộc (bài) | 100.0% (267/267) | Thiết bị, nhóm cơ tránh, chống chỉ định, va đập |
| Tỷ lệ bài phù hợp | 98.9% (264/267) | Đúng level, hợp mục tiêu, không chống chỉ định (luật) |
| Tỷ lệ điều chỉnh đúng (chính xác) | 94.4% (17/18) | Trùng đúng expectedDecision |
| Tỷ lệ điều chỉnh đúng hướng | 100.0% (18/18) | Tăng / giữ / giảm tải (decrease, deload, rest cùng là giảm tải) |
| Tỷ lệ hoàn thành (**mô phỏng**) | 80.4% (222/276) | 4 tuần, người dùng giả lập |
| Ra quyết định p50 / p95 | 3.43 / 5.82 ms | 50 lần × 18 hồ sơ |
| Sinh plan + điều chỉnh p50 / p95 | 15.41 / 23.64 ms | Không gồm thời gian truy vấn DB |

Trong 4 tuần mô phỏng, tỷ lệ đáp ứng ràng buộc theo buổi là 92.0% (254/276) và theo bài là 99.7%.

## Theo hồ sơ

| Hồ sơ | Kỳ vọng | Hệ thống | Đúng | Trạng thái | Buổi đạt RB | Bài phù hợp | Hoàn thành (mô phỏng) | Vi phạm chính |
|---|---|---|---|---|---|---|---|---|
| v01_new_older | maintain | maintain (maintain) | ✓ | normal | 3/3 | 10/10 | 66.7% | - |
| v02_beginner_gain | increase | increase (increase) | ✓ | ready | 3/3 | 9/9 | 91.7% | - |
| v03_adv_5x_rpe6 | increase | increase (increase) | ✓ | ready | 5/5 | 18/18 | 85.0% | - |
| v04_adv_5x_perf6 | maintain | maintain (maintain) | ✓ | normal | 5/5 | 27/27 | 75.0% | - |
| v05_int_perf7_rpe7 | maintain | maintain (maintain) | ✓ | normal | 4/4 | 20/20 | 75.0% | - |
| v06_ready_but_older | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/9 | 91.7% | - |
| v07_skip_two_good | maintain | maintain (maintain) | ✓ | ready | 4/4 | 10/10 | 50.0% | - |
| v08_overreach | rest | rest (rest) | ✓ | overreached | 3/3 | 15/15 | 80.0% | - |
| v09_rpe_high_3 | decrease | deload (light_session) | ✗ | tired | 4/4 | 17/19 | 75.0% | - |
| v10_short_night_3h | decrease | decrease (reduce_intensity) | ✓ | normal | 4/4 | 13/13 | 93.8% | - |
| v11_sleep_5h30_avg | decrease | decrease (reduce_intensity) | ✓ | normal | 3/3 | 9/9 | 83.3% | - |
| v12_marathon_day | decrease | decrease (reduce_intensity) | ✓ | ready | 5/5 | 29/29 | 95.0% | - |
| v13_back_after_30 | decrease | decrease (reduce_intensity) | ✓ | ready | 4/4 | 20/20 | 68.8% | - |
| v14_teen_15 | increase | increase (increase) | ✓ | ready | 3/3 | 12/12 | 91.7% | - |
| v15_shoulder_db | maintain | maintain (maintain) | ✓ | ready | 4/4 | 12/12 | 81.3% | - |
| v16_back_bodyweight | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/9 | 83.3% | - |
| v17_obese_htn | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/10 | 66.7% | - |
| v18_kettlebell_45 | increase | increase (increase) | ✓ | ready | 4/4 | 16/16 | 93.8% | - |

## Vi phạm ràng buộc theo loại (tuần hiện tại)

| Loại | Số buổi |
|---|---|

## Bài không phù hợp theo luật

| Luật | Số bài trượt |
|---|---|
| goal | 2 |
| level | 1 |

## Mẫu chấm tay

Đã xuất 30 bài ngẫu nhiên (có seed) ra `docs/bao-cao/ket-qua/10_adaptive_manual_review_test2_sau_sua.csv`. Người chấm điền cột `human_ok` (1 = phù hợp, 0 = không) rồi chạy lại script để có mức trùng khớp và Cohen's kappa. Chưa có số liệu chấm tay.

## Phương pháp

- **Chạy thật, DB giả.** Script gọi đúng các service của API (`computeTrainingState`, `generateAdaptiveWorkoutPlan`, `rankExercises`, `adaptPlan`). Chỉ thay các truy vấn Mongoose bằng dữ liệu trong bộ nhớ: bài tập từ snapshot, lịch sử tập và Google Health dựng từ hồ sơ.
- **Mốc thời gian.** Kế hoạch tuần sinh sáng thứ Hai 09/11/2026, đánh dấu các ngày đã tập hoặc bỏ theo hồ sơ, rồi điều chỉnh lúc 19:00 thứ Tư 11/11/2026. Quyết định là action của buổi tập kế tiếp.
- **Ánh xạ quyết định.** increase = increase, maintain = maintain, decrease = reduce_intensity, deload = light_session, rest = rest.
- **Ràng buộc (bài).** Thiết bị nằm trong danh sách người dùng có (cộng bodyweight và thảm); bài có `equipment` rỗng thì suy dụng cụ từ tên bài (máy, xà, vòng treo, thanh đòn...). Nhóm cơ chính không thuộc nhóm phải tránh, `avoidFor` và tên bài không trùng danh sách tránh của giới hạn (vd đau vai tránh Good Mornings), không có bài va đập cao hay cử tạ bật nổ (clean, snatch, jerk...) khi hồ sơ cấm. Bộ suy dụng cụ và nhận diện bài bật nổ dùng chung module `services/exerciseRequirements.js` với hệ thống.
- **Ràng buộc (buổi).** Mọi bài đạt, tổng phút không vượt giới hạn, cường độ không vượt mức tối đa, và buổi không nằm ngoài số ngày tối đa mỗi tuần.
- **Bài phù hợp (luật).** Độ khó không cao hơn level người dùng, người mới tập không nhận cử tạ bật nổ; loại bài hợp mục tiêu (giảm cân: compound, cardio; tăng cơ: compound, isolation; duy trì: compound, isolation, cardio, mobility); không chống chỉ định. Luật này viết riêng, không dùng trọng số chấm điểm của hệ thống.
- **Hoàn thành (mô phỏng).** 4 tuần. Mỗi buổi được điều chỉnh vào sáng hôm đó, người dùng giả lập tập với xác suất `adherence` của hồ sơ. Nếu buổi dài hơn giới hạn phút thì xác suất nhân thêm (giới hạn / thời lượng), đây là giả định. Buổi đã tập được đưa vào lịch sử cho tuần sau. **Đây là số mô phỏng, không phải dữ liệu người dùng thật.**
- **Độ trễ.** Mỗi hồ sơ 50 lần, đo bằng `performance.now()`. "Ra quyết định" gồm tính trạng thái tập luyện và chọn action. "Sinh plan" gồm sinh tuần, chấm điểm bài và điều chỉnh. Vì không có DB, số này là thời gian xử lý thuần; trên server thật cần cộng thêm vài truy vấn MongoDB.


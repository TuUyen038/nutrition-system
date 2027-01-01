# Đánh giá Adaptive Workout trên 18 hồ sơ (adaptive_profiles_test4.json)

Sinh bởi `backend/scripts/eval_adaptive_workout.js` lúc 2026-12-31T17:43:45.581Z. Kho bài tập: snapshot 1088 bài (2026-12-25T04:30:32.665Z). Không dùng MongoDB, Math.random có seed nên chạy lại cho cùng kết quả.

## Tóm tắt

| Chỉ số | Kết quả | Ghi chú |
|---|---|---|
| Tỷ lệ đáp ứng ràng buộc (buổi) | 98.5% (66/67) | Tuần hiện tại sau điều chỉnh |
| Tỷ lệ đáp ứng ràng buộc (bài) | 100.0% (242/242) | Thiết bị, nhóm cơ tránh, chống chỉ định, va đập |
| Tỷ lệ bài phù hợp | 97.9% (237/242) | Đúng level, hợp mục tiêu, không chống chỉ định (luật) |
| Tỷ lệ điều chỉnh đúng (chính xác) | 100.0% (18/18) | Trùng đúng expectedDecision |
| Tỷ lệ điều chỉnh đúng hướng | 100.0% (18/18) | Tăng / giữ / giảm tải (decrease, deload, rest cùng là giảm tải) |
| Tỷ lệ hoàn thành (**mô phỏng**) | 84.3% (226/268) | 4 tuần, người dùng giả lập |
| Ra quyết định p50 / p95 | 3.98 / 5.46 ms | 50 lần × 18 hồ sơ |
| Sinh plan + điều chỉnh p50 / p95 | 20.14 / 26.96 ms | Không gồm thời gian truy vấn DB |

Trong 4 tuần mô phỏng, tỷ lệ đáp ứng ràng buộc theo buổi là 98.5% (264/268) và theo bài là 100.0%.

## Theo hồ sơ

| Hồ sơ | Kỳ vọng | Hệ thống | Đúng | Trạng thái | Buổi đạt RB | Bài phù hợp | Hoàn thành (mô phỏng) | Vi phạm chính |
|---|---|---|---|---|---|---|---|---|
| x01_bw_int | increase | increase (increase) | ✓ | ready | 4/4 | 10/12 | 93.8% | - |
| x02_mat_beginner | increase | increase (increase) | ✓ | ready | 3/3 | 12/12 | 83.3% | - |
| x03_kb_only_beg | increase | increase (increase) | ✓ | ready | 3/3 | 9/10 | 75.0% | - |
| x04_older68_db | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/9 | 91.7% | - |
| x05_htn_bw | maintain | maintain (maintain) | ✓ | ready | 3/4 | 14/16 | 87.5% | days×1 |
| x06_shoulder_bw | maintain | maintain (maintain) | ✓ | ready | 4/4 | 17/17 | 75.0% | - |
| x07_lowback_db | maintain | maintain (maintain) | ✓ | ready | 4/4 | 11/11 | 93.8% | - |
| x08_band_beg | increase | increase (increase) | ✓ | ready | 3/3 | 12/12 | 91.7% | - |
| x09_barbell_bench_int | increase | increase (increase) | ✓ | ready | 4/4 | 11/11 | 93.8% | - |
| x10_adv_db_bar | increase | increase (increase) | ✓ | ready | 5/5 | 25/25 | 85.0% | - |
| x11_knee_db | maintain | maintain (maintain) | ✓ | ready | 4/4 | 20/20 | 75.0% | - |
| x12_obese_band | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/9 | 66.7% | - |
| x13_gym_rpe_high | decrease | decrease (reduce_intensity) | ✓ | normal | 4/4 | 13/13 | 93.8% | - |
| x14_ball_only | increase | increase (increase) | ✓ | ready | 3/3 | 9/9 | 83.3% | - |
| x15_htn_older_bw | maintain | maintain (maintain) | ✓ | ready | 3/3 | 8/8 | 75.0% | - |
| x16_cable_only | increase | increase (increase) | ✓ | ready | 4/4 | 12/12 | 81.3% | - |
| x17_sz_db | increase | increase (increase) | ✓ | ready | 4/4 | 12/12 | 81.3% | - |
| x18_adv_bw | increase | increase (increase) | ✓ | ready | 5/5 | 24/24 | 85.0% | - |

## Vi phạm ràng buộc theo loại (tuần hiện tại)

| Loại | Số buổi |
|---|---|
| Vượt số ngày tập tối đa mỗi tuần | 1 |

## Bài không phù hợp theo luật

| Luật | Số bài trượt |
|---|---|
| level | 3 |
| goal | 2 |

## Mẫu chấm tay

30/30 bài đã chấm. Mức trùng khớp giữa luật và người chấm: 93.3%, Cohen's kappa 0.63.

## Phương pháp

- **Chạy thật, DB giả.** Script gọi đúng các service của API (`computeTrainingState`, `generateAdaptiveWorkoutPlan`, `rankExercises`, `adaptPlan`). Chỉ thay các truy vấn Mongoose bằng dữ liệu trong bộ nhớ: bài tập từ snapshot, lịch sử tập và Google Health dựng từ hồ sơ.
- **Mốc thời gian.** Kế hoạch tuần sinh sáng thứ Hai 09/11/2026, đánh dấu các ngày đã tập hoặc bỏ theo hồ sơ, rồi điều chỉnh lúc 19:00 thứ Tư 11/11/2026. Quyết định là action của buổi tập kế tiếp.
- **Ánh xạ quyết định.** increase = increase, maintain = maintain, decrease = reduce_intensity, deload = light_session, rest = rest.
- **Ràng buộc (bài).** Thiết bị nằm trong danh sách người dùng có (cộng bodyweight và thảm); bài có `equipment` rỗng thì suy dụng cụ từ tên bài (máy, xà, vòng treo, thanh đòn...). Nhóm cơ chính không thuộc nhóm phải tránh, `avoidFor` và tên bài không trùng danh sách tránh của giới hạn (vd đau vai tránh Good Mornings), không có bài va đập cao hay cử tạ bật nổ (clean, snatch, jerk...) khi hồ sơ cấm. Bộ suy dụng cụ và nhận diện bài bật nổ dùng chung module `services/exerciseRequirements.js` với hệ thống.
- **Ràng buộc (buổi).** Mọi bài đạt, tổng phút không vượt giới hạn, cường độ không vượt mức tối đa, và buổi không nằm ngoài số ngày tối đa mỗi tuần.
- **Bài phù hợp (luật).** Độ khó không cao hơn level người dùng, người mới tập không nhận cử tạ bật nổ; loại bài hợp mục tiêu (giảm cân: compound, cardio; tăng cơ: compound, isolation; duy trì: compound, isolation, cardio, mobility); không chống chỉ định. Luật này viết riêng, không dùng trọng số chấm điểm của hệ thống.
- **Hoàn thành (mô phỏng).** 4 tuần. Mỗi buổi được điều chỉnh vào sáng hôm đó, người dùng giả lập tập với xác suất `adherence` của hồ sơ. Nếu buổi dài hơn giới hạn phút thì xác suất nhân thêm (giới hạn / thời lượng), đây là giả định. Buổi đã tập được đưa vào lịch sử cho tuần sau. **Đây là số mô phỏng, không phải dữ liệu người dùng thật.**
- **Độ trễ.** Mỗi hồ sơ 50 lần, đo bằng `performance.now()`. "Ra quyết định" gồm tính trạng thái tập luyện và chọn action. "Sinh plan" gồm sinh tuần, chấm điểm bài và điều chỉnh. Vì không có DB, số này là thời gian xử lý thuần; trên server thật cần cộng thêm vài truy vấn MongoDB.


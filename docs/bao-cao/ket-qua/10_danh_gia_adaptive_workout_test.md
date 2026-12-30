# Đánh giá Adaptive Workout trên 18 hồ sơ (adaptive_profiles_test.json)

Sinh bởi `backend/scripts/eval_adaptive_workout.js` lúc 2026-12-29T11:24:39.843Z. Kho bài tập: snapshot 1088 bài (2026-12-25T04:30:32.665Z). Không dùng MongoDB, Math.random có seed nên chạy lại cho cùng kết quả.

## Tóm tắt

| Chỉ số | Kết quả | Ghi chú |
|---|---|---|
| Tỷ lệ đáp ứng ràng buộc (buổi) | 100.0% (64/64) | Tuần hiện tại sau điều chỉnh |
| Tỷ lệ đáp ứng ràng buộc (bài) | 100.0% (254/254) | Thiết bị, nhóm cơ tránh, chống chỉ định, va đập |
| Tỷ lệ bài phù hợp | 99.6% (253/254) | Đúng level, hợp mục tiêu, không chống chỉ định (luật) |
| Tỷ lệ điều chỉnh đúng (chính xác) | 88.9% (16/18) | Trùng đúng expectedDecision |
| Tỷ lệ điều chỉnh đúng hướng | 100.0% (18/18) | Tăng / giữ / giảm tải (decrease, deload, rest cùng là giảm tải) |
| Tỷ lệ hoàn thành (**mô phỏng**) | 80.6% (216/268) | 4 tuần, người dùng giả lập |
| Ra quyết định p50 / p95 | 3.58 / 5.69 ms | 50 lần × 18 hồ sơ |
| Sinh plan + điều chỉnh p50 / p95 | 14.89 / 23.37 ms | Không gồm thời gian truy vấn DB |

Trong 4 tuần mô phỏng, tỷ lệ đáp ứng ràng buộc theo buổi là 92.9% (249/268) và theo bài là 100.0%.

## Theo hồ sơ

| Hồ sơ | Kỳ vọng | Hệ thống | Đúng | Trạng thái | Buổi đạt RB | Bài phù hợp | Hoàn thành (mô phỏng) | Vi phạm chính |
|---|---|---|---|---|---|---|---|---|
| t01_new_teen | maintain | maintain (maintain) | ✓ | normal | 3/3 | 12/12 | 83.3% | - |
| t02_steady_woman_50 | increase | increase (increase) | ✓ | ready | 3/3 | 12/12 | 75.0% | - |
| t03_adv_no_google | increase | increase (increase) | ✓ | normal | 5/5 | 18/18 | 95.0% | - |
| t04_skip_one | maintain | maintain (maintain) | ✓ | normal | 3/3 | 12/12 | 58.3% | - |
| t05_overload_sleep | rest | rest (rest) | ✓ | overreached | 2/2 | 6/6 | 93.8% | - |
| t06_rpe_spike | decrease | deload (light_session) | ✗ | tired | 3/3 | 12/12 | 93.8% | - |
| t07_short_night | decrease | decrease (reduce_intensity) | ✓ | normal | 3/3 | 9/9 | 75.0% | - |
| t08_avg_sleep_5h | decrease | decrease (reduce_intensity) | ✓ | normal | 4/4 | 20/20 | 75.0% | - |
| t09_steps_today | decrease | decrease (reduce_intensity) | ✓ | ready | 4/4 | 18/18 | 68.8% | - |
| t10_return_21 | decrease | decrease (reduce_intensity) | ✓ | ready | 4/4 | 16/16 | 75.0% | - |
| t11_older_68 | maintain | maintain (maintain) | ✓ | ready | 3/3 | 9/9 | 91.7% | - |
| t12_teen_athlete | increase | increase (increase) | ✓ | ready | 4/4 | 14/14 | 81.3% | - |
| t13_shoulder | maintain | maintain (maintain) | ✓ | ready | 4/4 | 11/11 | 62.5% | - |
| t14_knee_obese | maintain | maintain (maintain) | ✓ | ready | 3/3 | 10/11 | 58.3% | - |
| t15_hypertension_young | maintain | maintain (maintain) | ✓ | ready | 4/4 | 20/20 | 93.8% | - |
| t16_bands_30 | increase | increase (increase) | ✓ | ready | 3/3 | 9/9 | 100.0% | - |
| t17_tired_moderate | decrease | deload (light_session) | ✗ | tired | 4/4 | 17/17 | 68.8% | - |
| t18_busy_but_ready | decrease | decrease (reduce_intensity) | ✓ | ready | 5/5 | 28/28 | 90.0% | - |

## Vi phạm ràng buộc theo loại (tuần hiện tại)

| Loại | Số buổi |
|---|---|

## Bài không phù hợp theo luật

| Luật | Số bài trượt |
|---|---|
| level | 1 |

## Mẫu chấm tay

Đã xuất 30 bài ngẫu nhiên (có seed) ra `docs/bao-cao/ket-qua/10_adaptive_manual_review_test.csv`. Người chấm điền cột `human_ok` (1 = phù hợp, 0 = không) rồi chạy lại script để có mức trùng khớp và Cohen's kappa. Chưa có số liệu chấm tay.

## Phương pháp

- **Chạy thật, DB giả.** Script gọi đúng các service của API (`computeTrainingState`, `generateAdaptiveWorkoutPlan`, `rankExercises`, `adaptPlan`). Chỉ thay các truy vấn Mongoose bằng dữ liệu trong bộ nhớ: bài tập từ snapshot, lịch sử tập và Google Health dựng từ hồ sơ.
- **Mốc thời gian.** Kế hoạch tuần sinh sáng thứ Hai 09/11/2026, đánh dấu các ngày đã tập hoặc bỏ theo hồ sơ, rồi điều chỉnh lúc 19:00 thứ Tư 11/11/2026. Quyết định là action của buổi tập kế tiếp.
- **Ánh xạ quyết định.** increase = increase, maintain = maintain, decrease = reduce_intensity, deload = light_session, rest = rest.
- **Ràng buộc (bài).** Thiết bị nằm trong danh sách người dùng có (cộng bodyweight và thảm), nhóm cơ chính không thuộc nhóm phải tránh, `avoidFor` không trùng giới hạn của người dùng, không có bài va đập cao khi hồ sơ cấm.
- **Ràng buộc (buổi).** Mọi bài đạt, tổng phút không vượt giới hạn, cường độ không vượt mức tối đa, và buổi không nằm ngoài số ngày tối đa mỗi tuần.
- **Bài phù hợp (luật).** Độ khó không cao hơn level người dùng; loại bài hợp mục tiêu (giảm cân: compound, cardio; tăng cơ: compound, isolation; duy trì: compound, isolation, cardio, mobility); không chống chỉ định. Luật này viết riêng, không dùng trọng số chấm điểm của hệ thống.
- **Hoàn thành (mô phỏng).** 4 tuần. Mỗi buổi được điều chỉnh vào sáng hôm đó, người dùng giả lập tập với xác suất `adherence` của hồ sơ. Nếu buổi dài hơn giới hạn phút thì xác suất nhân thêm (giới hạn / thời lượng), đây là giả định. Buổi đã tập được đưa vào lịch sử cho tuần sau. **Đây là số mô phỏng, không phải dữ liệu người dùng thật.**
- **Độ trễ.** Mỗi hồ sơ 50 lần, đo bằng `performance.now()`. "Ra quyết định" gồm tính trạng thái tập luyện và chọn action. "Sinh plan" gồm sinh tuần, chấm điểm bài và điều chỉnh. Vì không có DB, số này là thời gian xử lý thuần; trên server thật cần cộng thêm vài truy vấn MongoDB.


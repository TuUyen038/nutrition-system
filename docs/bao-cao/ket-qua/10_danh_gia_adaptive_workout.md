# Đánh giá Adaptive Workout trên 18 hồ sơ

Sinh bởi `backend/scripts/eval_adaptive_workout.js` lúc 2026-12-25T04:36:46.214Z. Kho bài tập: snapshot 1088 bài (2026-12-25T04:30:32.665Z). Không dùng MongoDB, Math.random có seed nên chạy lại cho cùng kết quả.

## Tóm tắt

| Chỉ số | Kết quả | Ghi chú |
|---|---|---|
| Tỷ lệ đáp ứng ràng buộc (buổi) | 62.1% (36/58) | Tuần hiện tại sau điều chỉnh |
| Tỷ lệ đáp ứng ràng buộc (bài) | 98.1% (205/209) | Thiết bị, nhóm cơ tránh, chống chỉ định, va đập |
| Tỷ lệ bài phù hợp | 98.1% (205/209) | Đúng level, hợp mục tiêu, không chống chỉ định (luật) |
| Tỷ lệ điều chỉnh đúng | 50.0% (9/18) | So với expectedDecision |
| Tỷ lệ hoàn thành (**mô phỏng**) | 79.8% (198/248) | 4 tuần, người dùng giả lập |
| Ra quyết định p50 / p95 | 3.07 / 5.37 ms | 50 lần × 18 hồ sơ |
| Sinh plan + điều chỉnh p50 / p95 | 13.49 / 23.31 ms | Không gồm thời gian truy vấn DB |

Trong 4 tuần mô phỏng, tỷ lệ đáp ứng ràng buộc theo buổi là 69.4% (172/248) và theo bài là 97.8%.

## Theo hồ sơ

| Hồ sơ | Kỳ vọng | Hệ thống | Đúng | Trạng thái | Buổi đạt RB | Bài phù hợp | Hoàn thành (mô phỏng) | Vi phạm chính |
|---|---|---|---|---|---|---|---|---|
| p01_new_beginner | maintain | maintain (maintain) | ✓ | normal | 3/3 | 12/12 | 58.3% | - |
| p02_regular_google | increase | increase (increase) | ✓ | ready | 3/3 | 9/9 | 91.7% | - |
| p03_regular_no_google | increase | increase (increase) | ✓ | ready | 3/3 | 7/7 | 83.3% | - |
| p04_strong_intermediate | increase | increase (increase) | ✓ | ready | 4/4 | 12/12 | 93.8% | - |
| p05_skipping | maintain | maintain (maintain) | ✓ | normal | 4/4 | 18/18 | 31.3% | - |
| p06_overreached | rest | rest (rest) | ✓ | overreached | 3/3 | 16/16 | 95.0% | - |
| p07_high_rpe_week | decrease | rest (rest) | ✗ | overreached | 2/2 | 6/6 | 81.3% | - |
| p08_poor_sleep_week | decrease | maintain (maintain) | ✗ | normal | 3/3 | 12/12 | 91.7% | - |
| p09_short_night | decrease | decrease (reduce_intensity) | ✓ | normal | 3/3 | 11/11 | 83.3% | - |
| p10_return_after_break | decrease | increase (increase) | ✗ | ready | 2/4 | 16/16 | 68.8% | intensity×2 |
| p11_older_adult | maintain | increase (increase) | ✗ | ready | 1/3 | 9/9 | 100.0% | intensity×2 |
| p12_teen | increase | maintain (maintain) | ✗ | ready | 3/3 | 12/12 | 91.7% | - |
| p13_obese | maintain | increase (increase) | ✗ | ready | 0/3 | 8/9 | 66.7% | exercise×1, intensity×2 |
| p14_chronic_hypertension | maintain | increase (increase) | ✗ | ready | 1/3 | 12/12 | 100.0% | intensity×2 |
| p15_knee_injury | maintain | increase (increase) | ✗ | ready | 1/4 | 14/16 | 93.8% | exercise×2, intensity×2 |
| p16_shoulder_injury | maintain | increase (increase) | ✗ | ready | 0/3 | 6/7 | 91.7% | exercise×1, intensity×2 |
| p17_dumbbell_only_30min | increase | increase (increase) | ✓ | ready | 0/4 | 13/13 | 62.5% | minutes×4 |
| p18_bodyweight_20min | increase | increase (increase) | ✓ | ready | 0/3 | 12/12 | 58.3% | minutes×3 |

## Vi phạm ràng buộc theo loại (tuần hiện tại)

| Loại | Số buổi |
|---|---|
| Vượt cường độ tối đa | 12 |
| Có bài vi phạm (thiết bị, nhóm cơ, chống chỉ định, va đập) | 4 |
| Vượt số phút tối đa mỗi buổi | 7 |

## Bài không phù hợp theo luật

| Luật | Số bài trượt |
|---|---|
| safe | 4 |

## Mẫu chấm tay

Đã xuất 30 bài ngẫu nhiên (có seed) ra `docs/bao-cao/ket-qua/10_adaptive_manual_review.csv`. Người chấm điền cột `human_ok` (1 = phù hợp, 0 = không) rồi chạy lại script để có mức trùng khớp và Cohen's kappa. Chưa có số liệu chấm tay.

## Phương pháp

- **Chạy thật, DB giả.** Script gọi đúng các service của API (`computeTrainingState`, `generateAdaptiveWorkoutPlan`, `rankExercises`, `adaptPlan`). Chỉ thay các truy vấn Mongoose bằng dữ liệu trong bộ nhớ: bài tập từ snapshot, lịch sử tập và Google Health dựng từ hồ sơ.
- **Mốc thời gian.** Kế hoạch tuần sinh sáng thứ Hai 09/11/2026, đánh dấu các ngày đã tập hoặc bỏ theo hồ sơ, rồi điều chỉnh lúc 19:00 thứ Tư 11/11/2026. Quyết định là action của buổi tập kế tiếp.
- **Ánh xạ quyết định.** increase = increase, maintain = maintain, decrease = reduce_intensity, deload = light_session, rest = rest.
- **Ràng buộc (bài).** Thiết bị nằm trong danh sách người dùng có (cộng bodyweight và thảm), nhóm cơ chính không thuộc nhóm phải tránh, `avoidFor` không trùng giới hạn của người dùng, không có bài va đập cao khi hồ sơ cấm.
- **Ràng buộc (buổi).** Mọi bài đạt, tổng phút không vượt giới hạn, cường độ không vượt mức tối đa, và buổi không nằm ngoài số ngày tối đa mỗi tuần.
- **Bài phù hợp (luật).** Độ khó không cao hơn level người dùng; loại bài hợp mục tiêu (giảm cân: compound, cardio; tăng cơ: compound, isolation; duy trì: compound, isolation, cardio, mobility); không chống chỉ định. Luật này viết riêng, không dùng trọng số chấm điểm của hệ thống.
- **Hoàn thành (mô phỏng).** 4 tuần. Mỗi buổi được điều chỉnh vào sáng hôm đó, người dùng giả lập tập với xác suất `adherence` của hồ sơ. Nếu buổi dài hơn giới hạn phút thì xác suất nhân thêm (giới hạn / thời lượng), đây là giả định. Buổi đã tập được đưa vào lịch sử cho tuần sau. **Đây là số mô phỏng, không phải dữ liệu người dùng thật.**
- **Độ trễ.** Mỗi hồ sơ 50 lần, đo bằng `performance.now()`. "Ra quyết định" gồm tính trạng thái tập luyện và chọn action. "Sinh plan" gồm sinh tuần, chấm điểm bài và điều chỉnh. Vì không có DB, số này là thời gian xử lý thuần; trên server thật cần cộng thêm vài truy vấn MongoDB.


# Hướng dẫn chạy các phần đánh giá bổ sung (theo nhận xét của cô, 29/12/2026)

Chạy theo đúng thứ tự. Lệnh Python chạy trong `ai-service/`, lệnh Node chạy trong `backend/`.
Kết quả đều nằm trong `ai-service/data/eval/results/` hoặc `docs/bao-cao/ket-qua/`.

## 1. Chốt số liệu kho tri thức và độ trễ (khoảng 3 phút)

```bash
cd ai-service
venv/bin/python scripts/kb_stats.py --save                 # -> results/kb_stats_nutrition_kb_v2.md
venv/bin/python scripts/bench_retrieval_latency.py --name bge_m3   # -> results/retrieval_latency_bge_m3.md
```

Đọc trên máy local ngày 29/12: collection `nutrition_kb_v2` có **52 tài liệu, 2.777 chunk** (39 tiếng Anh, 13 tiếng Việt; 32 tài liệu NIH ODS).
Dùng đúng số này khi viết báo cáo và trả lời hội đồng, đừng dùng "62 tài liệu, hơn 3.000 chunk".
Nếu Render dùng kho khác, mở `<AI_SERVICE_URL>/health` để xem số chunk.

## 2. So sánh multilingual-e5-base và bge-m3 (lần đầu khoảng 15–30 phút, tải e5 ~1 GB)

```bash
venv/bin/python scripts/compare_embed_models.py            # -> results/embed_compare.md
```

Script tự nạp kho cho e5 vào collection riêng `kb_e5_base` (collection của chatbot giữ nguyên), chạy 138 câu cho cả hai model
và đo độ trễ. Bảng tách riêng câu chéo Việt–Anh (97 câu hỏi tiếng Việt có đáp án trong tài liệu tiếng Anh).

## 3. LLM chấm 138 câu, thang 1–5

```bash
cp data/eval/ragas_qa.jsonl data/eval/answer_quality_refs.jsonl
venv/bin/python scripts/draft_ragas_refs.py --resume --out data/eval/answer_quality_refs.jsonl \
    --skipped-out data/eval/answer_quality_refs_skipped.jsonl   # soạn nháp đáp án chuẩn cho 66 câu còn thiếu (Ollama)
```

Rà các câu `"reference_status": "draft"` trong `answer_quality_refs.jsonl`, sửa nếu sai rồi đổi thành `"reviewed"`
(gửi file cho Claude để rà cùng cũng được). Sau đó:

```bash
venv/bin/python scripts/eval_answer_quality.py --limit 5 --name thu --allow-missing-refs   # chạy thử
venv/bin/python scripts/eval_answer_quality.py --name aq_v1 --runs 2                      # chạy thật (Gemini trả lời + Gemini chấm)
```

Lần chạy thật gọi Gemini khoảng 138 lượt trả lời (thêm vài lượt kiểm tra bằng chứng) và 2 x 126 lượt chấm.
Nếu hết quota (lỗi 429 / RESOURCE_EXHAUSTED) script tự dừng và giữ phần đã làm (câu trả lời và điểm chấm được lưu dần).
Đợi quota hồi hoặc đổi `GEMINI_API_KEY` trong `ai-service/.env`, mở terminal mới rồi chạy lại **đúng lệnh cũ** để làm tiếp. Dùng nhiều key thì ghi rõ trong báo cáo là cùng model, khác key.

## 4. Chấm tay 30–50 câu (hai bạn chấm độc lập)

```bash
venv/bin/python scripts/manual_grading.py make --name aq_v1 --n 40 --graders uyen vy
```

Mỗi bạn mở `data/eval/cham_tay_1_5_<tên>.csv`, chấm theo `data/eval/huong_dan_cham_1_5.md` (không xem điểm của LLM trước).
Xong thì:

```bash
venv/bin/python scripts/manual_grading.py compare --name aq_v1 --graders uyen vy   # -> results/cham_tay_1_5_aq_v1.md
```

## 5. Adaptive Workout (đã chạy lại, chỉ cần duyệt)

Đã sửa hệ thống và chạy lại 18 hồ sơ ngày 29/12 (`docs/bao-cao/ket-qua/10_danh_gia_adaptive_workout.md`):

| Chỉ số | Trước | Sau | Mục tiêu |
|---|---|---|---|
| Đáp ứng ràng buộc (buổi) | 62,1% | 100% | ≥ 95% |
| Đáp ứng ràng buộc (bài) | 98,1% | 100% | |
| Bài phù hợp (theo luật) | 98,1% | 100% | ≥ 80% |
| Điều chỉnh đúng kịch bản | 50,0% (9/18) | 94,4% (17/18) | ≥ 80% |

Việc cần làm (cập nhật 30/12): mở `docs/bao-cao/ket-qua/10_adaptive_manual_review_test2.csv` (bộ v01–v18), điền cột `human_ok` (1 = phù hợp, 0 = không) cho 30 bài,
rồi chạy lại `node scripts/eval_adaptive_workout.js --profiles adaptive_profiles_test2.json --name test2` để có độ khớp giữa luật và người chấm.
Hồ sơ còn sai là p07 (kỳ vọng giảm cường độ, hệ thống cho nghỉ vì điểm sẵn sàng 3,4 dưới ngưỡng 3,5): an toàn hơn kỳ vọng, ghi vào hạn chế.

## 6. Thời gian phản hồi cả lượt chat và kiểm thử E2E (cần tài khoản thử nghiệm)

```bash
cd backend
export API_BASE_URL=https://nutrition-system-backend.onrender.com/api   # hoặc bỏ dòng này để dùng backend local
export E2E_EMAIL=<email tài khoản thử nghiệm>
read -s E2E_PASSWORD && export E2E_PASSWORD                             # gõ mật khẩu, không hiện lên màn hình
node scripts/e2e_api.js --name render              # -> docs/bao-cao/ket-qua/12_e2e_api_render.md
node scripts/bench_chat_latency.js --name render   # -> docs/bao-cao/ket-qua/11_do_tre_chatbot_render.md
```

Sau đó chạy checklist trên điện thoại: `docs/bao-cao/checklist_e2e_mobile.md` (quay màn hình làm minh chứng).

## Thay đổi code trong đợt này

- `ai-service`: mặc định đổi sang `BAAI/bge-m3` và router `lr` (khớp `.env` đang chạy); thêm 6 script đánh giá ở trên và hướng dẫn chấm.
- `backend`:
  - `services/workoutSafety.js` (mới) và `config/adaptiveWorkout.config.js` mục `safety`: người từ 65 tuổi và người có giới hạn sức khỏe (đau gối, đau vai, đau lưng dưới, béo phì, tăng huyết áp) không tự tăng lên cường độ mạnh, tránh bài va đập cao, tránh bài tác động chính vào vùng đau.
  - `adaptivePlan.service.js`: thêm 2 luật giảm cường độ (ngủ trung bình 7 ngày dưới 6 giờ; quay lại sau từ 14 ngày nghỉ) và dùng mức WHO theo nhóm tuổi (trẻ 5–17 tuổi không có mức trần 300 phút/tuần).
  - `models/User.js`: trường mới `maxSessionMinutes`; kế hoạch được cắt cho vừa thời gian này. App di động chưa có ô nhập trường này.
  - `trainingState.service.js`: trả thêm `daysSinceLastSession`.
  - Test mới `tests/workoutSafety.test.js` (6 test); cả 24 test backend đều đạt.
  - Fixture 18 hồ sơ có thêm `user.maxSessionMinutes` (bằng giới hạn phút trong ràng buộc).
- Lưu ý khi viết báo cáo: các luật mới được thêm sau khi xem hồ sơ nào sai, nên kết quả 94,4% có phần lạc quan. Nên viết thêm vài hồ sơ mới chưa dùng để sửa luật và chạy lại để kiểm chứng.

## Commit (ở thư mục gốc repo, nhánh evaluate-rag) — cập nhật 30/12

```bash
git add ai-service/app/config.py ai-service/.env.example ai-service/README.md ai-service/scripts/kb_stats.py \
        ai-service/scripts/bench_retrieval_latency.py ai-service/scripts/compare_embed_models.py \
        ai-service/scripts/eval_answer_quality.py ai-service/scripts/manual_grading.py ai-service/data/eval/huong_dan_cham_1_5.md
git commit -m "feat(eval): embedding comparison, KB stats, retrieval latency, LLM 1-5 grading, manual grading"

git add backend/services backend/config/adaptiveWorkout.config.js backend/models/User.js backend/tests/workoutSafety.test.js \
        backend/scripts/eval_adaptive_workout.js backend/scripts/fixtures/adaptive_profiles*.json \
        docs/bao-cao/ket-qua/10_*
git commit -m "feat(workout): safety caps, sleep/detraining/RPE rules, near-ready buffer, session time limit; 4 profile sets (held-out v01-v18: 94.4% exact, 100% direction)"

git add backend/scripts/lib_api_client.js backend/scripts/e2e_api.js backend/scripts/bench_chat_latency.js \
        docs/bao-cao/checklist_e2e_mobile.md docs/bao-cao/HUONG_DAN_CHAY_DANH_GIA.md
git commit -m "test(e2e): API end-to-end checks, chat latency benchmark, mobile checklist"
git status --short      # chỉ nên còn ai-service/data/eval/cham_tay_ragas.csv (file cũ của bạn)
git push origin evaluate-rag
```

## Bổ sung 29/12: bộ hồ sơ kiểm tra (held-out)

- Bộ `backend/scripts/fixtures/adaptive_profiles.json` (p01–p18) đã dùng để sửa luật, nên gọi là **bộ phát triển** (94,4%).
- Bộ mới `backend/scripts/fixtures/adaptive_profiles_holdout.json` (h01–h18) viết sau khi sửa luật; kết quả kỳ vọng chốt trước khi chạy và không sửa theo output. Đây là số chính để báo cáo.
- Chạy: `cd backend && node scripts/eval_adaptive_workout.js --profiles adaptive_profiles_holdout.json --name holdout` → `docs/bao-cao/ket-qua/10_danh_gia_adaptive_workout_holdout.md/.json`.
- Kết quả lần chạy đầu: ràng buộc buổi 100%, ràng buộc bài 100%, bài phù hợp 100%, điều chỉnh đúng **88,9% (16/18)**. Sai: h04 (kỳ vọng giữ, hệ thống giảm vì hôm nay vận động ≥60 phút), h07 (kỳ vọng giảm, hệ thống giữ vì RPE 8 của 3 buổi gần nhất bị pha loãng bởi lịch sử cũ).
- Không sửa luật theo h01–h18. Nếu sửa thêm, phải ghi rõ bộ này đã bị nhìn thấy, và cần một bộ mới khác để có số khách quan.

## Bổ sung 29/12 (lần 2): sửa luật p07/h07 và bộ kiểm tra thứ ba

- Sửa luật: điểm sẵn sàng dưới 3,5 mà không có dấu hiệu quá tải thật (mệt ≥ 8,5 và hồi phục ≤ 4) thì là "mệt" (buổi nhẹ), chỉ nghỉ khi dưới 2,5 (`trainingState.status.overreachedMaxReadiness`). Thêm luật RPE trung bình 3 ngày tập gần nhất ≥ 8 thì giảm 1 mức (`safety.highRecentRpe`), tính riêng nên không bị lịch sử cũ pha loãng.
- Sửa nhãn h04 maintain → decrease (nhãn cũ bỏ sót vận động trong ngày ≥ 60 phút). Sửa sau khi đã thấy kết quả, nên bộ h01–h18 cũng đã bị nhìn thấy.
- Bộ thứ ba `adaptive_profiles_test.json` (t01–t18): nhãn chốt trước khi chạy, chạy đúng một lần, không sửa gì theo kết quả. Lệnh: `node scripts/eval_adaptive_workout.js --profiles adaptive_profiles_test.json --name test`.

| Bộ | Vai trò | Điều chỉnh đúng |
|---|---|---|
| p01–p18 | phát triển (sửa luật theo bộ này) | 94,4% (17/18) |
| h01–h18 | kiểm tra lần 1, sau đó đã sửa luật và 1 nhãn | 88,9% lần đầu → 100% sau sửa (không khách quan) |
| t01–t18 | kiểm tra lần 2, chưa sửa gì | **83,3% (15/18)** chính xác, **94,4% (17/18)** đúng hướng; số chính để báo cáo |

- Báo cáo thêm chỉ số "đúng hướng" (tăng / giữ / giảm tải; decrease, deload, rest cùng là giảm tải) bên cạnh "chính xác". Chỉ số này được thêm sau khi xem kết quả bộ t, cần ghi rõ.
- t03 (điểm sẵn sàng 7,4, ngưỡng tăng 7,5): không hạ ngưỡng theo hồ sơ này. Ghi vào phần thảo luận là trường hợp sát ngưỡng; có thể thêm vùng đệm (ví dụ 7,3–7,5 tăng nhẹ khi hiệu suất ≥ 8) ở hướng phát triển, và nếu làm thì phải kiểm tra bằng bộ hồ sơ mới.

## Bổ sung 29/12 (lần 3): vùng đệm sát ngưỡng và bộ kiểm tra thứ tư

- Luật mới: trạng thái "bình thường" nhưng điểm sẵn sàng ≥ 7,3 (thiếu tối đa 0,2 so với 7,5), hiệu suất ≥ 8 và mệt < 6 thì vẫn tăng 1 mức (`adaptivePlan.nearReadyMargin`, `nearReadyMinPerformance`). Vẫn bị chặn bởi luật an toàn (người cao tuổi, bệnh nền, chấn thương) và luật bỏ buổi.
- Sau khi thêm: bộ t01–t18 thành 88,9% chính xác, 100% đúng hướng (t03 đã đúng). Bộ t giờ cũng đã bị nhìn thấy.
- Bộ thứ tư `adaptive_profiles_test2.json` (v01–v18): nhãn chốt trước, chạy một lần. Lệnh: `node scripts/eval_adaptive_workout.js --profiles adaptive_profiles_test2.json --name test2`.

| Bộ | Vai trò | Chính xác | Đúng hướng |
|---|---|---|---|
| p01–p18 | phát triển | 94,4% | 100% |
| h01–h18 | kiểm tra 1 (đã sửa theo) | 100% | 100% |
| t01–t18 | kiểm tra 2 (lần đầu 83,3% / 94,4%, đã sửa theo) | 88,9% | 100% |
| v01–v18 | kiểm tra 3, chưa sửa gì | **94,4% (17/18)** | **100% (18/18)** |

- v01–v18: ràng buộc buổi và bài 100%, bài phù hợp 98,9%. Sai duy nhất v09 (kỳ vọng giảm 1 mức, hệ thống cho buổi nhẹ, vẫn đúng hướng).
- Hạn chế: trong v01–v18 không hồ sơ nào rơi đúng vào vùng 7,3–7,5, nên vùng đệm mới chỉ được kiểm tra gián tiếp (v04, v05 hiệu suất thấp không được tăng).
- Số nên đưa vào báo cáo: v01–v18 (khách quan nhất); ghi kèm lịch sử p → h → t → v ở bảng trên để minh bạch.

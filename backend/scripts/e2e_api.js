/**
 * Kiểm thử End-to-End ở tầng API: app di động -> backend -> MongoDB / ai-service / Gemini / Google Health.
 * Chạy với một backend đang chạy thật (local hoặc Render) và một TÀI KHOẢN THỬ NGHIỆM.
 * Chỉ đọc dữ liệu, trừ hội thoại chat (tạo rồi xóa ngay) và POST /workout-plan/adapt?dryRun=true (không lưu).
 *
 *   E2E_EMAIL=... E2E_PASSWORD=... node scripts/e2e_api.js
 *   API_BASE_URL=https://nutrition-system-backend.onrender.com/api E2E_EMAIL=... E2E_PASSWORD=... node scripts/e2e_api.js --name render
 *
 * Kết quả: docs/bao-cao/ket-qua/12_e2e_api[_name].md / .json. Thoát với mã 1 nếu có bước trượt.
 * Phần giao diện trên điện thoại: xem docs/bao-cao/checklist_e2e_mobile.md.
 */
const fs = require("fs");
const path = require("path");
const { BASE, call, login } = require("./lib_api_client");

const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : def;
};
const NAME = arg("--name", "");
const OUT_DIR = path.join(__dirname, "..", "..", "docs", "bao-cao", "ket-qua");
const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10); // ngày VN

const results = [];
function record(flow, step, res, pass, note = "") {
  results.push({ flow, step, status: res.status, ms: Math.round(res.ms), pass: !!pass, note: note || res.error || "" });
  console.log(`${pass ? "PASS" : "FAIL"}  [${flow}] ${step}  (HTTP ${res.status}, ${Math.round(res.ms)} ms)${note ? "  " + note : ""}`);
}

async function chat(token, flow, step, message, check) {
  const res = await call("POST", "/chat/message/v2", { token, body: { message } });
  const data = res.json?.data;
  const verdict = res.ok && data?.message?.content ? check(data) : [false, res.json?.message || "không có câu trả lời"];
  record(flow, step, res, verdict[0], verdict[1]);
  if (data?.sessionId) await call("DELETE", `/chat/sessions/${data.sessionId}`, { token });
  return data;
}

async function main() {
  const { token, ms } = await login();
  record("Xác thực", "Đăng nhập", { status: 200, ms }, true);
  const me = await call("GET", "/auth/me", { token });
  record("Xác thực", "Lấy hồ sơ người dùng (/auth/me)", me, me.ok);
  const bad = await call("GET", "/auth/me", { token: "sai-token" });
  record("Xác thực", "Token sai bị từ chối", bad, bad.status === 401 || bad.status === 403);

  // Chatbot RAG + Intent Router
  await chat(token, "Chatbot", "Câu kiến thức có trích nguồn", "Người lớn nên vận động bao nhiêu phút mỗi tuần?",
    (d) => [d.message.citations?.length > 0, `${d.message.citations?.length || 0} nguồn, tool: ${(d.toolsUsed || []).map((t) => t.name || t).join(",")}`]);
  await chat(token, "Chatbot", "Câu không dấu vẫn có nguồn", "nguoi lon nen an toi da bao nhieu muoi moi ngay",
    (d) => [d.message.citations?.length > 0, `${d.message.citations?.length || 0} nguồn`]);
  await chat(token, "Chatbot", "Câu ngoài phạm vi bị từ chối, không gọi tool", "Giá vàng hôm nay bao nhiêu?",
    (d) => [!(d.toolsUsed || []).length, `tool: ${(d.toolsUsed || []).map((t) => t.name || t).join(",") || "không"}`]);
  await chat(token, "Chatbot", "Chào hỏi trả lời ngay", "Chào bạn", (d) => [!(d.toolsUsed || []).length, ""]);
  await chat(token, "Chatbot", "Câu cá nhân dùng dữ liệu của người dùng", "Hôm nay tôi cần tập bài gì?",
    (d) => [(d.toolsUsed || []).length > 0, `tool: ${(d.toolsUsed || []).map((t) => t.name || t).join(",")}`]);
  await chat(token, "Chatbot", "Câu bệnh lý có cảnh báo (disclaimer)", "Tôi bị tăng huyết áp thì nên tập thể dục thế nào?",
    (d) => [!!(d.message.hasDisclaimer || d.message.disclaimer), d.message.hasDisclaimer ? "có disclaimer" : "thiếu disclaimer"]);

  // Google Health
  const gh = await call("GET", "/google-health/status", { token });
  record("Google Health", "Trạng thái kết nối", gh, gh.ok, JSON.stringify(gh.json?.data ?? gh.json ?? {}).slice(0, 80));
  const sum = await call("GET", "/google-health/activity/summary?days=7", { token });
  record("Google Health", "Tóm tắt vận động 7 ngày", sum, sum.ok);
  const who = await call("GET", "/google-health/who-comparison", { token });
  record("Google Health", "So sánh với khuyến nghị WHO", who, who.ok);

  // Adaptive Workout
  const plan = await call("GET", "/workout-plan/current", { token });
  record("Kế hoạch tập", "Kế hoạch tuần hiện tại", plan, plan.ok || plan.status === 404, plan.status === 404 ? "chưa có kế hoạch" : "");
  const state = await call("GET", "/workout-plan/training-state", { token });
  record("Kế hoạch tập", "Trạng thái luyện tập (Fatigue/Recovery/Performance)", state, state.ok);
  if (plan.ok) {
    const todayW = await call("GET", "/workout-plan/today", { token });
    record("Kế hoạch tập", "Bài tập hôm nay", todayW, todayW.ok);
    const adapt = await call("POST", "/workout-plan/adapt?dryRun=true", { token });
    record("Kế hoạch tập", "Điều chỉnh kế hoạch (thử, không lưu)", adapt, adapt.ok,
      adapt.json?.data?.decision?.action ? `quyết định: ${adapt.json.data.decision.action}` : "");
  }

  // Dinh dưỡng
  const goal = await call("GET", "/nutrition-goals/active", { token });
  record("Dinh dưỡng", "Mục tiêu dinh dưỡng đang dùng", goal, goal.ok || goal.status === 404);
  const menu = await call("GET", `/daily-menu/by-date?date=${today}`, { token });
  record("Dinh dưỡng", "Thực đơn hôm nay", menu, menu.ok || menu.status === 404);
  const meals = await call("GET", "/meal-logs/stats", { token });
  record("Dinh dưỡng", "Thống kê nhật ký ăn", meals, meals.ok);
  const recipes = await call("GET", "/recipes/search?page=1&limit=5", { token });
  record("Dinh dưỡng", "Tìm món ăn", recipes, recipes.ok);

  const passed = results.filter((r) => r.pass).length;
  const L = ["# Kiểm thử End-to-End tầng API", "",
    `Chạy lúc ${new Date().toISOString()} tới \`${BASE}\`: **${passed}/${results.length} bước đạt**.`, "",
    "| Luồng | Bước | HTTP | ms | Kết quả | Ghi chú |", "|---|---|---|---|---|---|"];
  results.forEach((r) => L.push(`| ${r.flow} | ${r.step} | ${r.status} | ${r.ms} | ${r.pass ? "Đạt" : "**Trượt**"} | ${String(r.note).replace(/\|/g, "/")} |`));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const base = path.join(OUT_DIR, `12_e2e_api${NAME ? "_" + NAME : ""}`);
  fs.writeFileSync(`${base}.json`, JSON.stringify({ base: BASE, passed, total: results.length, results }, null, 2));
  fs.writeFileSync(`${base}.md`, L.join("\n") + "\n");
  console.log(`\n${passed}/${results.length} bước đạt. Đã lưu ${base}.md`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });

/**
 * Đo thời gian phản hồi của CẢ LƯỢT CHAT (đo phía client: router + RAG + Gemini + kiểm tra nguồn + lưu DB),
 * p50 / p95 theo từng nhóm câu hỏi. Mỗi câu gửi trong một hội thoại mới rồi xóa hội thoại đó,
 * để lịch sử không ảnh hưởng và tài khoản thử nghiệm không bị đầy.
 *
 *   E2E_EMAIL=... E2E_PASSWORD=... node scripts/bench_chat_latency.js                 # backend local :3000
 *   API_BASE_URL=https://nutrition-system-backend.onrender.com/api E2E_EMAIL=... E2E_PASSWORD=... \
 *     node scripts/bench_chat_latency.js --repeats 2 --name render
 *
 * Mỗi lượt knowledge/mixed/personal gọi Gemini (1-3 request). 25 câu x 1 lần ~ 40-60 request Gemini.
 * Kết quả: docs/bao-cao/ket-qua/11_do_tre_chatbot[_name].md / .json
 */
const fs = require("fs");
const path = require("path");
const { BASE, call, login, percentile } = require("./lib_api_client");

const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : def;
};
const REPEATS = Number(arg("--repeats", 1));
const NAME = arg("--name", "");
const OUT_DIR = path.join(__dirname, "..", "..", "docs", "bao-cao", "ket-qua");

// Nhóm theo hành vi của chatbot (không gọi LLM / RAG / tra dữ liệu cá nhân)
const QUESTIONS = {
  chitchat: ["Chào bạn", "Cảm ơn nhé", "Bạn là ai vậy?", "hello", "Tạm biệt"],
  out_of_scope: ["Lịch thi đấu bóng đá tối nay thế nào?", "Giá vàng hôm nay bao nhiêu?", "Viết giúp tôi một bài thơ về mùa thu",
    "Thời tiết Sài Gòn ngày mai ra sao?", "Cách sửa máy giặt bị kêu to?"],
  knowledge: ["Người lớn nên vận động bao nhiêu phút mỗi tuần?", "Một ngày nên ăn tối đa bao nhiêu muối?",
    "Thực phẩm nào chứa nhiều magie?", "Phụ nữ mang thai bổ sung axit folic để phòng bệnh gì cho thai nhi?",
    "tre em 5 den 17 tuoi can van dong bao nhieu phut moi ngay", "Tập bao nhiêu set mỗi tuần thì tăng kích thước cơ?",
    "Thiếu vitamin D gây ra hậu quả gì?"],
  personal: ["Hôm nay tôi cần tập bài gì?", "Tuần này tôi đã tập được mấy buổi?", "Gợi ý thực đơn hôm nay cho tôi",
    "Hôm qua tôi ăn bao nhiêu calo?"],
  mixed: ["Tôi muốn giảm cân thì mỗi tuần nên tập bao nhiêu phút và hôm nay nên tập gì?",
    "Với cân nặng của tôi thì mỗi ngày cần bao nhiêu protein?", "Tôi ngủ ít mấy hôm nay thì có nên tập nặng không?",
    "Tôi bị đau gối thì nên tập bài nào?"],
};

async function main() {
  const { token } = await login();
  // Đánh thức server (Render ngủ sau 15 phút), không tính vào số đo
  await call("GET", "/auth/me", { token });
  const warm = await call("POST", "/chat/message/v2", { token, body: { message: "Chào bạn" } });
  if (warm.json?.data?.sessionId) await call("DELETE", `/chat/sessions/${warm.json.data.sessionId}`, { token });

  const rows = [];
  for (let r = 0; r < REPEATS; r++) {
    for (const [group, qs] of Object.entries(QUESTIONS)) {
      for (const q of qs) {
        const res = await call("POST", "/chat/message/v2", { token, body: { message: q } });
        const data = res.json?.data;
        rows.push({
          group, question: q, status: res.status, ms: Math.round(res.ms), error: res.error || (res.ok ? null : res.json?.message),
          tools: data?.toolsUsed || [], citations: data?.message?.citations?.length || 0,
          dataSource: data?.message?.dataSource || null,
        });
        process.stdout.write(`${res.ok ? "." : "x"}`);
        if (data?.sessionId) await call("DELETE", `/chat/sessions/${data.sessionId}`, { token });
      }
    }
  }
  console.log("");

  const ok = rows.filter((r) => r.status === 200);
  const stat = (list) => {
    const ms = list.map((r) => r.ms);
    return { n: list.length, p50: percentile(ms, 50), p95: percentile(ms, 95), max: ms.length ? Math.max(...ms) : null };
  };
  const groups = Object.fromEntries(Object.keys(QUESTIONS).map((g) => [g, stat(ok.filter((r) => r.group === g))]));
  const report = { date: new Date().toISOString(), base: BASE, repeats: REPEATS, total: rows.length, failed: rows.length - ok.length,
    all: stat(ok), llmTurns: stat(ok.filter((r) => !["chitchat", "out_of_scope"].includes(r.group))), groups, rows };

  const L = ["# Thời gian phản hồi của cả lượt chat", "",
    `Đo lúc ${report.date} tới \`${BASE}\`, ${REPEATS} lần mỗi câu, ${rows.length} lượt (${report.failed} lỗi). Đo phía client, gồm mạng, router, RAG, Gemini, kiểm tra nguồn và lưu hội thoại. Lượt đầu tiên để đánh thức server không được tính.`, "",
    "| Nhóm | Số lượt | p50 (ms) | p95 (ms) | max (ms) |", "|---|---|---|---|---|"];
  const line = (name, s) => L.push(`| ${name} | ${s.n} | ${s.p50 ?? "-"} | ${s.p95 ?? "-"} | ${s.max ?? "-"} |`);
  Object.entries(groups).forEach(([g, s]) => line(g, s));
  line("**có gọi Gemini** (knowledge, personal, mixed)", report.llmTurns);
  line("**tất cả**", report.all);
  L.push("", "chitchat và out_of_scope trả lời bằng câu soạn sẵn sau Intent Router, không gọi Gemini.", "");
  const fails = rows.filter((r) => r.status !== 200);
  if (fails.length) {
    L.push("## Lượt lỗi", "", "| Câu | HTTP | Lỗi |", "|---|---|---|");
    fails.forEach((r) => L.push(`| ${r.question} | ${r.status} | ${(r.error || "").replace(/\|/g, "/")} |`));
  }
  L.push("", "## Chi tiết", "", "| Nhóm | Câu | ms | Tool | Số nguồn |", "|---|---|---|---|---|");
  rows.forEach((r) => L.push(`| ${r.group} | ${r.question} | ${r.ms} | ${r.tools.join(", ")} | ${r.citations} |`));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const base = path.join(OUT_DIR, `11_do_tre_chatbot${NAME ? "_" + NAME : ""}`);
  fs.writeFileSync(`${base}.json`, JSON.stringify(report, null, 2));
  fs.writeFileSync(`${base}.md`, L.join("\n") + "\n");
  console.log(L.slice(0, 14).join("\n"));
  console.log(`\nĐã lưu ${base}.md / .json`);
}

main().catch((e) => { console.error(e); process.exit(1); });

const test = require("node:test");
const assert = require("node:assert/strict");

const ragClient = require("../services/ragClient.service");
const { quoteInText, selectNearChunks, notCoveredSentences } = require("../services/evidence.service");
const { SourceRegistry, groundAnswer } = require("../services/grounding.service");

const MAGNESIUM = "| Food | mg per serving |\n| Pumpkin seeds, roasted, 1 ounce | 156 |\n| Chia seeds, 1 ounce | 111 |";
const VOLUME = "Muscle hypertrophy was enhanced by higher volumes (≥10 sets/wk) and eccentric overload.";
/** LLM giả cho mức gần đủ: lượt 1 chọn đoạn, lượt 2 xét riêng câu trích */
const nearLlm = (doan, traLoi) => async (prompt) =>
  JSON.stringify(prompt.includes("y_chinh_cau_hoi") ? { ket_qua: [{ cau: 1, tra_loi: traLoi }] } : { doan });
const json = (value) => async () => JSON.stringify(value);

const registryOf = (...texts) => {
  const registry = new SourceRegistry();
  texts.forEach((text, i) => registry.add({ id: `c${i}`, text }));
  return registry;
};
const chatReplying = (text) => ({
  sent: [],
  async sendMessage(prompt) {
    this.sent.push(prompt);
    return { response: { candidates: [{ content: { parts: [{ text }] } }] } };
  },
});
const passVerify = (t) => t.mock.method(ragClient, "verify", async () => ({ passed: true, errors: [], warnings: [] }));

test("câu trích phải có thật trong tài liệu, bỏ qua khác biệt trình bày", () => {
  assert.ok(quoteInText("Pumpkin seeds, roasted, 1 ounce 156", MAGNESIUM));
  assert.ok(!quoteInText("Pumpkin seeds, roasted, 1 ounce 165", MAGNESIUM));
  assert.ok(!quoteInText("1 ounce", MAGNESIUM), "quá ngắn");
});

test("chunk gần đủ: chỉ giữ chunk có câu gốc thật", async () => {
  const chunks = [{ text: MAGNESIUM }, { text: "Magnesium is a cofactor in more than 300 enzyme systems." }];
  const run = (askText) => selectNearChunks({ askText, question: "Thực phẩm nào nhiều magie?", chunks });

  const picks = [{ id: "D1", trich: "Pumpkin seeds, roasted, 1 ounce | 156" }, { id: "D2", trich: "Rau bina có rất nhiều magie" }];
  assert.deepEqual((await run(nearLlm(picks, true))).map((c) => c.text), [MAGNESIUM]);
  assert.deepEqual(await run(nearLlm(picks, false)), [], "câu có thật nhưng không trả lời câu hỏi");
  assert.deepEqual(await run(json({ doan: [] })), []);
  assert.deepEqual(await run(async () => "không phải JSON"), []);
  assert.deepEqual(await run(async () => { throw new Error("429"); }), []);
  assert.deepEqual(await run(null), [], "không có LLM thì từ chối như cũ");
});

test("nhận ra câu 'chưa đề cập'", () => {
  assert.equal(notCoveredSentences("Nên ăn dưới 5g muối [S1]. Tài liệu hiện có chưa đề cập đến trẻ em.").length, 1);
  assert.equal(notCoveredSentences("Nguồn muối chính là nước mắm. Không nên ăn quá 5g.").length, 0);
});

test("nói sai 'chưa đề cập' -> viết lại với câu gốc", async (t) => {
  passVerify(t);
  const chat = chatReplying("Tập từ 10 set mỗi tuần giúp tăng kích thước cơ tốt hơn [S1].");
  const out = await groundAnswer({
    chat, registry: registryOf(VOLUME), question: "Tập bao nhiêu set mỗi tuần?",
    text: "Nên tập 2-3 set mỗi bài [S1]. Tài liệu hiện có chưa đề cập đến số set mỗi tuần.",
    askText: json({ ket_qua: [{ cau: 1, loai: "co", nguon: "S1", trich: VOLUME }] }),
  });
  assert.equal(out.grounding.notCovered, "rewritten");
  assert.match(out.text, /10 set/);
  assert.match(chat.sent[0], /≥10 sets\/wk/);
});

test("câu user không hỏi -> bỏ, không cần viết lại", async (t) => {
  passVerify(t);
  const chat = chatReplying("");
  const out = await groundAnswer({
    chat, registry: registryOf("In adults, salt intake should be less than 5 grams per day."), question: "Một ngày ăn tối đa bao nhiêu muối?",
    text: "Người lớn nên ăn dưới 5g muối mỗi ngày [S1]. Tài liệu hiện có chưa đề cập đến đối tượng khác.",
    askText: json({ ket_qua: [{ cau: 1, loai: "khong_hoi" }] }),
  });
  assert.equal(out.grounding.notCovered, "removed");
  assert.doesNotMatch(out.text, /chưa đề cập/);
  assert.equal(chat.sent.length, 0);
});

test("đúng là thiếu, hoặc LLM bịa câu trích -> giữ nguyên câu 'chưa đề cập'", async (t) => {
  passVerify(t);
  const text = "Nên tập 2-3 set mỗi bài [S1]. Tài liệu hiện có chưa đề cập đến số set mỗi tuần.";
  for (const verdict of [{ cau: 1, loai: "khong_co" }, { cau: 1, loai: "co", nguon: "S1", trich: "At least 20 sets per week are needed." }]) {
    const out = await groundAnswer({
      chat: chatReplying("x"), registry: registryOf(VOLUME), question: "Tập bao nhiêu set mỗi tuần?", text,
      askText: json({ ket_qua: [verdict] }),
    });
    assert.equal(out.grounding.notCovered, "kept");
    assert.match(out.text, /chưa đề cập/);
  }
});

test("bản viết lại không qua kiểm tra số liệu -> bỏ câu sai, không dùng bản viết lại", async (t) => {
  t.mock.method(ragClient, "verify", async (answer) => ({ passed: !answer.includes("99"), errors: [], warnings: [] }));
  const out = await groundAnswer({
    chat: chatReplying("Cần tập 99 set mỗi tuần để tăng cơ, theo tài liệu [S1]."), registry: registryOf(VOLUME), question: "Tập bao nhiêu set mỗi tuần?",
    text: "Tập khối lượng cao hơn giúp tăng kích thước cơ tốt hơn [S1]. Tài liệu hiện có chưa đề cập đến số set mỗi tuần.",
    askText: json({ ket_qua: [{ cau: 1, loai: "co", nguon: "S1", trich: VOLUME }] }),
  });
  assert.equal(out.grounding.notCovered, "removed");
  assert.doesNotMatch(out.text, /99|chưa đề cập/);
});

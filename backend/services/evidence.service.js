/**
 * evidence.service.js — nới RAG nhưng vẫn kiểm soát được: mọi kết luận của LLM phải kèm CÂU GỐC,
 * và code kiểm tra câu gốc đó có thật trong tài liệu.
 *
 *   selectNearChunks()  Không có chunk nào đạt ngưỡng nhưng có chunk "gần đủ" (`near`): hỏi LLM chunk nào chứa
 *                       câu trả lời trực tiếp. Chỉ giữ chunk có câu trích khớp nguyên văn VÀ câu đó, khi đọc
 *                       riêng, vẫn trả lời được câu hỏi (chặn câu có thật nhưng lạc đề).
 *   reviewNotCovered()  Câu trả lời nói "tài liệu chưa đề cập...": dò lại nguồn xem nhận định đó có đúng không.
 *
 * `askText(prompt) -> Promise<string>` do nơi gọi truyền vào. LLM lỗi hoặc trả sai định dạng -> giữ hành vi cũ
 * (từ chối / giữ nguyên câu trả lời).
 * Bản Python dùng để đánh giá: ai-service/scripts/evidence.py (sửa prompt ở đây thì sửa cả bên đó).
 */

// Câu trích quá ngắn thì khớp ngẫu nhiên, không chứng minh được gì
const MIN_QUOTE_CHARS = 15;

const NOT_COVERED_RE =
  /(tài liệu|nguồn|kho kiến thức)[^\n]*?(chưa|không)\s+(hề\s+)?(đề cập|có thông tin|nêu|cung cấp|nói)/i;

/** Bỏ khác biệt trình bày (hoa/thường, khoảng trắng, markdown, kiểu dấu gạch và nháy), giữ nguyên chữ và số. */
const normalizeQuote = (text = "") =>
  String(text)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[*_|`#>]/g, " ")
    .replace(/[–—−]/g, "-")
    .replace(/[“”«»"'‘’]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;:,]+$/, "");

function quoteInText(quote, text) {
  const q = normalizeQuote(quote);
  return q.length >= MIN_QUOTE_CHARS && normalizeQuote(text).includes(q);
}

/** Lấy object JSON đầu tiên trong câu trả lời của LLM (có thể bọc trong ```json). */
function parseJson(text = "") {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch (_) {
    return null;
  }
}

async function askJson(askText, prompt, label) {
  try {
    return parseJson(await askText(prompt));
  } catch (err) {
    console.warn(`[Evidence] ${label} failed:`, err.message);
    return null;
  }
}

const formatPassages = (items) => items.map(({ id, text }) => `[${id}]\n${text}`).join("\n\n");

// ─── CHUNK "GẦN ĐỦ" ───────────────────────────────────────────────────────────

const buildNearPrompt = (question, passages) =>
  "Bạn kiểm tra xem các đoạn tài liệu dưới đây có TRẢ LỜI TRỰC TIẾP câu hỏi không.\n" +
  "- Chỉ chọn đoạn có câu chứa đúng thông tin được hỏi. Cùng chủ đề nhưng không trả lời câu hỏi thì KHÔNG chọn.\n" +
  "- `trich`: chép NGUYÊN VĂN một câu hoặc một dòng liền mạch trong đoạn, giữ ngôn ngữ gốc, không dịch, không rút gọn.\n" +
  "- Không có đoạn nào trả lời được thì trả danh sách rỗng.\n" +
  'Chỉ trả JSON: {"doan": [{"id": "D1", "trich": "..."}]}\n\n' +
  `Câu hỏi: ${question}\n\n${formatPassages(passages)}`;

// Hỏi lại chỉ với câu trích, không kèm đoạn văn: LLM không còn bị chủ đề chung của đoạn làm cho dễ dãi
const buildQuoteCheckPrompt = (question, quotes) =>
  "Với từng câu trích dưới đây, hãy xét: CHỈ đọc câu đó thì có trả lời được câu hỏi không?\n" +
  "- `y_chinh_cau_hoi`: câu hỏi cần biết điều gì, về ai hoặc bệnh gì.\n" +
  "- `cau_trich_noi_ve`: câu trích nói về điều gì, về ai hoặc bệnh gì.\n" +
  "- `tra_loi`: true chỉ khi hai mục trên khớp nhau VÀ câu trích chứa đáp án. " +
  "Khác bệnh, khác đối tượng, khác chủ đề, hoặc chỉ trùng vài từ thì false.\n" +
  'Chỉ trả JSON: {"ket_qua": [{"cau": 1, "y_chinh_cau_hoi": "...", "cau_trich_noi_ve": "...", "tra_loi": false}]}\n\n' +
  `Câu hỏi: ${question}\n\nCác câu trích:\n${quotes.map((q, i) => `${i + 1}. ${q}`).join("\n")}`;

/** @returns {Promise<Array>} các chunk có câu gốc đã kiểm chứng, kèm trường `quote` */
async function selectNearChunks({ askText, question, chunks }) {
  if (!askText || !chunks.length) return [];
  const passages = chunks.map((chunk, i) => ({ id: `D${i + 1}`, text: chunk.text || "", chunk }));
  const answer = await askJson(askText, buildNearPrompt(question, passages), "near");
  const picked = Array.isArray(answer?.doan) ? answer.doan : [];

  const quoted = passages.flatMap(({ id, text, chunk }) => {
    const hit = picked.find((p) => String(p?.id).toUpperCase() === id && quoteInText(p.trich, text));
    return hit ? [{ ...chunk, quote: String(hit.trich).trim() }] : [];
  });
  if (!quoted.length) return [];

  const check = await askJson(askText, buildQuoteCheckPrompt(question, quoted.map((c) => c.quote)), "near-check");
  const verdicts = Array.isArray(check?.ket_qua) ? check.ket_qua : [];
  return quoted.filter((_, i) => verdicts.some((v) => Number(v?.cau) === i + 1 && v.tra_loi === true));
}

// ─── CÂU "CHƯA ĐỀ CẬP" ────────────────────────────────────────────────────────

const splitSentences = (text = "") =>
  text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

const notCoveredSentences = (text) => splitSentences(text).filter((s) => NOT_COVERED_RE.test(s));

const removeSentences = (text, sentences) =>
  sentences
    .reduce((out, s) => out.replace(s, ""), text)
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const buildNotCoveredPrompt = (question, sentences, sources) =>
  "Một câu trả lời khẳng định tài liệu CHƯA ĐỀ CẬP một số nội dung. Hãy dò lại các nguồn để xem khẳng định đó đúng không.\n" +
  "Với mỗi câu, chọn `loai`:\n" +
  '- "khong_hoi": nội dung bị nói là thiếu KHÔNG phải điều người dùng hỏi.\n' +
  '- "co": nguồn có nói về nội dung đó, dù chỉ một phần hoặc nói cho nhóm bao gồm đối tượng được hỏi.\n' +
  '- "khong_co": người dùng có hỏi và đúng là không nguồn nào nói.\n' +
  'Với "co", bắt buộc có `nguon` và `trich`: chép NGUYÊN VĂN một câu liền mạch trong nguồn, giữ ngôn ngữ gốc, không dịch.\n' +
  'Chỉ trả JSON: {"ket_qua": [{"cau": 1, "loai": "co", "nguon": "S1", "trich": "..."}]}\n\n' +
  `Câu hỏi của người dùng: ${question}\n\n` +
  `Các câu cần kiểm tra:\n${sentences.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n` +
  `Nguồn:\n${formatPassages(sources)}`;

/**
 * @returns {Promise<null | {unasked: string[], wrong: string[], kept: string[], evidence: Array<{id, quote}>}>}
 *   null: câu trả lời không có câu "chưa đề cập", hoặc không kiểm tra được.
 */
async function reviewNotCovered({ askText, question, text, sources }) {
  const sentences = notCoveredSentences(text);
  if (!askText || !sentences.length || !sources.length) return null;

  const answer = await askJson(askText, buildNotCoveredPrompt(question, sentences, sources), "not-covered");
  if (!Array.isArray(answer?.ket_qua)) return null;

  const out = { unasked: [], wrong: [], kept: [], evidence: [] };
  sentences.forEach((sentence, i) => {
    const verdicts = answer.ket_qua.filter((v) => Number(v?.cau) === i + 1);
    const proofs = verdicts
      .filter((v) => v.loai === "co")
      .map((v) => ({ id: String(v.nguon || "").replace(/[[\]]/g, "").toUpperCase(), quote: String(v.trich || "").trim() }))
      .filter(({ id, quote }) => quoteInText(quote, sources.find((s) => s.id === id)?.text));

    if (proofs.length) {
      out.wrong.push(sentence);
      out.evidence.push(...proofs);
    } else if (verdicts.length && verdicts.every((v) => v.loai === "khong_hoi")) {
      out.unasked.push(sentence);
    } else {
      out.kept.push(sentence); // đúng là thiếu, hoặc nói "có" mà không trích được câu gốc
    }
  });
  return out;
}

const buildNotCoveredRewritePrompt = ({ wrong, unasked, evidence }) =>
  "[KIỂM TRA NGUỒN] Câu trả lời vừa rồi nói sai rằng tài liệu chưa đề cập:\n" +
  `${wrong.map((s) => `- "${s}"`).join("\n")}\n\n` +
  "Thực tế nguồn có ghi:\n" +
  `${evidence.map((e) => `- [${e.id}] "${e.quote}"`).join("\n")}\n\n` +
  "Hãy viết lại TOÀN BỘ câu trả lời bằng tiếng Việt: thêm thông tin trên kèm mã nguồn, bỏ các câu nói sai. " +
  "Nguồn chỉ nói một phần thì nêu phần đó, không viết là chưa đề cập. Chép đúng số liệu, " +
  "mỗi câu có số liệu kết thúc bằng [Sx]. Không gọi thêm tool. Không viết danh sách nguồn ở cuối." +
  (unasked.length ? `\nBỏ luôn các câu user không hỏi:\n${unasked.map((s) => `- "${s}"`).join("\n")}` : "");

module.exports = {
  normalizeQuote,
  quoteInText,
  parseJson,
  selectNearChunks,
  notCoveredSentences,
  removeSentences,
  reviewNotCovered,
  buildNotCoveredRewritePrompt,
};

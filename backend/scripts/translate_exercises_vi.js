/**
 * Translate exercise name + description (English, from wger) to Vietnamese
 * with Gemini, into name_vi / description_vi. Additive: English fields are
 * never changed. Re-runnable: only exercises without name_vi are processed.
 *
 *   node scripts/translate_exercises_vi.js --dry --limit 5   # print, write nothing
 *   node scripts/translate_exercises_vi.js                   # translate everything missing
 *   node scripts/translate_exercises_vi.js --backfill        # also rename exercises already stored
 *                                                            # in workout plans / sessions
 *   node scripts/translate_exercises_vi.js --reset           # remove all name_vi / description_vi
 *
 * Categories, muscles and equipment are NOT translated here: they are a
 * fixed list in utils/exerciseTranslations.js.
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const mongoose = require("mongoose");
const { GoogleGenerativeAI } = require("@google/generative-ai");

const Exercise = require("../models/Exercise");
const WorkoutPlan = require("../models/WorkoutPlan");
const WorkoutSession = require("../models/WorkoutSession");

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const limitIdx = args.indexOf("--limit");
const LIMIT = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;
const BATCH = 12;
const MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];

// Dedicated key on purpose: never spend the chatbot's GEMINI_API_KEY_* quota.
const KEYS = [process.env.TRANSLATE_GEMINI_API_KEY].filter(Boolean);

const PROMPT = `Bạn là huấn luyện viên thể hình người Việt. Dịch các bài tập sau từ tiếng Anh sang tiếng Việt.

Quy tắc:
- "name": tên bài tập tự nhiên, ngắn gọn, đúng thuật ngữ gym người Việt hay dùng
  (vd "Push up" -> "Hít đất", "Squat" -> "Squat (gánh đùi)", "Plank" -> "Plank (tư thế chống tay)").
  Giữ nguyên tên riêng/thuật ngữ quốc tế không có từ tiếng Việt quen thuộc (Deadlift, Burpee, Kettlebell...),
  có thể thêm giải thích ngắn trong ngoặc.
- "description": dịch đầy đủ, giữ NGUYÊN các thẻ HTML (<p>, <ul>, <li>, <ol>, <strong>...). Chuỗi rỗng thì trả chuỗi rỗng.
- Số, đơn vị, thứ tự bước giữ nguyên. Không thêm lời khuyên mới.
- Chỉ trả về JSON: mảng [{"exerciseId": number, "name": string, "description": string}], đúng số phần tử và exerciseId như đầu vào.`;

let keyIdx = 0;
async function callGemini(items) {
  if (!KEYS.length) throw new Error("Set TRANSLATE_GEMINI_API_KEY (a separate key from the chatbot's) to translate.");
  let lastErr;
  for (const model of MODELS) {
    for (let attempt = 0; attempt < KEYS.length * 2; attempt++) {
      const key = KEYS[keyIdx++ % KEYS.length];
      try {
        const m = new GoogleGenerativeAI(key).getGenerativeModel({
          model,
          generationConfig: { temperature: 0.2, responseMimeType: "application/json", maxOutputTokens: 16384 },
        });
        const res = await m.generateContent(`${PROMPT}\n\nDữ liệu:\n${JSON.stringify(items)}`);
        const parsed = JSON.parse(res.response.text());
        if (!Array.isArray(parsed)) throw new Error("response is not an array");
        return parsed;
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }
  throw lastErr;
}

async function backfill() {
  const used = new Set();
  (await WorkoutSession.distinct("exerciseId")).forEach((id) => used.add(id));
  const plans = await WorkoutPlan.find({}).select("days.exerciseDetails.exerciseId days.original.exerciseDetails.exerciseId").lean();
  plans.forEach((p) => p.days.forEach((d) => [...d.exerciseDetails, ...(d.original?.exerciseDetails || [])].forEach((e) => used.add(e.exerciseId))));

  const exs = await Exercise.find({ exerciseId: { $in: [...used] }, name_vi: { $ne: "" } }).select("exerciseId name_vi").lean();
  let n = 0;
  for (const e of exs) {
    // $[d] limits each update to the days that really contain the exercise
    // (days without original.exerciseDetails would make a plain $[] fail).
    await WorkoutPlan.updateMany(
      { "days.exerciseDetails.exerciseId": e.exerciseId },
      { $set: { "days.$[d].exerciseDetails.$[e].name": e.name_vi } },
      { arrayFilters: [{ "d.exerciseDetails.exerciseId": e.exerciseId }, { "e.exerciseId": e.exerciseId }] }
    );
    await WorkoutPlan.updateMany(
      { "days.original.exerciseDetails.exerciseId": e.exerciseId },
      { $set: { "days.$[d].original.exerciseDetails.$[e].name": e.name_vi } },
      { arrayFilters: [{ "d.original.exerciseDetails.exerciseId": e.exerciseId }, { "e.exerciseId": e.exerciseId }] }
    );
    await WorkoutSession.updateMany({ exerciseId: e.exerciseId }, { $set: { exerciseName: e.name_vi } });
    n++;
  }
  console.log(`backfilled names of ${n} exercises in plans/sessions`);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  if (flag("--reset")) {
    const r = await Exercise.updateMany({}, { $set: { name_vi: "", description_vi: "" } });
    console.log("reset", r.modifiedCount);
    return;
  }

  const todo = await Exercise.find({ $or: [{ name_vi: "" }, { name_vi: { $exists: false } }] })
    .sort({ exerciseId: 1 })
    .limit(Number.isFinite(LIMIT) ? LIMIT : 0)
    .select("exerciseId name description")
    .lean();

  console.log(`to translate: ${todo.length} exercises${flag("--dry") ? " (dry run)" : ""}`);

  let done = 0;
  let failed = 0;
  for (let i = 0; i < todo.length; i += BATCH) {
    const chunk = todo.slice(i, i + BATCH);
    try {
      const out = await callGemini(chunk.map((e) => ({ exerciseId: e.exerciseId, name: e.name, description: e.description })));
      const byId = new Map(out.map((o) => [Number(o.exerciseId), o]));
      const ops = [];

      chunk.forEach((e) => {
        const t = byId.get(e.exerciseId);
        if (!t || !t.name) return failed++;
        if (flag("--dry")) {
          console.log(`  ${e.exerciseId}: ${e.name}  ->  ${t.name}\n      ${(t.description || "").slice(0, 120)}`);
        } else {
          ops.push({ updateOne: { filter: { exerciseId: e.exerciseId }, update: { $set: { name_vi: String(t.name).trim(), description_vi: t.description || "" } } } });
        }
        done++;
      });

      if (ops.length) await Exercise.bulkWrite(ops);
      console.log(`batch ${i / BATCH + 1}/${Math.ceil(todo.length / BATCH)} ok (${done} done)`);
    } catch (e) {
      failed += chunk.length;
      console.error(`batch ${i / BATCH + 1} failed: ${e.message}`);
    }
  }

  console.log({ translated: done, failed, note: failed ? "run again to retry the failed ones" : "" });
  if (flag("--backfill") && !flag("--dry")) await backfill();
}

main()
  .catch((e) => {
    console.error("FAILED:", e.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

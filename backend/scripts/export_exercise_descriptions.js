/**
 * Chỉ đọc: xuất tên + mô tả của bài tập ra JSON để rà dụng cụ còn thiếu.
 * Không đụng tới exercises_snapshot.json (giữ nguyên đầu vào các lần đánh giá cũ).
 *
 *   node scripts/export_exercise_descriptions.js
 *
 * Ghi scripts/fixtures/exercise_descriptions.json
 */
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const mongoose = require("mongoose");
const Exercise = require("../models/Exercise");

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const rows = await Exercise.find({ isActive: { $ne: false } })
    .select("exerciseId name description description_vi -_id")
    .sort({ exerciseId: 1 })
    .lean();
  const out = path.join(__dirname, "fixtures", "exercise_descriptions.json");
  fs.writeFileSync(out, JSON.stringify({ exportedAt: new Date().toISOString(), count: rows.length, exercises: rows }, null, 1));
  const withDesc = rows.filter((r) => (r.description || "").trim()).length;
  console.log(`Wrote ${rows.length} exercises (${withDesc} có mô tả) to ${out}`);
}

main()
  .catch((err) => { console.error("[export_exercise_descriptions]", err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());

/**
 * Read-only export of the exercise catalogue (and the MET table used for
 * calories) to JSON, so scripts/eval_adaptive_workout.js runs without
 * MongoDB and gives the same result every time.
 *
 *   node scripts/snapshot_exercises.js
 *
 * Writes scripts/fixtures/exercises_snapshot.json. Only the fields the
 * adaptive logic reads are kept; soft-deleted exercises are left out.
 */
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const mongoose = require("mongoose");
const Exercise = require("../models/Exercise");
const ActivityMet = require("../models/ActivityMet");

const FIELDS = [
  "exerciseId", "name", "name_vi", "category", "muscles", "muscles_secondary", "equipment",
  "activityType", "difficulty", "exerciseType", "impactLevel", "fatigueScore",
  "suitableGoals", "avoidFor",
].join(" ");

async function main() {
  await mongoose.connect(process.env.MONGO_URI);

  const exercises = await Exercise.find({ isActive: { $ne: false } })
    .select(`${FIELDS} -_id`)
    .sort({ exerciseId: 1 })
    .lean();
  const mets = await ActivityMet.find({}).select("activityType mets -_id").lean();

  // Drop subdocument _ids so the file is stable between exports.
  const strip = (list) => (list || []).map(({ _id, ...rest }) => rest);
  exercises.forEach((e) => {
    e.muscles = strip(e.muscles);
    e.muscles_secondary = strip(e.muscles_secondary);
    e.equipment = strip(e.equipment);
  });

  const out = path.join(__dirname, "fixtures", "exercises_snapshot.json");
  fs.writeFileSync(
    out,
    JSON.stringify({ exportedAt: new Date().toISOString(), count: exercises.length, activityMets: mets, exercises }, null, 1),
  );
  console.log(`Wrote ${exercises.length} exercises and ${mets.length} MET rows to ${out}`);
}

main()
  .catch((err) => {
    console.error("[snapshot_exercises]", err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

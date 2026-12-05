/**
 * Seed ~7 weeks of past meal + workout history for ONE account, to demo the
 * statistics screens. Today is never touched (so it can be tested by hand).
 *
 *   node scripts/seed_demo_history.js <email>                 # dry run
 *   node scripts/seed_demo_history.js <email> --apply         # write
 *   node scripts/seed_demo_history.js <email> --undo <backup> # remove seeded data + restore plans
 *
 * What it writes (only for that user):
 *  - DailyMenu (status "selected", recipes checked) + MealLog, for the days before today
 *  - WorkoutSession for completed days of the user's existing WorkoutPlans
 *  - Existing plans 1-5 are re-dated to be the weeks right before plan 6, so
 *    the plan weeks are continuous; days are marked completed/skipped and a
 *    daily adaptation log is appended (feeds /workout-stats/state-history).
 * The original plans are saved to a backup file before any change.
 */
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const mongoose = require("mongoose");
const dayjs = require("dayjs");

const User = require("../models/User");
const NutritionGoal = require("../models/NutritionGoal");
const DailyMenu = require("../models/DailyMenu");
const MealLog = require("../models/MealLog");
const WorkoutPlan = require("../models/WorkoutPlan");
const WorkoutSession = require("../models/WorkoutSession");
const Exercise = require("../models/Exercise");
const { toVNDateString } = require("../utils/date");
const { classify } = require("../services/trainingState.service");
const { STATUS_VI } = require("../utils/exerciseTranslations");

const EJSON = mongoose.mongo.BSON.EJSON;
const DAY_MS = 86400000;
const HOUR_MS = 3600000;

// deterministic randomness: re-running gives the same data
let seed = 20261205;
function rand() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = (v) => Math.round(v * 10) / 10;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

// completed (D) / skipped (S) per workout day, by plan week
const PATTERN = {
  1: ["D", "D", "S"],
  2: ["D", "S", "D"],
  3: ["D", "D"],
  4: ["D", "D", "D"],
  5: ["D", "D", "D"],
  6: ["D", "D", "D"],
  7: ["D"],
};

const vnMidnight = (dateStr) => new Date(`${dateStr}T00:00:00+07:00`);

async function main() {
  const [email, ...flags] = process.argv.slice(2);
  if (!email) throw new Error("usage: seed_demo_history.js <email> [--apply | --undo <backup>]");
  const apply = flags.includes("--apply");
  const undoIdx = flags.indexOf("--undo");

  await mongoose.connect(process.env.MONGO_URI);
  const user = await User.findOne({ email }).lean();
  if (!user) throw new Error(`user ${email} not found`);
  const userId = user._id;

  const todayStr = toVNDateString(new Date());
  const lastDay = dayjs(todayStr).subtract(1, "day").format("YYYY-MM-DD");

  const plans = await WorkoutPlan.find({ userId }).sort({ currentWeek: 1 });
  const byWeek = new Map(plans.map((p) => [p.currentWeek, p]));
  if (![1, 2, 3, 4, 5, 6, 7].every((w) => byWeek.has(w))) throw new Error("expected plans for weeks 1..7");

  // week 6 is the anchor; weeks 1-5 go right before it
  const w6Start = byWeek.get(6).weekStartDate;
  const weekStart = (w) => new Date(w6Start.getTime() + (w - 6) * 7 * DAY_MS);
  const firstDay = toVNDateString(weekStart(1));

  // ---------------- UNDO ----------------
  if (undoIdx >= 0) {
    const file = flags[undoIdx + 1];
    if (!file) throw new Error("--undo needs the backup file");
    const backup = EJSON.parse(fs.readFileSync(file, "utf8"));
    const from = vnMidnight(firstDay);
    const to = vnMidnight(todayStr);
    const r = await Promise.all([
      DailyMenu.deleteMany({ userId, date: { $gte: firstDay, $lte: lastDay } }),
      MealLog.deleteMany({ userId, eatenAt: { $gte: firstDay, $lte: lastDay } }),
      WorkoutSession.deleteMany({ userId, endTime: { $gte: from, $lt: to } }),
    ]);
    for (const p of backup.plans) await WorkoutPlan.collection.replaceOne({ _id: p._id }, p);
    console.log("undone:", r.map((x) => x.deletedCount), "plans restored:", backup.plans.length);
    return;
  }

  // ---------------- BACKUP ----------------
  const backupFile = path.join(
    process.env.SEED_BACKUP_DIR || __dirname,
    `seed_backup_${email.replace(/[^a-z0-9]/gi, "_")}.json`
  );
  if (apply && !fs.existsSync(backupFile)) {
    const raw = await WorkoutPlan.collection.find({ userId }).toArray();
    fs.writeFileSync(backupFile, EJSON.stringify({ plans: raw }));
    console.log("backup:", backupFile);
  }

  // ---------------- clean previous seed (same range) ----------------
  const rangeFrom = vnMidnight(firstDay);
  const rangeTo = vnMidnight(todayStr);
  if (apply) {
    await DailyMenu.deleteMany({ userId, date: { $gte: firstDay, $lte: lastDay } });
    await MealLog.deleteMany({ userId, eatenAt: { $gte: firstDay, $lte: lastDay } });
    await WorkoutSession.deleteMany({ userId, endTime: { $gte: rangeFrom, $lt: rangeTo } });
  }

  // =====================================================
  // WORKOUTS
  // =====================================================
  // re-date plans 1-5
  for (let w = 1; w <= 5; w++) {
    const p = byWeek.get(w);
    const start = weekStart(w);
    p.weekStartDate = start;
    p.weekEndDate = new Date(start.getTime() + 7 * DAY_MS - 1);
    p.days.forEach((d, i) => (d.date = new Date(start.getTime() + i * DAY_MS)));
    p.isActive = false;
  }

  const exIds = new Set();
  plans.forEach((p) => p.days.forEach((d) => d.exerciseDetails.forEach((e) => exIds.add(e.exerciseId))));
  const exDocs = await Exercise.find({ exerciseId: { $in: [...exIds] } }).lean();
  const muscleOf = new Map(
    exDocs.map((e) => [
      e.exerciseId,
      [...new Set([...(e.muscles || []), ...(e.muscles_secondary || []).slice(0, 1)].map((m) => m.name_en).filter(Boolean))],
    ])
  );

  const totalSpanMs = rangeTo.getTime() - rangeFrom.getTime();
  const sessions = [];
  const sessionsByDate = new Map(); // VN date -> sessions

  for (let w = 1; w <= 7; w++) {
    const p = byWeek.get(w);
    const pattern = PATTERN[w];
    let k = 0;

    for (const d of p.days) {
      if (d.type !== "workout") continue;
      const dateStr = toVNDateString(d.date);
      const outcome = pattern[k++];
      if (dateStr >= todayStr || !outcome) continue; // never touch today / future

      if (outcome === "S") {
        d.skipped = true;
        d.completed = false;
        continue;
      }

      const t = clamp((vnMidnight(dateStr).getTime() - rangeFrom.getTime()) / totalSpanMs, 0, 1);
      let cursor = vnMidnight(dateStr).getTime() + (17.5 + rand() * 1.5) * HOUR_MS;

      for (const e of d.exerciseDetails) {
        const targetSets = e.sets || 3;
        const completedSets = t < 0.25 && rand() < 0.3 ? targetSets - 1 : targetSets;
        const repsPerSet = clamp(Math.round(8 + 4 * t + (rand() * 2 - 1)), 6, 12);
        const completedReps = completedSets * repsPerSet;
        const difficulty = clamp(Math.round(8 - 3 * t + (rand() * 2 - 1)), 3, 9);
        const performance = Math.min(9.9, r1((completedReps / (targetSets * 11)) * 9.5));
        const duration = Math.max(5, Math.round((e.duration || 9) * (0.9 + rand() * 0.25)));
        const calories = Math.round((e.calories || 25) * (0.9 + rand() * 0.2) * (completedSets / targetSets));

        const start = new Date(cursor);
        const end = new Date(cursor + duration * 60000);
        cursor = end.getTime() + (1 + rand() * 2) * 60000;

        const s = {
          userId,
          planId: p._id,
          day: d.day,
          focus: d.focus,
          exerciseId: e.exerciseId,
          exerciseName: e.name,
          intensity: e.intensity || "moderate",
          targetSets,
          targetReps: e.reps || "10-12",
          completedSets,
          completedReps,
          startTime: start,
          endTime: end,
          durationMinutes: duration,
          estimatedCalories: e.calories || 0,
          actualCalories: calories,
          perceivedDifficulty: difficulty,
          performanceScore: performance,
          fatigueImpact: clamp(Math.round(difficulty * 0.8 + (rand() * 2 - 1)), 1, 9),
          completed: true,
          skipped: false,
          muscleGroups: muscleOf.get(e.exerciseId) || [],
          userFeedback: "",
          createdAt: start,
          updatedAt: end,
        };
        sessions.push(s);
        if (!sessionsByDate.has(dateStr)) sessionsByDate.set(dateStr, []);
        sessionsByDate.get(dateStr).push(s);
      }

      d.completed = true;
      d.skipped = false;
      d.completedAt = new Date(cursor);
    }
  }

  // -------- daily adaptation log (readiness / fatigue / recovery) --------
  const planOfDate = (dateStr) => {
    for (let w = 1; w <= 7; w++) {
      const s = toVNDateString(weekStart(w));
      if (dateStr >= s && dateStr < toVNDateString(new Date(weekStart(w).getTime() + 7 * DAY_MS))) return byWeek.get(w);
    }
    return byWeek.get(6); // the gap between week 6 and 7
  };

  let fatigue = 2;
  const recentPerf = [];
  let logCount = 0;
  const lastLogDay = dayjs(todayStr).subtract(3, "day").format("YYYY-MM-DD"); // 12-03+ already has real entries
  for (let dt = dayjs(firstDay); !dt.isAfter(dayjs(lastLogDay)); dt = dt.add(1, "day")) {
    const ds = dt.format("YYYY-MM-DD");
    const todays = sessionsByDate.get(ds) || [];
    const load = todays.reduce((a, s) => a + s.durationMinutes * s.perceivedDifficulty, 0) / 100;
    fatigue = clamp(fatigue * 0.65 + load * 1.1 + (rand() * 0.4 - 0.2), 0, 10);
    todays.forEach((s) => recentPerf.push(s.performanceScore));
    const perf = recentPerf.length ? recentPerf.slice(-8).reduce((a, v) => a + v, 0) / Math.min(8, recentPerf.length) : 5;
    const recovery = clamp(10 - fatigue * 0.8 + (todays.length ? 0 : 1) + (rand() * 1 - 0.5), 0, 10);
    const readiness = clamp(0.4 * recovery + 0.35 * (10 - fatigue) + 0.25 * perf, 0, 10);
    const status = classify({ readiness, fatigue, recovery, performance: perf });
    const action = status === "overreached" ? "rest" : status === "tired" ? "reduce_intensity" : status === "ready" ? "increase" : "maintain";

    planOfDate(ds).adaptations.push({
      at: new Date(`${ds}T07:30:00+07:00`),
      source: "daily",
      action,
      reasons: [`Trạng thái ${STATUS_VI[status] || status} (điểm sẵn sàng ${r1(readiness)}): giữ nguyên kế hoạch.`],
      status,
      readinessScore: r1(readiness),
      fatigueScore: r1(fatigue),
      recoveryScore: r1(recovery),
      days: [],
    });
    logCount++;
  }

  // =====================================================
  // MEALS
  // =====================================================
  const goal = await NutritionGoal.findOne({ userId, status: "active" }).lean();
  const existingMenus = await DailyMenu.find({ userId, "recipes.0": { $exists: true }, date: { $lt: firstDay } }).lean();

  const poolBy = { breakfast: [], lunch: [], dinner: [], snack: [] };
  const seen = new Set();
  existingMenus.forEach((m) =>
    m.recipes.forEach((r) => {
      const key = `${r.recipeId}:${r.scale}`;
      if (seen.has(key) || !poolBy[r.servingTime]) return;
      seen.add(key);
      poolBy[r.servingTime].push(r);
    })
  );
  if (!poolBy.snack.length) {
    // existing menus have no snack: reuse the lightest items
    const all = [...poolBy.breakfast, ...poolBy.lunch, ...poolBy.dinner].sort((a, b) => a.nutrition.calories - b.nutrition.calories);
    poolBy.snack = all.slice(0, Math.max(3, Math.ceil(all.length / 4)));
  }
  Object.entries(poolBy).forEach(([k, v]) => {
    if (!v.length) throw new Error(`no recipes for ${k} in existing menus to reuse`);
  });

  const menus = [];
  const logs = [];
  const eatenKcal = {};

  for (let dt = dayjs(firstDay); !dt.isAfter(dayjs(lastDay)); dt = dt.add(1, "day")) {
    const ds = dt.format("YYYY-MM-DD");
    if (rand() < 0.1) continue; // a day the user logged nothing

    const t = dt.diff(dayjs(firstDay), "day") / Math.max(1, dayjs(lastDay).diff(dayjs(firstDay), "day"));
    const eatP = 0.62 + 0.28 * t; // eats more of the plan over time (goal: gain weight)
    const menuId = new mongoose.Types.ObjectId();

    const items = [];
    [["breakfast", 2], ["lunch", 3], ["dinner", 3], ["snack", 1]].forEach(([time, n]) => {
      const chosen = new Set();
      for (let i = 0; i < n; i++) {
        const r = pick(poolBy[time]);
        if (chosen.has(String(r.recipeId))) continue;
        chosen.add(String(r.recipeId));
        const { _id, ...rest } = r;
        items.push({ ...rest, _id: new mongoose.Types.ObjectId(), servingTime: time, isChecked: rand() < eatP });
      }
    });

    const sum = (list, f) => Math.round(list.reduce((a, r) => a + (r.nutrition?.[f] || 0), 0) * 10) / 10;
    const total = { calories: sum(items, "calories"), protein: sum(items, "protein"), fat: sum(items, "fat"), carbs: sum(items, "carbs") };
    const at = vnMidnight(ds);

    menus.push({
      _id: menuId,
      userId,
      date: ds,
      recipes: items,
      status: "selected",
      totalNutrition: total,
      targetNutrition: goal?.targetNutrition,
      createdAt: at,
      updatedAt: at,
    });

    const hour = { breakfast: 7.5, lunch: 12, dinner: 18.5, snack: 15.5 };
    items
      .filter((r) => r.isChecked)
      .forEach((r) => {
        eatenKcal[ds] = (eatenKcal[ds] || 0) + (r.nutrition?.calories || 0);
        const { _id, servingTime, isChecked, ...recipe } = r;
        const when = new Date(at.getTime() + hour[servingTime] * HOUR_MS);
        logs.push({
          userId,
          eatenAt: ds,
          dailyMenuId: menuId,
          recipe: { ...recipe, recipeItemId: _id },
          createdAt: when,
          updatedAt: when,
        });
      });
  }

  // ---------------- SUMMARY ----------------
  const kcal = Object.values(eatenKcal);
  console.log({
    user: email,
    today: todayStr,
    range: `${firstDay} -> ${lastDay}`,
    sessions: sessions.length,
    trainingDays: sessionsByDate.size,
    menus: menus.length,
    mealLogs: logs.length,
    avgEatenKcal: Math.round(kcal.reduce((a, v) => a + v, 0) / (kcal.length || 1)),
    adaptationLogs: logCount,
    mode: apply ? "APPLY" : "DRY RUN (nothing written)",
  });

  if (!apply) return;

  await WorkoutSession.insertMany(sessions, { timestamps: false });
  await DailyMenu.insertMany(menus, { timestamps: false });
  await MealLog.insertMany(logs, { timestamps: false });
  for (const p of plans) await p.save();
  console.log("done");
}

main()
  .catch((e) => {
    console.error("FAILED:", e.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

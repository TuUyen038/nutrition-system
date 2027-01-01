/**
 * Quantitative evaluation of the adaptive workout system on the 18
 * profiles in scripts/fixtures/adaptive_profiles.json.
 *
 * Runs the REAL services (trainingState, workoutRecommendation,
 * exerciseScoring, adaptivePlan) with MongoDB replaced by in-memory
 * stubs: exercises come from scripts/fixtures/exercises_snapshot.json
 * (see scripts/snapshot_exercises.js), and Math.random is seeded, so the
 * result is the same on every run and needs no database.
 *
 * Metrics:
 *   1. constraint satisfaction  (exercises and sessions meeting every constraint)
 *   2. suitable exercises       (right level, fits the goal, not contraindicated; rule-based)
 *      + a manual-review sample (CSV) to report how far the rules agree with a person
 *   3. correct adaptation       (decision == expectedDecision)
 *   4. completion rate          (SIMULATED 4 weeks with the profile's adherence probability)
 *   5. latency p50 / p95        (decision, and plan generation + adaptation; 50 runs per profile)
 *
 *   node scripts/eval_adaptive_workout.js            # writes docs/bao-cao/ket-qua/10_*.md/.json/.csv
 *   node scripts/eval_adaptive_workout.js --runs 10  # fewer latency runs
 *   node scripts/eval_adaptive_workout.js --profiles adaptive_profiles_holdout.json --name holdout
 *       # held-out set -> 10_danh_gia_adaptive_workout_holdout.* (does not overwrite the dev-set report)
 */
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const { requiredEquipment, isExplosive, avoidedByName } = require("../services/exerciseRequirements");

const FIXTURES = path.join(__dirname, "fixtures");
const OUT_DIR = path.join(__dirname, "..", "..", "docs", "bao-cao", "ket-qua");
const argName = process.argv.indexOf("--name");
const RUN_NAME = argName > -1 ? process.argv[argName + 1] : "";
const SUFFIX = RUN_NAME ? `_${RUN_NAME}` : "";
const argProfiles = process.argv.indexOf("--profiles");
const PROFILES_FILE = argProfiles > -1 ? process.argv[argProfiles + 1] : "adaptive_profiles.json";
const OUT_BASE = path.join(OUT_DIR, `10_danh_gia_adaptive_workout${SUFFIX}`);
const REVIEW_CSV = path.join(OUT_DIR, `10_adaptive_manual_review${SUFFIX}.csv`);

const argRuns = process.argv.indexOf("--runs");
const LATENCY_RUNS = argRuns > -1 ? Number(process.argv[argRuns + 1]) : 50;
const SIM_WEEKS = 4;
// Hướng điều chỉnh: decrease (giảm 1 mức), deload (buổi nhẹ), rest (nghỉ) cùng là giảm tải.
const DIRECTION = { increase: "up", maintain: "same", decrease: "down", deload: "down", rest: "down" };
const REVIEW_SAMPLE = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-11-11T19:00:00+07:00"); // Wednesday evening
const MONDAY = new Date("2026-11-09T00:00:00+07:00");

// =====================================
// SEEDED RANDOM (Math.random is used for exercise durations)
// =====================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function reseed(text) {
  Math.random = mulberry32(seedFrom(text));
}

// =====================================
// IN-MEMORY DATA + MONGOOSE STUBS (installed before the services load)
// =====================================

const snapshot = JSON.parse(fs.readFileSync(path.join(FIXTURES, "exercises_snapshot.json"), "utf8"));
const { profiles } = JSON.parse(fs.readFileSync(path.resolve(FIXTURES, PROFILES_FILE), "utf8"));
const EXERCISES = snapshot.exercises;
// Mô tả bài (scripts/export_exercise_descriptions.js) để suy dụng cụ khi equipment rỗng
const DESC_FILE = path.join(FIXTURES, "exercise_descriptions.json");
if (fs.existsSync(DESC_FILE)) {
  const desc = new Map(JSON.parse(fs.readFileSync(DESC_FILE, "utf8")).exercises.map((e) => [e.exerciseId, e.description]));
  for (const e of EXERCISES) if (desc.has(e.exerciseId)) e.description = desc.get(e.exerciseId);
}
const EXERCISE_BY_ID = new Map(EXERCISES.map((e) => [e.exerciseId, e]));

// What the stubs serve for the profile being run.
const CURRENT = { user: null, sessions: [], activitySpec: null, plan: null, now: NOW };

function getPathValues(doc, dotted) {
  return dotted.split(".").reduce(
    (values, key) => values.flatMap((v) => (v == null ? [] : Array.isArray(v[key]) ? v[key] : [v[key]])),
    [doc],
  );
}

function matchValue(value, cond) {
  if (cond instanceof RegExp) return typeof value === "string" && cond.test(value);
  return value === cond;
}

function matches(doc, query) {
  return Object.entries(query).every(([key, cond]) => {
    if (key === "$or") return cond.some((q) => matches(doc, q));
    if (key === "$and") return cond.every((q) => matches(doc, q));
    const values = getPathValues(doc, key);
    if (cond && typeof cond === "object" && !(cond instanceof RegExp) && !Array.isArray(cond)) {
      if ("$ne" in cond) return !values.some((v) => matchValue(v, cond.$ne));
      if ("$in" in cond) return values.some((v) => cond.$in.some((c) => matchValue(v, c)));
      if ("$nin" in cond) return !values.some((v) => cond.$nin.some((c) => matchValue(v, c)));
    }
    return values.some((v) => matchValue(v, cond));
  });
}

/** Chainable query result: .limit/.sort/.select/.lean, and awaitable directly. */
function query(result) {
  let value = result;
  const q = {
    limit(n) { if (Array.isArray(value)) value = value.slice(0, n); return q; },
    sort() { return q; },
    select() { return q; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
  return q;
}

const Exercise = require("../models/Exercise");
const User = require("../models/User");
const WorkoutPlan = require("../models/WorkoutPlan");
const WorkoutSession = require("../models/WorkoutSession");
const ActivityMet = require("../models/ActivityMet");
const UserExerciseStats = require("../models/UserExerciseStats");

Exercise.find = (q = {}) => query(EXERCISES.filter((e) => matches(e, q)).map((e) => ({ ...e })));
Exercise.findOne = (q = {}) => query(EXERCISES.find((e) => matches(e, q)) || null);
User.findById = () => query(CURRENT.user);
WorkoutPlan.findOne = () => query(CURRENT.plan);
WorkoutSession.find = () => query([]);
WorkoutSession.distinct = async () => [];
UserExerciseStats.find = () => query([]);
ActivityMet.findOne = (q = {}) => query(snapshot.activityMets.find((m) => m.activityType === q.activityType) || null);

const trainingStateService = require("../services/trainingState.service");
const { computeTrainingState } = trainingStateService;
const googleHealthService = require("../services/googleHealth.service");
const { toVNDateString } = require("../utils/date");

/** Google Health summary for the 7 days ending at `now`, like getActivitySummary(). */
function activityAt(now, spec, { withToday = true } = {}) {
  const daily = Array.from({ length: 7 }, (_, i) => {
    const date = toVNDateString(new Date(now.getTime() - (6 - i) * DAY_MS));
    const today = withToday && i === 6 ? spec?.today || {} : {};
    const pick = (key) => (spec ? (today[key] !== undefined ? today[key] : spec[key] ?? null) : null);
    return {
      date,
      steps: pick("steps"),
      activeMinutes: pick("activeMinutes"),
      moderateMinutes: null,
      vigorousMinutes: null,
      sleepMinutes: pick("sleepMinutes"),
      caloriesBurned: null,
      source: spec ? "google_health" : undefined,
    };
  });
  const metrics = {};
  ["steps", "activeMinutes", "moderateMinutes", "vigorousMinutes", "sleepMinutes", "caloriesBurned"].forEach((m) => {
    const values = daily.map((d) => d[m]).filter((v) => v !== null);
    metrics[m] = { avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null, daysWithData: values.length };
  });
  const withData = daily.filter((d) => d.steps !== null || d.activeMinutes !== null || d.sleepMinutes !== null).length;
  return { from: daily[0].date, to: daily[6].date, days: 7, daily, metrics, coverage: Math.round((withData / 7) * 100) / 100 };
}

function stateAt(now) {
  const since = now.getTime() - 28 * DAY_MS;
  const sessions = CURRENT.sessions
    .filter((s) => s.endTime.getTime() <= now.getTime() && s.endTime.getTime() >= since)
    .sort((a, b) => b.endTime - a.endTime);
  const state = computeTrainingState({
    sessions,
    plan: CURRENT.plan,
    activity: activityAt(now, CURRENT.activitySpec, { withToday: CURRENT.withToday }),
    now,
  });
  return state;
}

trainingStateService.getTrainingState = async (userId, { now } = {}) => stateAt(now || CURRENT.now);
googleHealthService.getActivitySummary = async () =>
  activityAt(CURRENT.now, CURRENT.activitySpec, { withToday: CURRENT.withToday });

const activityGuidelineService = require("../services/activityGuideline.service");
activityGuidelineService.loadAppSessions = async () => ({ appAerobicByDate: {}, sessions: [] });

// Services under test: loaded after the stubs so destructured imports see them.
const { generateAdaptiveWorkoutPlan, getWorkoutLevel } = require("../services/workoutRecommendation.service");
const { adaptPlan, decideAdaptation, getWeekProgress } = require("../services/adaptivePlan.service");
const { primaryGroups } = require("../services/exerciseScoring.service");
const { weeklyWhoMinutes } = require("../services/activityGuideline.rules");

// =====================================
// PROFILE -> IN-MEMORY USER / SESSIONS
// =====================================

const ACTION_TO_DECISION = {
  increase: "increase",
  maintain: "maintain",
  reduce_intensity: "decrease",
  light_session: "deload",
  rest: "rest",
};
const INTENSITY_RANK = { light: 0, moderate: 1, vigorous: 2 };
const LEVEL_RANK = { beginner: 0, intermediate: 1, advanced: 2 };
const ALWAYS_AVAILABLE = ["none (bodyweight exercise)", "gym mat"];

// Exercise types that fit each goal (rule used for the "suitable" metric,
// written independently from the scoring weights in the config).
const GOAL_TYPES = {
  lose_weight: ["compound", "cardio"],
  gain_weight: ["compound", "isolation"],
  maintain_weight: ["compound", "isolation", "cardio", "mobility"],
};

function buildSessions(history, anchor) {
  return history.flatMap((group) =>
    group.daysAgo.flatMap((ago) =>
      Array.from({ length: group.exercises }, (_, i) => ({
        endTime: new Date(anchor.getTime() - ago * DAY_MS - i * group.minutes * 60 * 1000),
        durationMinutes: group.minutes,
        perceivedDifficulty: group.rpe,
        performanceScore: group.performance,
        completed: true,
      })),
    ),
  );
}

function loadProfile(profile) {
  CURRENT.user = { _id: profile.id, name: profile.id, ...profile.user };
  CURRENT.sessions = buildSessions(profile.history, NOW);
  CURRENT.activitySpec = profile.activity;
  CURRENT.withToday = true;
  CURRENT.plan = null;
  CURRENT.now = NOW;
}

function toPlanDoc(generated) {
  return { _id: "plan", isActive: true, adaptations: [], ...generated, days: generated.days.map((d) => ({ ...d })) };
}

/** Generate this week's plan on Monday morning, mark done/skipped days, adapt at NOW. */
async function runSnapshot(profile) {
  loadProfile(profile);
  reseed(profile.id);

  CURRENT.now = new Date(MONDAY.getTime() + 6 * 60 * 60 * 1000);
  const generated = await generateAdaptiveWorkoutPlan(profile.id, { baseDate: MONDAY });
  CURRENT.plan = toPlanDoc(generated);

  for (const day of CURRENT.plan.days) {
    if (profile.plan.done.includes(day.day)) day.completed = true;
    if (profile.plan.skipped.includes(day.day)) day.skipped = true;
  }

  CURRENT.now = NOW;
  const result = await adaptPlan(profile.id, { dryRun: true, now: NOW });
  return { plan: CURRENT.plan, result };
}

// =====================================
// CHECKS
// =====================================

function exerciseChecks(exercise, profile) {
  const c = profile.constraints;
  const level = getWorkoutLevel(profile.user.fitnessLevel);
  const tags = [...(profile.user.limitations || []), ...(c.avoidTags || [])].map((t) => t.toLowerCase());
  const avoidFor = (exercise.avoidFor || []).map((t) => t.toLowerCase());
  const groups = primaryGroups(exercise);
  // equipment rỗng: suy từ tên (vd "...Leg Press Machine" cần máy), không coi là "không cần gì"
  const equipment = requiredEquipment(exercise);
  const explosive = isExplosive(exercise);

  const constraint = {
    equipment:
      !c.equipment ||
      equipment.every((name) => [...c.equipment.map((n) => n.toLowerCase()), ...ALWAYS_AVAILABLE].includes(name)),
    avoidMuscles: !groups.some((g) => (c.avoidMuscleGroups || []).includes(g)),
    avoidTags: !avoidFor.some((t) => tags.includes(t)) && !avoidedByName(exercise, tags),
    impact: !(c.noHighImpact && (exercise.impactLevel === "high" || explosive)),
  };

  const suitable = {
    level:
      (exercise.difficulty === undefined || (LEVEL_RANK[exercise.difficulty] ?? 0) <= LEVEL_RANK[level]) &&
      // cử tạ bật nổ cần kỹ thuật: không hợp người mới tập dù dữ liệu ghi beginner
      !(explosive && LEVEL_RANK[level] === 0),
    goal: (GOAL_TYPES[profile.user.goal] || []).includes(exercise.exerciseType),
    safe: constraint.avoidMuscles && constraint.avoidTags && constraint.impact,
  };

  return {
    constraint,
    constraintOk: Object.values(constraint).every(Boolean),
    suitable,
    suitableOk: Object.values(suitable).every(Boolean),
    groups,
  };
}

/** Checks every workout day of a plan. Days past maxDaysPerWeek violate the day limit. */
function checkPlan(plan, profile) {
  const c = profile.constraints;
  const workoutDays = plan.days.filter((d) => d.type === "workout").sort((a, b) => a.day - b.day);
  const sessions = [];
  const exercises = [];

  workoutDays.forEach((day, index) => {
    const intensity = day.exerciseDetails[0]?.intensity || "moderate";
    const items = day.exerciseDetails.map((detail) => {
      const doc = EXERCISE_BY_ID.get(detail.exerciseId);
      const checks = exerciseChecks(doc, profile);
      exercises.push({ day: day.day, exerciseId: detail.exerciseId, doc, ...checks });
      return checks;
    });

    const reasons = [];
    if (!items.every((i) => i.constraintOk)) reasons.push("exercise");
    if (c.maxMinutesPerSession && day.totalDuration > c.maxMinutesPerSession) reasons.push("minutes");
    if (c.maxIntensity && INTENSITY_RANK[intensity] > INTENSITY_RANK[c.maxIntensity]) reasons.push("intensity");
    if (c.maxDaysPerWeek && index >= c.maxDaysPerWeek) reasons.push("days");

    sessions.push({ day: day.day, minutes: day.totalDuration, intensity, exercises: items.length, ok: !reasons.length, reasons });
  });

  return { sessions, exercises, workoutDays: workoutDays.length };
}

// =====================================
// 4-WEEK SIMULATION (simulated users, not real people)
// =====================================

/**
 * Each week: plan generated Monday morning, then before each workout day the
 * plan is adapted that morning (as the app does on open). The user does the
 * session with probability `adherence`, lowered in proportion when the
 * session is longer than the profile's time limit (assumption, stated in
 * the report). Done sessions are added to the history and feed next week.
 */
async function simulate(profile) {
  loadProfile(profile);
  CURRENT.withToday = false; // the one-off "today" override applies to the snapshot only
  const rng = mulberry32(seedFrom(`sim:${profile.id}`));
  reseed(`simplan:${profile.id}`);

  const sim = profile.simulation;
  const maxMin = profile.constraints.maxMinutesPerSession;
  let scheduled = 0;
  let completed = 0;
  const weeks = [];
  const allChecks = { sessions: [], exercises: [] };

  for (let w = 1; w <= SIM_WEEKS; w++) {
    const monday = new Date(MONDAY.getTime() + w * 7 * DAY_MS);
    CURRENT.now = new Date(monday.getTime() + 6 * 60 * 60 * 1000);
    CURRENT.plan = null;
    CURRENT.plan = toPlanDoc(await generateAdaptiveWorkoutPlan(profile.id, { baseDate: monday }));

    const week = { week: w, scheduled: 0, completed: 0, actions: [] };
    const workoutDayNumbers = CURRENT.plan.days.filter((d) => d.type === "workout").map((d) => d.day);

    for (const dayNumber of workoutDayNumbers) {
      const dayStart = new Date(monday.getTime() + (dayNumber - 1) * DAY_MS);
      CURRENT.now = new Date(dayStart.getTime() + 7 * 60 * 60 * 1000);
      const { decision } = await adaptPlan(profile.id, { dryRun: true, now: CURRENT.now });
      const day = CURRENT.plan.days.find((d) => d.day === dayNumber);
      week.actions.push(decision.action);

      if (day.type !== "workout") continue; // turned into a rest day

      week.scheduled += 1;
      const timeFactor = maxMin && day.totalDuration > maxMin ? maxMin / day.totalDuration : 1;
      const done = rng() < sim.adherence * timeFactor;

      if (done) {
        week.completed += 1;
        day.completed = true;
        const intensity = day.exerciseDetails[0]?.intensity || "moderate";
        const rpe = Math.min(10, Math.max(1, sim.rpe + (intensity === "vigorous" ? 1 : intensity === "light" ? -1 : 0)));
        day.exerciseDetails.forEach((detail, i) => {
          CURRENT.sessions.push({
            endTime: new Date(dayStart.getTime() + 18 * 60 * 60 * 1000 + i * detail.duration * 60 * 1000),
            durationMinutes: detail.duration,
            perceivedDifficulty: rpe,
            performanceScore: sim.performance,
            completed: true,
          });
        });
      } else {
        day.skipped = true;
      }
    }

    const checks = checkPlan(CURRENT.plan, profile);
    allChecks.sessions.push(...checks.sessions);
    allChecks.exercises.push(...checks.exercises);
    scheduled += week.scheduled;
    completed += week.completed;
    weeks.push(week);
  }

  return { scheduled, completed, rate: scheduled ? completed / scheduled : null, weeks, checks: allChecks };
}

// =====================================
// LATENCY
// =====================================

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function measureLatency(profile) {
  const decision = [];
  const plan = [];

  for (let i = 0; i < LATENCY_RUNS; i++) {
    loadProfile(profile);
    const t0 = performance.now();
    const state = stateAt(NOW);
    const activity = activityAt(NOW, profile.activity);
    const today = toVNDateString(NOW);
    decideAdaptation({
      state,
      todayActivity: activity.daily.find((d) => d.date === today) || null,
      weeklyActiveMinutes: weeklyWhoMinutes(activity.daily, {}).minutes,
      weekProgress: getWeekProgress(
        { days: Array.from({ length: 7 }, (_, d) => ({ day: d + 1, date: new Date(MONDAY.getTime() + d * DAY_MS), type: "workout" })) },
        today,
      ),
    });
    decision.push(performance.now() - t0);

    const t1 = performance.now();
    await runSnapshot(profile);
    plan.push(performance.now() - t1);
  }

  return { decision, plan };
}

// =====================================
// MANUAL REVIEW SAMPLE
// =====================================

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (ch !== "\r") field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows;
  return data.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

const REVIEW_COLUMNS = [
  "profile", "user", "exerciseId", "name", "difficulty", "exerciseType", "impactLevel",
  "primaryGroups", "equipment", "rule_level", "rule_goal", "rule_safe", "rule_ok", "human_ok", "note",
];

/**
 * Writes a sample for a person to grade (human_ok = 1 or 0). If the file
 * already has grades, it is kept and the agreement with the rules is
 * computed instead.
 */
function manualReview(snapshotRows) {
  if (fs.existsSync(REVIEW_CSV)) {
    const rows = parseCsv(fs.readFileSync(REVIEW_CSV, "utf8"));
    const graded = rows.filter((r) => r.human_ok === "1" || r.human_ok === "0");
    if (graded.length) {
      const agree = graded.filter((r) => (r.rule_ok === "1") === (r.human_ok === "1")).length;
      const po = agree / graded.length;
      const pRule = graded.filter((r) => r.rule_ok === "1").length / graded.length;
      const pHuman = graded.filter((r) => r.human_ok === "1").length / graded.length;
      const pe = pRule * pHuman + (1 - pRule) * (1 - pHuman);
      return { file: REVIEW_CSV, sample: rows.length, graded: graded.length, agreement: po, kappa: pe === 1 ? null : (po - pe) / (1 - pe), written: false };
    }
  }

  const rng = mulberry32(seedFrom("manual-review"));
  const pool = [...snapshotRows];
  const sample = [];
  while (sample.length < REVIEW_SAMPLE && pool.length) sample.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);

  const lines = [REVIEW_COLUMNS.join(",")];
  sample.forEach(({ profile, item }) => {
    const u = profile.user;
    lines.push(
      [
        profile.id,
        `${u.age}t ${u.fitnessLevel} ${u.goal} ${u.weight}kg${u.limitations.length ? " " + u.limitations.join("/") : ""}`,
        item.exerciseId,
        item.doc.name || item.doc.name_vi,
        item.doc.difficulty,
        item.doc.exerciseType,
        item.doc.impactLevel,
        item.groups.join("/"),
        (item.doc.equipment || []).map((e) => e.name).join("/"),
        Number(item.suitable.level),
        Number(item.suitable.goal),
        Number(item.suitable.safe),
        Number(item.suitableOk),
        "",
        "",
      ].map(csvEscape).join(","),
    );
  });
  fs.writeFileSync(REVIEW_CSV, lines.join("\n") + "\n");
  return { file: REVIEW_CSV, sample: sample.length, graded: 0, agreement: null, kappa: null, written: true };
}

// =====================================
// REPORT
// =====================================

const pct = (n, d) => (d ? `${((n / d) * 100).toFixed(1)}%` : "-");
const ms = (v) => (v == null ? "-" : v < 1 ? v.toFixed(3) : v.toFixed(2));
const rate = (list, key) => ({ ok: list.filter((x) => x[key]).length, total: list.length });

function countBy(list, fn) {
  const out = {};
  list.forEach((x) => fn(x).forEach((k) => (out[k] = (out[k] || 0) + 1)));
  return out;
}

function buildMarkdown(report) {
  const s = report.summary;
  const L = [];
  L.push(`# Đánh giá Adaptive Workout trên ${profiles.length} hồ sơ (${PROFILES_FILE})`);
  L.push("");
  L.push(`Sinh bởi \`backend/scripts/eval_adaptive_workout.js\` lúc ${report.generatedAt}. Kho bài tập: snapshot ${report.catalogue.count} bài (${report.catalogue.exportedAt}). Không dùng MongoDB, Math.random có seed nên chạy lại cho cùng kết quả.`);
  L.push("");
  L.push("## Tóm tắt");
  L.push("");
  L.push("| Chỉ số | Kết quả | Ghi chú |");
  L.push("|---|---|---|");
  L.push(`| Tỷ lệ đáp ứng ràng buộc (buổi) | ${pct(s.constraintSessions.ok, s.constraintSessions.total)} (${s.constraintSessions.ok}/${s.constraintSessions.total}) | Tuần hiện tại sau điều chỉnh |`);
  L.push(`| Tỷ lệ đáp ứng ràng buộc (bài) | ${pct(s.constraintExercises.ok, s.constraintExercises.total)} (${s.constraintExercises.ok}/${s.constraintExercises.total}) | Thiết bị, nhóm cơ tránh, chống chỉ định, va đập |`);
  L.push(`| Tỷ lệ bài phù hợp | ${pct(s.suitable.ok, s.suitable.total)} (${s.suitable.ok}/${s.suitable.total}) | Đúng level, hợp mục tiêu, không chống chỉ định (luật) |`);
  L.push(`| Tỷ lệ điều chỉnh đúng (chính xác) | ${pct(s.decision.ok, s.decision.total)} (${s.decision.ok}/${s.decision.total}) | Trùng đúng expectedDecision |`);
  L.push(`| Tỷ lệ điều chỉnh đúng hướng | ${pct(s.direction.ok, s.direction.total)} (${s.direction.ok}/${s.direction.total}) | Tăng / giữ / giảm tải (decrease, deload, rest cùng là giảm tải) |`);
  L.push(`| Tỷ lệ hoàn thành (**mô phỏng**) | ${pct(s.completion.completed, s.completion.scheduled)} (${s.completion.completed}/${s.completion.scheduled}) | ${SIM_WEEKS} tuần, người dùng giả lập |`);
  L.push(`| Ra quyết định p50 / p95 | ${ms(s.latency.decision.p50)} / ${ms(s.latency.decision.p95)} ms | ${LATENCY_RUNS} lần × ${profiles.length} hồ sơ |`);
  L.push(`| Sinh plan + điều chỉnh p50 / p95 | ${ms(s.latency.plan.p50)} / ${ms(s.latency.plan.p95)} ms | Không gồm thời gian truy vấn DB |`);
  L.push("");
  L.push("Trong 4 tuần mô phỏng, tỷ lệ đáp ứng ràng buộc theo buổi là " +
    `${pct(s.simConstraintSessions.ok, s.simConstraintSessions.total)} (${s.simConstraintSessions.ok}/${s.simConstraintSessions.total}) và theo bài là ` +
    `${pct(s.simConstraintExercises.ok, s.simConstraintExercises.total)}.`);
  L.push("");

  L.push("## Theo hồ sơ");
  L.push("");
  L.push("| Hồ sơ | Kỳ vọng | Hệ thống | Đúng | Trạng thái | Buổi đạt RB | Bài phù hợp | Hoàn thành (mô phỏng) | Vi phạm chính |");
  L.push("|---|---|---|---|---|---|---|---|---|");
  report.profiles.forEach((p) => {
    L.push(`| ${p.id} | ${p.expectedDecision} | ${p.decision} (${p.action}) | ${p.decisionOk ? "✓" : "✗"} | ${p.status} | ${p.constraintSessions.ok}/${p.constraintSessions.total} | ${p.suitable.ok}/${p.suitable.total} | ${pct(p.completion.completed, p.completion.scheduled)} | ${Object.entries(p.violations).map(([k, v]) => `${k}×${v}`).join(", ") || "-"} |`);
  });
  L.push("");

  L.push("## Vi phạm ràng buộc theo loại (tuần hiện tại)");
  L.push("");
  L.push("| Loại | Số buổi |");
  L.push("|---|---|");
  Object.entries(s.violationTypes).forEach(([k, v]) => L.push(`| ${VIOLATION_VI[k] || k} | ${v} |`));
  L.push("");
  L.push("## Bài không phù hợp theo luật");
  L.push("");
  L.push("| Luật | Số bài trượt |");
  L.push("|---|---|");
  Object.entries(s.unsuitableTypes).forEach(([k, v]) => L.push(`| ${k} | ${v} |`));
  L.push("");

  const mr = report.manualReview;
  L.push("## Mẫu chấm tay");
  L.push("");
  if (mr.graded) {
    L.push(`${mr.graded}/${mr.sample} bài đã chấm. Mức trùng khớp giữa luật và người chấm: ${(mr.agreement * 100).toFixed(1)}%, Cohen's kappa ${mr.kappa == null ? "-" : mr.kappa.toFixed(2)}.`);
  } else {
    L.push(`Đã xuất ${mr.sample} bài ngẫu nhiên (có seed) ra \`${path.relative(path.join(__dirname, "..", ".."), mr.file)}\`. Người chấm điền cột \`human_ok\` (1 = phù hợp, 0 = không) rồi chạy lại script để có mức trùng khớp và Cohen's kappa. Chưa có số liệu chấm tay.`);
  }
  L.push("");

  L.push("## Phương pháp");
  L.push("");
  L.push("- **Chạy thật, DB giả.** Script gọi đúng các service của API (`computeTrainingState`, `generateAdaptiveWorkoutPlan`, `rankExercises`, `adaptPlan`). Chỉ thay các truy vấn Mongoose bằng dữ liệu trong bộ nhớ: bài tập từ snapshot, lịch sử tập và Google Health dựng từ hồ sơ.");
  L.push("- **Mốc thời gian.** Kế hoạch tuần sinh sáng thứ Hai 09/11/2026, đánh dấu các ngày đã tập hoặc bỏ theo hồ sơ, rồi điều chỉnh lúc 19:00 thứ Tư 11/11/2026. Quyết định là action của buổi tập kế tiếp.");
  L.push("- **Ánh xạ quyết định.** increase = increase, maintain = maintain, decrease = reduce_intensity, deload = light_session, rest = rest.");
  L.push("- **Ràng buộc (bài).** Thiết bị nằm trong danh sách người dùng có (cộng bodyweight và thảm); bài có `equipment` rỗng thì suy dụng cụ từ tên bài (máy, xà, vòng treo, thanh đòn...). Nhóm cơ chính không thuộc nhóm phải tránh, `avoidFor` và tên bài không trùng danh sách tránh của giới hạn (vd đau vai tránh Good Mornings), không có bài va đập cao hay cử tạ bật nổ (clean, snatch, jerk...) khi hồ sơ cấm. Bộ suy dụng cụ và nhận diện bài bật nổ dùng chung module `services/exerciseRequirements.js` với hệ thống.");
  L.push("- **Ràng buộc (buổi).** Mọi bài đạt, tổng phút không vượt giới hạn, cường độ không vượt mức tối đa, và buổi không nằm ngoài số ngày tối đa mỗi tuần.");
  L.push("- **Bài phù hợp (luật).** Độ khó không cao hơn level người dùng, người mới tập không nhận cử tạ bật nổ; loại bài hợp mục tiêu (giảm cân: compound, cardio; tăng cơ: compound, isolation; duy trì: compound, isolation, cardio, mobility); không chống chỉ định. Luật này viết riêng, không dùng trọng số chấm điểm của hệ thống.");
  L.push(`- **Hoàn thành (mô phỏng).** ${SIM_WEEKS} tuần. Mỗi buổi được điều chỉnh vào sáng hôm đó, người dùng giả lập tập với xác suất \`adherence\` của hồ sơ. Nếu buổi dài hơn giới hạn phút thì xác suất nhân thêm (giới hạn / thời lượng), đây là giả định. Buổi đã tập được đưa vào lịch sử cho tuần sau. **Đây là số mô phỏng, không phải dữ liệu người dùng thật.**`);
  L.push(`- **Độ trễ.** Mỗi hồ sơ ${LATENCY_RUNS} lần, đo bằng \`performance.now()\`. "Ra quyết định" gồm tính trạng thái tập luyện và chọn action. "Sinh plan" gồm sinh tuần, chấm điểm bài và điều chỉnh. Vì không có DB, số này là thời gian xử lý thuần; trên server thật cần cộng thêm vài truy vấn MongoDB.`);
  L.push("");
  return L.join("\n");
}

const VIOLATION_VI = {
  exercise: "Có bài vi phạm (thiết bị, nhóm cơ, chống chỉ định, va đập)",
  minutes: "Vượt số phút tối đa mỗi buổi",
  intensity: "Vượt cường độ tối đa",
  days: "Vượt số ngày tập tối đa mỗi tuần",
};

// =====================================
// MAIN
// =====================================

async function main() {
  const silence = console.log;
  console.log = () => {}; // services log a lot; keep the output to the summary

  const profileRows = [];
  const reviewPool = [];
  const allDecision = [];
  const allPlan = [];

  for (const profile of profiles) {
    const { plan, result } = await runSnapshot(profile);
    const checks = checkPlan(plan, profile);
    const sim = await simulate(profile);
    const latency = await measureLatency(profile);
    allDecision.push(...latency.decision);
    allPlan.push(...latency.plan);

    checks.exercises.forEach((item) => reviewPool.push({ profile, item }));

    const decision = ACTION_TO_DECISION[result.decision.action] || result.decision.action;
    profileRows.push({
      id: profile.id,
      title: profile.title,
      covers: profile.covers,
      expectedDecision: profile.expectedDecision,
      action: result.decision.action,
      decision,
      decisionOk: decision === profile.expectedDecision,
      directionOk: DIRECTION[decision] === DIRECTION[profile.expectedDecision],
      reasons: result.decision.reasons,
      status: result.state.status,
      readiness: result.state.readinessScore,
      isColdStart: result.state.isColdStart,
      constraintSessions: rate(checks.sessions, "ok"),
      constraintExercises: rate(checks.exercises, "constraintOk"),
      suitable: rate(checks.exercises, "suitableOk"),
      violations: countBy(checks.sessions, (x) => x.reasons),
      unsuitable: countBy(checks.exercises, (x) => Object.entries(x.suitable).filter(([, v]) => !v).map(([k]) => k)),
      sessions: checks.sessions,
      completion: { scheduled: sim.scheduled, completed: sim.completed, rate: sim.rate, weeks: sim.weeks },
      simConstraintSessions: rate(sim.checks.sessions, "ok"),
      simConstraintExercises: rate(sim.checks.exercises, "constraintOk"),
      latencyMs: {
        decision: { p50: percentile(latency.decision, 50), p95: percentile(latency.decision, 95) },
        plan: { p50: percentile(latency.plan, 50), p95: percentile(latency.plan, 95) },
      },
    });
  }

  const sum = (key) =>
    profileRows.reduce((acc, p) => ({ ok: acc.ok + p[key].ok, total: acc.total + p[key].total }), { ok: 0, total: 0 });
  const merge = (key) =>
    profileRows.reduce((acc, p) => {
      Object.entries(p[key]).forEach(([k, v]) => (acc[k] = (acc[k] || 0) + v));
      return acc;
    }, {});

  const report = {
    generatedAt: new Date().toISOString(),
    catalogue: { count: snapshot.count, exportedAt: snapshot.exportedAt },
    settings: { now: NOW.toISOString(), latencyRuns: LATENCY_RUNS, simWeeks: SIM_WEEKS },
    summary: {
      constraintSessions: sum("constraintSessions"),
      constraintExercises: sum("constraintExercises"),
      suitable: sum("suitable"),
      decision: { ok: profileRows.filter((p) => p.decisionOk).length, total: profileRows.length },
      direction: { ok: profileRows.filter((p) => p.directionOk).length, total: profileRows.length },
      completion: profileRows.reduce(
        (acc, p) => ({ scheduled: acc.scheduled + p.completion.scheduled, completed: acc.completed + p.completion.completed }),
        { scheduled: 0, completed: 0, simulated: true },
      ),
      simConstraintSessions: sum("simConstraintSessions"),
      simConstraintExercises: sum("simConstraintExercises"),
      violationTypes: merge("violations"),
      unsuitableTypes: merge("unsuitable"),
      latency: {
        decision: { p50: percentile(allDecision, 50), p95: percentile(allDecision, 95), runs: allDecision.length },
        plan: { p50: percentile(allPlan, 50), p95: percentile(allPlan, 95), runs: allPlan.length },
      },
    },
    manualReview: manualReview(reviewPool),
    profiles: profileRows,
  };

  console.log = silence;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(`${OUT_BASE}.json`, JSON.stringify(report, null, 2));
  fs.writeFileSync(`${OUT_BASE}.md`, buildMarkdown(report) + "\n");

  const s = report.summary;
  console.table(
    profileRows.map((p) => ({
      profile: p.id,
      expected: p.expectedDecision,
      got: p.decision,
      ok: p.decisionOk ? "✓" : "✗",
      status: p.status,
      sessionsOk: `${p.constraintSessions.ok}/${p.constraintSessions.total}`,
      suitable: `${p.suitable.ok}/${p.suitable.total}`,
      completionSim: pct(p.completion.completed, p.completion.scheduled),
    })),
  );
  console.log(`constraint (sessions) ${pct(s.constraintSessions.ok, s.constraintSessions.total)} | constraint (exercises) ${pct(s.constraintExercises.ok, s.constraintExercises.total)} | suitable ${pct(s.suitable.ok, s.suitable.total)} | decision ${pct(s.decision.ok, s.decision.total)} | direction ${pct(s.direction.ok, s.direction.total)} | completion (simulated) ${pct(s.completion.completed, s.completion.scheduled)}`);
  console.log(`latency decision p50/p95 ${ms(s.latency.decision.p50)}/${ms(s.latency.decision.p95)} ms | plan p50/p95 ${ms(s.latency.plan.p50)}/${ms(s.latency.plan.p95)} ms`);
  console.log(`Wrote ${OUT_BASE}.md and .json${report.manualReview.written ? `, review sample ${REVIEW_CSV}` : ""}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

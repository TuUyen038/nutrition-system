const dayjs = require("dayjs");

const WorkoutSession = require("../models/WorkoutSession");
const WorkoutPlan = require("../models/WorkoutPlan");
const { toVNDateString } = require("../utils/date");
const Exercise = require("../models/Exercise");
const { MUSCLE_BY_NAME_VI, FOCUS_VI, INTENSITY_VI, STATUS_VI } = require("../utils/exerciseTranslations");

const TZ = "Asia/Ho_Chi_Minh";
const ALLOWED_RANGES = [7, 30, 90, 180, 365];
const DEFAULT_RANGE = 30;

// =====================================
// HELPERS
// =====================================

function round1(v) {
  return Math.round(v * 10) / 10;
}

function avg(values) {
  const list = values.filter((v) => typeof v === "number" && !Number.isNaN(v));
  return list.length ? round1(list.reduce((s, v) => s + v, 0) / list.length) : null;
}

function sum(values) {
  return values.reduce((s, v) => s + (v || 0), 0);
}

function parseRange(range) {
  const n = parseInt(String(range).replace(/d$/i, ""), 10);
  return ALLOWED_RANGES.includes(n) ? n : DEFAULT_RANGE;
}

/**
 * [from, to) of the last `days` Vietnam days (today included), plus the
 * previous period of the same length for comparison.
 */
function buildWindow(days, now = new Date()) {
  const todayStart = dayjs(now).tz(TZ).startOf("day");
  const from = todayStart.subtract(days - 1, "day");
  const to = todayStart.add(1, "day");

  return {
    days,
    from: from.toDate(),
    to: to.toDate(),
    prevFrom: from.subtract(days, "day").toDate(),
    prevTo: from.toDate(),
  };
}

function fetchSessions(userId, from, to) {
  return WorkoutSession.find({
    userId,
    completed: true,
    endTime: { $ne: null, $gte: from, $lt: to },
  })
    .sort({ endTime: 1 })
    .lean();
}

function summarize(sessions) {
  return {
    sessions: sessions.length,
    trainingDays: new Set(sessions.map((s) => toVNDateString(s.endTime))).size,
    totalMinutes: Math.round(sum(sessions.map((s) => s.durationMinutes))),
    totalCalories: Math.round(sum(sessions.map((s) => s.actualCalories))),
    totalSets: sum(sessions.map((s) => s.completedSets)),
    totalReps: sum(sessions.map((s) => s.completedReps)),
    avgDifficulty: avg(sessions.map((s) => s.perceivedDifficulty)),
    avgPerformance: avg(sessions.map((s) => s.performanceScore)),
  };
}

/**
 * current vs previous period. `higherIsBetter` only tells the UI which
 * colour to use; `trend` is purely the direction of the number.
 */
function compare(current, previous, { higherIsBetter = true } = {}) {
  if (current === null || current === undefined) {
    return { value: null, previous: previous ?? null, change: null, changePercent: null, trend: "flat", higherIsBetter };
  }

  const prev = previous ?? null;
  const change = prev === null ? null : round1(current - prev);

  let changePercent = null;
  if (prev !== null) {
    if (prev === 0) changePercent = current === 0 ? 0 : null; // no baseline
    else changePercent = round1(((current - prev) / Math.abs(prev)) * 100);
  }

  let trend = "flat";
  if (change !== null && Math.abs(change) > 1e-9) trend = change > 0 ? "up" : "down";

  return { value: current, previous: prev, change, changePercent, trend, higherIsBetter };
}

/**
 * Day streak where planned rest days are valid.
 *
 * Walk the days backwards:
 *  - a day with a completed session counts +1
 *  - a planned rest day (no session) is neutral: it neither counts nor breaks
 *  - a planned workout day that was skipped/missed, or a day outside any plan,
 *    breaks the streak
 *  - today with no session yet is neutral (the day is not over)
 *
 * trainedDates: VN date strings with a completed session
 * planDays: [{ date: "YYYY-MM-DD", type: "workout" | "rest" }]
 */
function calcDayStreak(trainedDates, planDays, now = new Date()) {
  const trained = new Set(trainedDates);
  const planType = new Map(planDays.map((d) => [d.date, d.type]));
  const today = toVNDateString(now);

  const dayState = (date) => {
    if (trained.has(date)) return "trained";
    if (date === today) return "neutral";
    return planType.get(date) === "rest" ? "neutral" : "break";
  };

  const dates = [...trained].sort();
  if (!dates.length) return { current: 0, longest: 0 };

  // longest: forward scan from the first training day to today
  let longest = 0;
  let run = 0;
  for (let d = dayjs(dates[0]); !d.isAfter(dayjs(today)); d = d.add(1, "day")) {
    const state = dayState(d.format("YYYY-MM-DD"));
    if (state === "trained") {
      run++;
      longest = Math.max(longest, run);
    } else if (state === "break") {
      run = 0;
    }
  }

  // current: backward scan from today
  let current = 0;
  for (let d = dayjs(today); !d.isBefore(dayjs(dates[0])); d = d.subtract(1, "day")) {
    const state = dayState(d.format("YYYY-MM-DD"));
    if (state === "trained") current++;
    else if (state === "break") break;
  }

  return { current, longest };
}

const WEEK_STREAK_MIN_RATE = 80; // % of workout days completed

/**
 * Weekly streak: consecutive weekly plans with completion >= 80%.
 * The week still in progress is neutral unless it already reached the
 * threshold (so a Monday does not reset the streak).
 *
 * plans: [{ weekStartDate, weekEndDate, days: [{ type, completed }] }]
 */
function calcWeeklyStreak(plans, now = new Date(), minRate = WEEK_STREAK_MIN_RATE) {
  const weeks = [...plans]
    .filter((p) => p.weekStartDate)
    .sort((a, b) => new Date(a.weekStartDate) - new Date(b.weekStartDate))
    .map((p) => {
      const workout = (p.days || []).filter((d) => d.type === "workout");
      const done = workout.filter((d) => d.completed).length;
      const rate = workout.length ? (done / workout.length) * 100 : 0;
      const inProgress = now < new Date(p.weekEndDate || new Date(p.weekStartDate).getTime() + 7 * 86400000);
      return { rate, inProgress, ok: workout.length > 0 && rate >= minRate };
    });

  let longest = 0;
  let run = 0;
  weeks.forEach((w) => {
    if (w.ok) {
      run++;
      longest = Math.max(longest, run);
    } else if (!w.inProgress) {
      run = 0;
    }
  });

  let current = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i].ok) current++;
    else if (!weeks[i].inProgress) break;
  }

  return { current, longest, minRate };
}

function weekStartVN(date) {
  const d = dayjs(date).tz(TZ).startOf("day");
  const offset = (d.day() + 6) % 7; // Monday = 0
  return d.subtract(offset, "day").format("YYYY-MM-DD");
}

// =====================================
// 1. OVERVIEW (KPI cards with change vs previous period)
// =====================================

async function getOverview(userId, range) {
  const win = buildWindow(parseRange(range));

  const [current, previous, yearSessions, plans] = await Promise.all([
    fetchSessions(userId, win.from, win.to),
    fetchSessions(userId, win.prevFrom, win.prevTo),
    WorkoutSession.find({
      userId,
      completed: true,
      endTime: { $ne: null, $gte: dayjs().subtract(365, "day").toDate() },
    })
      .select("endTime")
      .lean(),
    WorkoutPlan.find({ userId })
      .select("weekStartDate weekEndDate days.date days.type days.completed")
      .lean(),
  ]);

  const cur = summarize(current);
  const prev = summarize(previous);

  const byDay = {};
  current.forEach((s) => {
    const key = toVNDateString(s.endTime);
    byDay[key] = (byDay[key] || 0) + (s.actualCalories || 0);
  });
  const best = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];

  return {
    range: win.days,
    from: toVNDateString(win.from),
    to: toVNDateString(new Date(win.to.getTime() - 1)),
    hasData: current.length > 0,
    metrics: {
      sessions: compare(cur.sessions, prev.sessions),
      trainingDays: compare(cur.trainingDays, prev.trainingDays),
      totalMinutes: compare(cur.totalMinutes, prev.totalMinutes),
      totalCalories: compare(cur.totalCalories, prev.totalCalories),
      totalSets: compare(cur.totalSets, prev.totalSets),
      totalReps: compare(cur.totalReps, prev.totalReps),
      // a lower perceived difficulty for the same work = getting fitter
      avgDifficulty: compare(cur.avgDifficulty, prev.avgDifficulty, { higherIsBetter: false }),
      avgPerformance: compare(cur.avgPerformance, prev.avgPerformance),
    },
    // day streak: planned rest days do not break it
    streak: calcDayStreak(
      yearSessions.map((s) => toVNDateString(s.endTime)),
      plans.flatMap((p) => p.days.map((d) => ({ date: toVNDateString(d.date), type: d.type })))
    ),
    // consecutive weeks with >= 80% of the plan completed
    weeklyStreak: calcWeeklyStreak(plans),
    bestDay: best ? { date: best[0], calories: Math.round(best[1]) } : null,
  };
}

// =====================================
// 2. TREND (line / bar chart over time)
// =====================================

async function getTrend(userId, range, groupBy) {
  const win = buildWindow(parseRange(range));
  const mode = groupBy === "week" || groupBy === "day" ? groupBy : win.days <= 30 ? "day" : "week";

  const sessions = await fetchSessions(userId, win.from, win.to);

  // Zero-filled buckets so the chart has no holes.
  const buckets = new Map();
  const keyOf = (date) => (mode === "day" ? toVNDateString(date) : weekStartVN(date));

  for (let i = 0; i < win.days; i++) {
    const key = keyOf(dayjs(win.from).add(i, "day").toDate());
    if (!buckets.has(key)) buckets.set(key, []);
  }

  sessions.forEach((s) => {
    const key = keyOf(s.endTime);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(s);
  });

  const points = [...buckets.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, list]) => ({
      date,
      sessions: list.length,
      trainingDays: new Set(list.map((s) => toVNDateString(s.endTime))).size,
      minutes: Math.round(sum(list.map((s) => s.durationMinutes))),
      calories: Math.round(sum(list.map((s) => s.actualCalories))),
      avgDifficulty: avg(list.map((s) => s.perceivedDifficulty)),
      avgPerformance: avg(list.map((s) => s.performanceScore)),
      avgFatigueImpact: avg(list.map((s) => s.fatigueImpact)),
    }));

  return { range: win.days, groupBy: mode, points };
}

// =====================================
// 3. BREAKDOWN (donut / bar charts)
// =====================================

// `key` is the raw value (stable, for the app to map); `name` is the
// Vietnamese label to display. Unknown keys fall back to the raw value.
function distribution(map, total, labels = {}) {
  return [...map.entries()]
    .map(([name, v]) => ({
      key: name,
      name: labels[name] || name,
      count: v.count,
      minutes: Math.round(v.minutes),
      percent: total ? Math.round((v.count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

function bump(map, key, minutes) {
  const cur = map.get(key) || { count: 0, minutes: 0 };
  cur.count += 1;
  cur.minutes += minutes || 0;
  map.set(key, cur);
}

// exerciseId -> Vietnamese name (sessions may hold an older English name)
async function viNames(ids) {
  if (!ids.length) return new Map();
  const docs = await Exercise.find({ exerciseId: { $in: ids }, name_vi: { $ne: "" } })
    .select("exerciseId name_vi")
    .lean();
  return new Map(docs.map((d) => [d.exerciseId, d.name_vi]));
}

async function getBreakdown(userId, range) {
  const win = buildWindow(parseRange(range));
  const sessions = await fetchSessions(userId, win.from, win.to);

  const muscles = new Map();
  const intensity = new Map();
  const focus = new Map();
  const exercises = new Map();

  sessions.forEach((s) => {
    (s.muscleGroups || []).filter(Boolean).forEach((m) => bump(muscles, m, s.durationMinutes));
    bump(intensity, s.intensity || "unknown", s.durationMinutes);
    if (s.focus) bump(focus, s.focus, s.durationMinutes);

    const ex = exercises.get(s.exerciseId) || {
      exerciseId: s.exerciseId,
      name: s.exerciseName,
      count: 0,
      calories: 0,
      performance: [],
    };
    ex.count += 1;
    ex.calories += s.actualCalories || 0;
    ex.performance.push(s.performanceScore);
    exercises.set(s.exerciseId, ex);
  });

  const nameVi = await viNames([...exercises.keys()]);

  return {
    range: win.days,
    totalSessions: sessions.length,
    muscleGroups: distribution(muscles, sum([...muscles.values()].map((v) => v.count)), MUSCLE_BY_NAME_VI),
    intensity: distribution(intensity, sessions.length, INTENSITY_VI),
    focus: distribution(focus, sessions.length, FOCUS_VI),
    topExercises: [...exercises.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((e) => ({
        exerciseId: e.exerciseId,
        name: nameVi.get(e.exerciseId) || e.name,
        count: e.count,
        calories: Math.round(e.calories),
        avgPerformance: avg(e.performance),
      })),
  };
}

// =====================================
// 4. EXERCISE PROGRESS (is the user getting better at one exercise?)
// =====================================

async function getExerciseProgress(userId, { exerciseId, range } = {}) {
  const win = buildWindow(parseRange(range || 90));

  const sessions = await fetchSessions(userId, win.from, win.to);

  // No exerciseId: list of exercises to pick from.
  if (!exerciseId) {
    const map = new Map();
    sessions.forEach((s) => {
      const e = map.get(s.exerciseId) || { exerciseId: s.exerciseId, name: s.exerciseName, count: 0 };
      e.count += 1;
      map.set(s.exerciseId, e);
    });
    const nameVi = await viNames([...map.keys()]);
    const exercises = [...map.values()]
      .map((e) => ({ ...e, name: nameVi.get(e.exerciseId) || e.name }))
      .sort((a, b) => b.count - a.count);
    return { range: win.days, exercises };
  }

  const list = sessions.filter((s) => s.exerciseId === Number(exerciseId));

  const points = list.map((s) => ({
    date: toVNDateString(s.endTime),
    sets: s.completedSets,
    reps: s.completedReps,
    durationMinutes: s.durationMinutes,
    calories: s.actualCalories,
    difficulty: s.perceivedDifficulty,
    performance: s.performanceScore,
  }));

  let change = null;
  if (points.length >= 2) {
    const first = points[0];
    const last = points[points.length - 1];
    change = {
      reps: compare(last.reps, first.reps),
      performance: compare(last.performance, first.performance),
      difficulty: compare(last.difficulty, first.difficulty, { higherIsBetter: false }),
    };
  }

  return {
    range: win.days,
    exerciseId: Number(exerciseId),
    name: (await viNames([Number(exerciseId)])).get(Number(exerciseId)) || list[0]?.exerciseName || "",
    points,
    change, // first session vs latest session in the range
  };
}

// =====================================
// 5. PLAN ADHERENCE (weekly completion rate)
// =====================================

async function getPlanAdherence(userId, weeks = 8) {
  const limit = Math.min(Math.max(parseInt(weeks, 10) || 8, 1), 26);

  const plans = await WorkoutPlan.find({ userId })
    .sort({ currentWeek: -1 })
    .limit(limit)
    .select("currentWeek weekStartDate weekEndDate weeklyTargetCalories weeklyEstimatedCalories days.type days.completed days.skipped isActive")
    .lean();

  const burned = plans.length
    ? await WorkoutSession.aggregate([
        { $match: { userId, completed: true, planId: { $in: plans.map((p) => p._id) } } },
        { $group: { _id: "$planId", calories: { $sum: "$actualCalories" } } },
      ])
    : [];
  const burnedByPlan = new Map(burned.map((b) => [String(b._id), Math.round(b.calories)]));

  const weeksData = plans
    .map((p) => {
      const workoutDays = p.days.filter((d) => d.type === "workout");
      const completed = workoutDays.filter((d) => d.completed).length;
      const skipped = workoutDays.filter((d) => d.skipped).length;

      return {
        week: p.currentWeek,
        weekStartDate: p.weekStartDate ? toVNDateString(p.weekStartDate) : null,
        isActive: p.isActive,
        workoutDays: workoutDays.length,
        completedDays: completed,
        skippedDays: skipped,
        completionRate: workoutDays.length ? Math.round((completed / workoutDays.length) * 100) : 0,
        targetCalories: p.weeklyTargetCalories || 0,
        plannedCalories: p.weeklyEstimatedCalories || 0,
        burnedCalories: burnedByPlan.get(String(p._id)) || 0,
      };
    })
    .sort((a, b) => a.week - b.week);

  return {
    weeks: weeksData,
    averageCompletionRate: weeksData.length
      ? Math.round(sum(weeksData.map((w) => w.completionRate)) / weeksData.length)
      : 0,
  };
}

// =====================================
// 6. STATE HISTORY (readiness / fatigue / recovery over time)
// =====================================
// Built from the adaptation log already stored in each plan: no new
// collection needed, but points only exist on days adaptPlan ran.

async function getStateHistory(userId, range) {
  const win = buildWindow(parseRange(range || 90));

  const plans = await WorkoutPlan.find({ userId, "adaptations.at": { $gte: win.from } })
    .select("adaptations")
    .lean();

  const byDay = new Map(); // keep the last log entry of each day

  plans.forEach((p) => {
    (p.adaptations || []).forEach((a) => {
      if (!a.at || a.at < win.from || a.at >= win.to) return;
      if (a.readinessScore == null && a.fatigueScore == null && a.recoveryScore == null) return;

      const date = toVNDateString(a.at);
      const existing = byDay.get(date);
      if (!existing || existing.at < a.at) byDay.set(date, a);
    });
  });

  const points = [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, a]) => ({
      date,
      readiness: a.readinessScore ?? null,
      fatigue: a.fatigueScore ?? null,
      recovery: a.recoveryScore ?? null,
      status: a.status || null,
      statusLabel: STATUS_VI[a.status] || a.status || null,
      action: a.action || null,
    }));

  return { range: win.days, points };
}

module.exports = {
  getOverview,
  getTrend,
  getBreakdown,
  getExerciseProgress,
  getPlanAdherence,
  getStateHistory,
  // exported for tests
  compare,
  calcDayStreak,
  calcWeeklyStreak,
};

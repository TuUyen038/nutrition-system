const test = require("node:test");
const assert = require("node:assert/strict");

const { safetyProfile, capIntensity, fitToMinutes } = require("../services/workoutSafety");
const { decideAdaptation } = require("../services/adaptivePlan.service");

const READY = { status: "ready", isColdStart: false, readinessScore: 8.5, fatigueScore: 3, recoveryScore: 8, performanceScore: 8, daysSinceLastSession: 2 };
const WEEK = { skippedWorkoutDays: 0, completedWorkoutDays: 1 };

test("older adult and limitations make a cautious profile", () => {
  assert.equal(safetyProfile({ age: 70 }).noIncrease, true);
  assert.equal(safetyProfile({ age: 30 }).noIncrease, false);
  const knee = safetyProfile({ age: 30, limitations: ["Knee_Pain"] });
  assert.deepEqual(knee.avoidGroups, ["quads"]);
  assert.equal(knee.noHighImpact, true);
  assert.equal(knee.maxIntensity, "moderate");
});

test("capIntensity never raises intensity", () => {
  assert.equal(capIntensity("vigorous", "moderate"), "moderate");
  assert.equal(capIntensity("light", "moderate"), "light");
  assert.equal(capIntensity("vigorous", null), "vigorous");
});

test("fitToMinutes drops exercises, then shortens, keeping at least 2", async () => {
  const four = [{ duration: 10 }, { duration: 9 }, { duration: 8 }, { duration: 7 }];
  assert.equal((await fitToMinutes(four, 20)).length, 2);
  const short = await fitToMinutes(four, 12, async () => 1);
  assert.equal(short.length, 2);
  assert.ok(short.reduce((t, d) => t + d.duration, 0) <= 12);
  assert.equal(await fitToMinutes(four, null), four);
});

test("ready user increases, but not with a limitation", () => {
  assert.equal(decideAdaptation({ state: READY, todayActivity: null, weeklyActiveMinutes: 100, weekProgress: WEEK, user: { age: 30 } }).action, "increase");
  assert.equal(decideAdaptation({ state: READY, todayActivity: null, weeklyActiveMinutes: 100, weekProgress: WEEK, user: { age: 52, limitations: ["hypertension"] } }).action, "maintain");
});

test("teen above the adult WHO ceiling can still increase", () => {
  const args = { state: READY, todayActivity: null, weeklyActiveMinutes: 315, weekProgress: WEEK };
  assert.equal(decideAdaptation({ ...args, user: { age: 35 } }).action, "maintain");
  assert.equal(decideAdaptation({ ...args, user: { age: 15 } }).action, "increase");
});

test("long break or a week of short sleep reduces intensity", () => {
  const base = { todayActivity: null, weeklyActiveMinutes: 100, weekProgress: WEEK, user: { age: 30 } };
  assert.equal(decideAdaptation({ ...base, state: { ...READY, daysSinceLastSession: 21 } }).action, "reduce_intensity");
  assert.equal(decideAdaptation({ ...base, state: READY, avgSleep: { minutes: 320, days: 7 } }).action, "reduce_intensity");
  assert.equal(decideAdaptation({ ...base, state: READY, avgSleep: { minutes: 320, days: 2 } }).action, "increase");
});

const express = require("express");
const router = express.Router();

const controller = require("../controllers/workoutStats.controller");
const { authenticate } = require("../middlewares/auth");

router.use(authenticate);

// range = 7 | 30 | 90 | 180 | 365 (days, default 30)

// KPI cards: sessions, minutes, kcal, difficulty, performance vs previous period + streak
router.get("/overview", controller.getOverview);

// Line/bar chart over time. ?range=30&groupBy=day|week (auto: day <= 30 days, else week)
router.get("/trend", controller.getTrend);

// Donut/bar charts: muscle groups, intensity, focus, top exercises
router.get("/breakdown", controller.getBreakdown);

// ?exerciseId=91&range=90 -> progress of one exercise. Without exerciseId: list to pick from.
router.get("/exercise-progress", controller.getExerciseProgress);

// ?weeks=8 -> completion rate and calories per weekly plan
router.get("/plan-adherence", controller.getPlanAdherence);

// Readiness / fatigue / recovery over time (from the plan adaptation log)
router.get("/state-history", controller.getStateHistory);

module.exports = router;

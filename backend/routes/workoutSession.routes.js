const express = require("express");
const router = express.Router();

const {
  startWorkout,
  stopWorkout,
  completeWorkout,
  getTodayKcal,
  getWorkoutHistoryController,
} = require("../controllers/workoutSession.controller");

const { authenticate } = require("../middlewares/auth");
const { auditRequest } = require("../middlewares/auditLog");

// All routes require authentication
router.use(authenticate);

router.post("/start", auditRequest("CREATE", "WorkoutSession"), startWorkout);
router.post("/stop", auditRequest("UPDATE", "WorkoutSession"), stopWorkout);
router.post("/complete", auditRequest("UPDATE", "WorkoutSession"), completeWorkout); // Alias for stop - calculates calories
router.get("/today-kcal", getTodayKcal);
router.get("/history", getWorkoutHistoryController);

module.exports = router;

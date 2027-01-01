const workoutSessionService = require(
  "../services/workoutSession.service"
);

async function getWorkoutHistoryController(req, res) {
  try {
    const userId = req.user._id;
    const { page = 1, limit = 20 } = req.query;

    const result = await workoutSessionService.getWorkoutHistory(userId, {
      page: Number(page),
      limit: Number(limit),
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    console.error("[getWorkoutHistoryController] Error:", err);

    return res.status(500).json({
      success: false,
      message: err.message || "Internal server error",
    });
  }
}

/**
 * ============================================
 * START WORKOUT
 * ============================================
 */
const startWorkout = async (req, res) => {
  try {
    // userId comes from the token, never from the body (a body userId
    // let any logged-in user start a session for someone else).
    const userId = req.user._id;

    const {
      planId,
      day,
      exerciseId,
      force,
    } = req.body;

    if (
      !planId ||
      !day ||
      !exerciseId
    ) {
      return res.status(400).json({
        success: false,
        message:
          "planId, day, exerciseId are required",
      });
    }

    const session =
      await workoutSessionService.startWorkout({
        userId,
        planId,
        day,
        exerciseId,
        force: force === true,
      });

    return res.json({
      success: true,
      data: session,
    });
  } catch (error) {
    console.error(
      "startWorkout error:",
      error
    );

    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
      ...(error.code && { code: error.code }),
      ...(error.details && { activeSession: error.details }),
    });
  }
};

/**
 * ============================================
 * STOP WORKOUT
 * ============================================
 */
const stopWorkout = async (req, res) => {
  try {
    const {
      sessionId,
      completedSets,
      completedReps,
      perceivedDifficulty,
    } = req.body;

    if (
      !sessionId ||
      completedSets == null ||
      completedReps == null ||
      perceivedDifficulty == null
    ) {
      return res.status(400).json({
        success: false,
        message:
          "sessionId, completedSets, completedReps, perceivedDifficulty are required",
      });
    }

    const session =
      await workoutSessionService.stopWorkout({
        userId: req.user._id,
        sessionId,
        completedSets,
        completedReps,
        perceivedDifficulty,
      });

    return res.json({
      success: true,
      data: session,
      message:
        "Workout completed successfully",
    });
  } catch (error) {
    console.error(
      "stopWorkout error:",
      error
    );

    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * ============================================
 * COMPLETE WORKOUT
 * ============================================
 * Alias for stopWorkout
 */
const completeWorkout = async (
  req,
  res
) => {
  return stopWorkout(req, res);
};

/**
 * ============================================
 * GET TODAY KCAL
 * ============================================
 */
const getTodayKcal = async (
  req,
  res
) => {
  try {
    const userId = req.user._id;

    const result =
      await workoutSessionService.getTodayKcal(
        userId
      );

    return res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error(
      "getTodayKcal error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Error retrieving today's kcal",
    });
  }
};

module.exports = {
  startWorkout,
  stopWorkout,
  completeWorkout,
  getTodayKcal,
  getWorkoutHistoryController,
};
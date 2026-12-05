const statsService = require("../services/workoutStats.service");

// userId always comes from the token, never from the query.
function handler(name, fn) {
  return async (req, res) => {
    try {
      const data = await fn(req.user._id, req.query);
      return res.json({ success: true, data });
    } catch (error) {
      console.error(`[WorkoutStats] ${name}:`, error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to get workout statistics",
      });
    }
  };
}

module.exports = {
  getOverview: handler("overview", (id, q) => statsService.getOverview(id, q.range)),
  getTrend: handler("trend", (id, q) => statsService.getTrend(id, q.range, q.groupBy)),
  getBreakdown: handler("breakdown", (id, q) => statsService.getBreakdown(id, q.range)),
  getExerciseProgress: handler("exercise-progress", (id, q) =>
    statsService.getExerciseProgress(id, { exerciseId: q.exerciseId, range: q.range })
  ),
  getPlanAdherence: handler("plan-adherence", (id, q) => statsService.getPlanAdherence(id, q.weeks)),
  getStateHistory: handler("state-history", (id, q) => statsService.getStateHistory(id, q.range)),
};

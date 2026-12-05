const express = require("express");
const router = express.Router();
const { authenticate } = require('../middlewares/auth');
const { auditRequest } = require('../middlewares/auditLog');
const {
  getMealHistoryController,
  getMealStatsController,
  getDayMealsController,
  deleteMealLogController,
  deleteMealLogsByDateController,
} = require("../controllers/mealLog.controller");

// ─────────────────────────────────────────────────────────────
// Protect tất cả routes với authentication
// ─────────────────────────────────────────────────────────────
router.use(authenticate);

// ─────────────────────────────────────────────────────────────
// GET - QUERY
// ─────────────────────────────────────────────────────────────

/**
 * GET /api/meal-logs/history?days=7&page=1&limit=20
 * Lấy lịch sử ăn uống với pagination
 */
router.get("/", getMealHistoryController);

/**
 * GET /api/meal-logs/stats?days=7
 * Lấy thống kê dinh dưỡng
 */
router.get("/stats", getMealStatsController);

/**
 * GET /api/meal-logs/day/:date
 * Lấy meals của 1 ngày nhất định
 */
router.get("/day/:date", getDayMealsController);

// ─────────────────────────────────────────────────────────────
// DELETE
// ─────────────────────────────────────────────────────────────

/**
 * DELETE /api/meal-logs/:recipeName/:date
 * Xóa 1 meal log (khi uncheck recipe)
 */
/**
 * DELETE /api/meal-logs/date/:date
 * Xóa tất cả meal logs của 1 ngày (khi reset)
 * Must be registered before /:recipeName/:date.
 */
router.delete("/date/:date", auditRequest("DELETE", "MealLog"), deleteMealLogsByDateController);
router.delete("/:recipeName/:date", auditRequest("DELETE", "MealLog"), deleteMealLogController);

module.exports = router;

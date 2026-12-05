const express = require("express");
const router = express.Router();
const exerciseController = require("../controllers/exercise.controller");
const { authenticate, authorize } = require("../middlewares/auth");
const { auditRequest, requireAuditReason } = require("../middlewares/auditLog");

router.post(
  "/",
  authenticate,
  authorize("ADMIN"),
  auditRequest("CREATE", "Exercise"),
  exerciseController.createExercise,
);
router.put(
  "/:id",
  authenticate,
  authorize("ADMIN"),
  auditRequest("UPDATE", "Exercise"),
  exerciseController.updateExercise,
);
router.delete(
  "/:id",
  authenticate,
  authorize("ADMIN"),
  requireAuditReason(),
  exerciseController.deleteExercise,
);

router.post(
  "/import",
  authenticate,
  authorize("ADMIN"),
  auditRequest("CREATE", "Exercise"),
  exerciseController.importExercises,
);
router.get("/", exerciseController.getExercises); // filter by categoryId, muscleIds, equipmentIds via query params
router.get("/:id", exerciseController.getExerciseById);

// Batch endpoint - must be before /:id to avoid conflict
router.post("/batch", exerciseController.getExercisesBatch);

module.exports = router;

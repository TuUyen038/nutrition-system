const express = require("express");
const router = express.Router();
const exerciseController = require("../controllers/exercise.controller");
const { authenticate, authorize } = require("../middlewares/auth");
const { auditRequest } = require("../middlewares/auditLog");
const {
  validateExerciseId,
  validateCreateExercise,
  validateUpdateExercise,
  validateDeleteExercise,
} = require("../validators/exercise.validator");

// This router is mounted on both /exercises and /exercise (index.routes.js),
// so the guards below cover both prefixes.
//
// Admin routes: auditRequest runs right after the role check so rejected
// payloads from an admin are recorded too, not only successful writes.

router.post(
  "/import",
  authenticate,
  authorize("ADMIN"),
  auditRequest("CREATE", "Exercise"),
  exerciseController.importExercises,
);
router.post(
  "/",
  authenticate,
  authorize("ADMIN"),
  auditRequest("CREATE", "Exercise"),
  validateCreateExercise,
  exerciseController.createExercise,
);
router.put(
  "/:id",
  authenticate,
  authorize("ADMIN"),
  auditRequest("UPDATE", "Exercise"),
  validateExerciseId,
  validateUpdateExercise,
  exerciseController.updateExercise,
);
router.delete(
  "/:id",
  authenticate,
  authorize("ADMIN"),
  auditRequest("DELETE", "Exercise"),
  validateExerciseId,
  validateDeleteExercise,
  exerciseController.deleteExercise,
);

// Public reads
router.get("/", exerciseController.getExercises); // filter by categoryId, muscleIds, equipmentIds via query params
router.post("/batch", exerciseController.getExercisesBatch);
router.get("/:id", exerciseController.getExerciseById);

module.exports = router;

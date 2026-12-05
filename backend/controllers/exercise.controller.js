const exerciseService = require("../services/exercise.service");
const exerciseMetadataService = require("../services/exerciseMetadata.service");
const { localizeExercise, resolveLang } = require("../utils/exerciseTranslations");
const { logAction } = require("../middlewares/auditLog");

const ENUM_FIELDS = {
  activityType: [
    "strength_training",
    "calisthenics",
    "cardio_machine",
    "hiit",
    "aerobic_dance",
    "yoga_stretching",
    "functional_training",
  ],
  difficulty: ["beginner", "intermediate", "advanced"],
  exerciseType: ["compound", "isolation", "cardio", "mobility", "stretching"],
  impactLevel: ["low", "medium", "high"],
};

const STRING_FIELDS = [
  "name",
  "name_vi",
  "description",
  "description_vi",
  "category",
];
const ARRAY_FIELDS = ["muscles", "muscles_secondary", "equipment", "images", "videos", "suitableGoals", "avoidFor"];

function parseExercisePayload(body, { creating = false } = {}) {
  const data = {};
  if (creating) {
    const exerciseId = Number(body.exerciseId);
    if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
      return { error: "Exercise ID phải là số nguyên dương." };
    }
    data.exerciseId = exerciseId;
  }

  if (creating || body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return { error: "Tên bài tập (tiếng Anh) là bắt buộc." };
    }
    data.name = body.name.trim();
  }

  STRING_FIELDS.filter((field) => field !== "name").forEach((field) => {
    if (body[field] !== undefined) {
      data[field] = field.startsWith("description") ? String(body[field]) : String(body[field]).trim();
    }
  });

  if (body.categoryId !== undefined) {
    if (body.categoryId === "" || body.categoryId === null) {
      data.categoryId = null;
    } else {
      const categoryId = Number(body.categoryId);
      if (!Number.isInteger(categoryId) || categoryId < 0) {
        return { error: "Category ID phải là số nguyên không âm." };
      }
      data.categoryId = categoryId;
    }
  }

  for (const [field, values] of Object.entries(ENUM_FIELDS)) {
    if (body[field] !== undefined) {
      if (body[field] === "") {
        data[field] = null;
        continue;
      }
      if (!values.includes(body[field])) {
        return { error: `${field} không hợp lệ.` };
      }
      data[field] = body[field];
    }
  }

  if (body.fatigueScore !== undefined) {
    if (body.fatigueScore === "" || body.fatigueScore === null) {
      data.fatigueScore = null;
    } else {
      const fatigueScore = Number(body.fatigueScore);
      if (!Number.isFinite(fatigueScore) || fatigueScore < 1 || fatigueScore > 10) {
        return { error: "Fatigue Score phải nằm trong khoảng 1 đến 10." };
      }
      data.fatigueScore = fatigueScore;
    }
  }

  for (const field of ARRAY_FIELDS) {
    if (body[field] === undefined) continue;
    if (!Array.isArray(body[field])) {
      return { error: `${field} phải là một danh sách.` };
    }
    data[field] = body[field].map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") {
        const normalized = { ...item };
        if (typeof normalized.name === "string") normalized.name = normalized.name.trim();
        return normalized;
      }
      return item;
    }).filter((item) => (typeof item === "string" ? item.length > 0 : item));
  }

  return { data };
}

/**
 * ============================================
 * EXERCISE CONTROLLER
 * ============================================
 * Handles exercise-related HTTP requests
 * Includes batch endpoint for optimization
 */

async function importExercises(req, res) {
  try {
    // STEP 1: Import exercises from wger API
    const result = await exerciseService.importExercisesFromWger();

    // STEP 2: Enrich exercise metadata (difficulty, type, impact, fatigue)
    await exerciseMetadataService.enrichExerciseMetadata();

    return res.status(201).json({
      success: true,
      message: "Exercises imported and metadata enriched successfully",
      data: result,
    });
  } catch (error) {
    console.error("[Exercise Controller] importExercises error", error.message || error);
    return res.status(500).json({
      success: false,
      message: "Failed to import exercises",
      error: error.message || "Unknown error",
    });
  }
}

async function getAllExercises(req, res) {
  try {
    const lang = resolveLang(req.query);
    const exercises = await exerciseService.getAllExercises();

    return res.status(200).json(exercises.map((e) => localizeExercise(e, lang)));
  } catch (error) {
    console.error("[Exercise Controller] getAllExercises error", error.message || error);
    return res.status(500).json({ success: false, message: "Failed to fetch exercises", error: error.message || "Unknown error" });
  }
}

async function getExerciseById(req, res) {
  try {
    const exerciseId = Number(req.params.id);

    if (!exerciseId) {
      return res.status(400).json({ success: false, message: "Invalid exercise ID" });
    }

    const exercise = await exerciseService.getExerciseById(exerciseId);

    if (!exercise) {
      return res.status(404).json({ success: false, message: "Exercise not found" });
    }

    return res.status(200).json(localizeExercise(exercise, resolveLang(req.query)));
  } catch (error) {
    console.error("[Exercise Controller] getExerciseById error", error.message || error);
    return res.status(500).json({ success: false, message: "Failed to fetch exercise", error: error.message || "Unknown error" });
  }
}

async function getExercises(req, res) {
  try {
    const filters = {
      categoryId: req.query.categoryId,
      muscleIds: req.query.muscleIds,
      equipmentIds: req.query.equipmentIds,
      search: req.query.search,
      activityType: req.query.activityType,
      difficulty: req.query.difficulty,
      exerciseType: req.query.exerciseType,
      impactLevel: req.query.impactLevel,
      video: req.query.video,
    };

    const exercises = await exerciseService.findExercises(filters);
    return res.status(200).json(exercises.map((e) => localizeExercise(e, resolveLang(req.query))));
  } catch (error) {
    console.error("[Exercise Controller] getExercises error:", error.message || error);
    return res.status(500).json({ success: false, message: "Failed to fetch exercises", error: error.message || "Unknown error" });
  }
}

async function createExercise(req, res) {
  const { data, error } = parseExercisePayload(req.body, { creating: true });
  if (error) return res.status(400).json({ success: false, message: error });

  try {
    const exercise = await exerciseService.createExercise(data);
    return res.status(201).json(localizeExercise(exercise, resolveLang(req.query)));
  } catch (err) {
    console.error("[Exercise Controller] createExercise error:", err.message || err);
    if (err.code === 11000) return res.status(409).json({ success: false, message: "Exercise ID đã tồn tại." });
    if (err.name === "ValidationError" || err.name === "CastError") return res.status(400).json({ success: false, message: err.message });
    return res.status(500).json({ success: false, message: "Không thể tạo bài tập.", error: err.message || "Unknown error" });
  }
}

async function updateExercise(req, res) {
  const exerciseId = Number(req.params.id);
  if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
    return res.status(400).json({ success: false, message: "Exercise ID không hợp lệ." });
  }
  const { data, error } = parseExercisePayload(req.body);
  if (error) return res.status(400).json({ success: false, message: error });
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ success: false, message: "Không có thông tin nào để cập nhật." });
  }

  try {
    const exercise = await exerciseService.updateExercise(exerciseId, data);
    if (!exercise) return res.status(404).json({ success: false, message: "Không tìm thấy bài tập." });
    return res.status(200).json(localizeExercise(exercise, resolveLang(req.query)));
  } catch (err) {
    console.error("[Exercise Controller] updateExercise error:", err.message || err);
    if (err.name === "ValidationError" || err.name === "CastError") return res.status(400).json({ success: false, message: err.message });
    return res.status(500).json({ success: false, message: "Không thể cập nhật bài tập.", error: err.message || "Unknown error" });
  }
}

async function deleteExercise(req, res) {
  const exerciseId = Number(req.params.id);
  if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
    return res.status(400).json({ success: false, message: "Exercise ID không hợp lệ." });
  }

  try {
    const exercise = await exerciseService.deleteExercise(exerciseId);
    if (!exercise) return res.status(404).json({ success: false, message: "Không tìm thấy bài tập." });
    await logAction(
      req,
      "DELETE",
      "Exercise",
      exercise._id,
      exercise,
      null,
      req.body.reason,
    );
    return res.status(200).json({ success: true, message: "Đã xóa bài tập." });
  } catch (err) {
    console.error("[Exercise Controller] deleteExercise error:", err.message || err);
    return res.status(500).json({ success: false, message: "Không thể xóa bài tập.", error: err.message || "Unknown error" });
  }
}

/**
 * POST /exercises/batch
 * Batch fetch exercises by IDs
 * Optimized: single DB query for multiple exercises
 * Input: { ids: number[] }
 * Output: Full exercise data list
 */
async function getExercisesBatch(req, res) {
  try {
    const { ids } = req.body;

    // Validate input
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid input: ids must be a non-empty array",
      });
    }

    // Deduplicate IDs
    const uniqueIds = [...new Set(ids.map((id) => Number(id)))];

    // Limit max IDs to prevent performance issues
    if (uniqueIds.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Maximum 100 exercise IDs allowed per request",
      });
    }

    // Single optimized query
    const exercises = await exerciseService.getExercisesByIds(uniqueIds);

    return res.json({
      success: true,
      data: exercises.map((e) => localizeExercise(e, resolveLang(req.query))),
      meta: {
        requested: uniqueIds.length,
        returned: exercises.length,
      },
    });
  } catch (error) {
    console.error("[Exercise Controller] getExercisesBatch error:", error.message || error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch exercises",
      error: error.message || "Unknown error",
    });
  }
}

module.exports = {
  importExercises,
  getExercises,
  getExerciseById,
  getExercisesBatch,
  createExercise,
  updateExercise,
  deleteExercise,
};

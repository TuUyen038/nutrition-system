const axios = require("axios");
const Exercise = require("../models/Exercise");

const EXERCISE_API_URL = "https://wger.de/api/v2/exerciseinfo/";

async function fetchAllExerciseInfo() {
  const exercises = [];
  let nextUrl = EXERCISE_API_URL;
  let page = 1;

  while (nextUrl) {
    const response = await axios.get(nextUrl);
    const data = response.data;

    console.log(`[Exercise Import] Exercise page ${page}: ${nextUrl}`);

    if (Array.isArray(data.results)) {
      exercises.push(...data.results);
    }

    nextUrl = data.next;
    page += 1;
  }

  return exercises;
}

function getEnglishTranslation(translations) {
  if (!Array.isArray(translations)) return { name: "", description: "" };
  const translation = translations.find((t) => Number(t.language) === 2);
  return {
    name: translation?.name || "",
    description: translation?.description || "",
  };
}

function transformExercise(raw) {
  const translated = getEnglishTranslation(raw.translations);

  const categoryId = raw.category?.id ?? (typeof raw.category === "number" ? raw.category : null);
  const categoryName = raw.category?.name ?? (typeof raw.category === "string" ? raw.category : "");

  return {
    exerciseId: raw.id,
    name: translated.name || "",
    description: translated.description || "",
    categoryId,
    category: categoryName,
    muscles: raw.muscles?.map((m) => ({
      id: m.id,
      name: m.name,
      name_en: m.name_en,
    })) || [],
    muscles_secondary: raw.muscles_secondary?.map((m) => ({
      id: m.id,
      name: m.name,
      name_en: m.name_en,
    })) || [],
    equipment: raw.equipment?.map((e) => ({
      id: e.id,
      name: e.name,
    })) || [],
    images: raw.images?.map((i) => i.image) || [],
    videos: raw.videos?.map((v) => v.video) || [],
  };
}

async function importExercisesFromWger() {
  try {
    const rawExercises = await fetchAllExerciseInfo();

    const transformed = rawExercises.map((raw) => transformExercise(raw));

    if (transformed.length === 0) {
      console.log("[Exercise Import] No exercises found in wger response");
      return {
        imported: 0,
        totalFetched: 0,
      };
    }

    const operations = transformed.map((item) => ({
      updateOne: {
        filter: { exerciseId: item.exerciseId },
        update: { $set: item },
        upsert: true,
      },
    }));

    const bulkResult = await Exercise.bulkWrite(operations, { ordered: false });

    const inserted = bulkResult.upsertedCount || 0;
    const modified = bulkResult.modifiedCount || 0;
    const total = transformed.length;

    console.log(`[Exercise Import] Completed: total fetched=${total}, inserted=${inserted}, updated=${modified}`);

    return {
      imported: total,
      inserted,
      updated: modified,
      totalFetched: total,
    };
  } catch (error) {
    console.error("[Exercise Import] Failed", error);
    throw error;
  }
}

// Documents created before isActive existed have no value: treat as active.
const ACTIVE_FILTER = Object.freeze({ isActive: { $ne: false } });

async function findExercises(filters = {}) {
  const query = filters.includeInactive ? {} : { ...ACTIVE_FILTER };

  if (filters.search && String(filters.search).trim()) {
    const search = String(filters.search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.$or = [
      { name: { $regex: search, $options: "i" } },
      { name_vi: { $regex: search, $options: "i" } },
      { description: { $regex: search, $options: "i" } },
      { description_vi: { $regex: search, $options: "i" } },
    ];
  }

  if (filters.activityType) query.activityType = filters.activityType;
  if (filters.difficulty) query.difficulty = filters.difficulty;
  if (filters.exerciseType) query.exerciseType = filters.exerciseType;
  if (filters.impactLevel) query.impactLevel = filters.impactLevel;

  if (filters.video === "yes") {
    query.videos = { $elemMatch: { $nin: ["", null] } };
  } else if (filters.video === "no") {
    query.$and = [{ $nor: [{ videos: { $elemMatch: { $nin: ["", null] } } }] }];
  }

  if (filters.categoryId !== undefined && filters.categoryId !== null && filters.categoryId !== "") {
    query.categoryId = Number(filters.categoryId);
  }

  if (filters.muscleIds) {
    const muscleIds = Array.isArray(filters.muscleIds)
      ? filters.muscleIds.map((v) => Number(v)).filter((v) => !Number.isNaN(v))
      : String(filters.muscleIds).split(",").map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
    if (muscleIds.length) {
      query["muscles.id"] = { $in: muscleIds };
    }
  }

  if (filters.equipmentIds) {
    const equipmentIds = Array.isArray(filters.equipmentIds)
      ? filters.equipmentIds.map((v) => Number(v)).filter((v) => !Number.isNaN(v))
      : String(filters.equipmentIds).split(",").map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
    if (equipmentIds.length) {
      query["equipment.id"] = { $in: equipmentIds };
    }
  }

  return Exercise.find(query).sort({ exerciseId: 1 }).lean();
}

async function getAllExercises() {
  return findExercises();
}

async function getExerciseById(exerciseId) {
  return Exercise.findOne({ exerciseId }).lean();
}

async function createExercise(exerciseData) {
  const lastExercise = await Exercise.findOne().sort({ exerciseId: -1 }).select("exerciseId").lean();
  const nextExerciseId = Number(lastExercise?.exerciseId || 0) + 1;
  const exercise = await Exercise.create({ ...exerciseData, exerciseId: nextExerciseId });
  return exercise.toObject();
}

/**
 * Returns { before, after } (before is used for the audit log), or null when
 * the exercise does not exist. Setting isActive: true restores a soft-deleted
 * exercise and clears deletedAt.
 */
async function updateExercise(exerciseId, exerciseData) {
  const update = { ...exerciseData };
  if (update.isActive === true) update.deletedAt = null;
  if (update.isActive === false) update.deletedAt = new Date();

  const before = await Exercise.findOne({ exerciseId }).lean();
  if (!before) return null;
  const after = await Exercise.findOneAndUpdate(
    { exerciseId },
    { $set: update },
    { new: true, runValidators: true },
  ).lean();
  return after ? { before, after } : null;
}

/**
 * Soft delete: hides the exercise from lists, search and recommendations but
 * keeps the document, so plans and history that reference it still resolve.
 * Returns { before, after }, or null when there is no active exercise.
 */
async function deleteExercise(exerciseId) {
  const before = await Exercise.findOneAndUpdate(
    { exerciseId, ...ACTIVE_FILTER },
    { $set: { isActive: false, deletedAt: new Date() } },
    { new: false },
  ).lean();
  if (!before) return null;
  return { before, after: { ...before, isActive: false } };
}

/**
 * Batch fetch exercises by IDs
 * Optimized: single DB query with $in operator
 * @param {number[]} ids - Array of exercise IDs
 * @returns {Promise<Array>} Array of exercises
 */
async function getExercisesByIds(ids) {
  if (!ids || ids.length === 0) {
    return [];
  }

  return Exercise.find({ exerciseId: { $in: ids } }).lean();
}

module.exports = {
  ACTIVE_FILTER,
  importExercisesFromWger,
  findExercises,
  getAllExercises,
  getExerciseById,
  createExercise,
  updateExercise,
  deleteExercise,
  getExercisesByIds,
};

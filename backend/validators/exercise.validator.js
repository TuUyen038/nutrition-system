const Joi = require("joi");

const ACTIVITY_TYPES = [
  "strength_training",
  "calisthenics",
  "cardio_machine",
  "hiit",
  "aerobic_dance",
  "yoga_stretching",
  "functional_training",
];
const DIFFICULTIES = ["beginner", "intermediate", "advanced"];
const EXERCISE_TYPES = ["compound", "isolation", "cardio", "mobility", "stretching"];
const IMPACT_LEVELS = ["low", "medium", "high"];

const objectIdPattern = /^[0-9a-fA-F]{24}$/;

// The admin form sends "" when a select or number field is cleared; those
// fields are stored as null (see clearEmpty below).
const NULLABLE_FIELDS = ["activityType", "difficulty", "exerciseType", "impactLevel", "fatigueScore"];
const optionalEnum = (values) => Joi.string().valid(...values).allow(null, "");

const trimmedString = (max) => Joi.string().trim().allow("").max(max);

// Muscles and equipment keep wger's numeric id when edited from an existing
// item; the admin form may also echo back the subdocument _id.
const namedItem = (extra = {}) =>
  Joi.object({
    _id: Joi.string().pattern(objectIdPattern),
    id: Joi.number().integer().allow(null),
    name: Joi.string().trim().min(1).max(200).required(),
    ...extra,
  });

const stringList = (max) =>
  Joi.array().items(Joi.string().trim().min(1).max(max)).max(50);

const baseFields = {
  name: trimmedString(200),
  name_vi: Joi.string().trim().min(1).max(200).messages({
    "string.empty": "Tên bài tập là bắt buộc.",
    "any.required": "Tên bài tập là bắt buộc.",
  }),
  description: Joi.string().allow("").max(10000),
  description_vi: Joi.string().allow("").max(10000),
  category: trimmedString(100),
  categoryId: Joi.number().integer().allow(null),

  muscles: Joi.array().items(namedItem({ name_en: Joi.string().trim().allow("") })).max(30),
  muscles_secondary: Joi.array().items(namedItem({ name_en: Joi.string().trim().allow("") })).max(30),
  equipment: Joi.array().items(namedItem()).max(30),
  images: Joi.array().items(Joi.string().trim().uri({ allowRelative: true })).max(30),
  videos: Joi.array().items(Joi.string().trim().uri({ allowRelative: true })).max(30),
  suitableGoals: stringList(50),
  avoidFor: stringList(50),

  activityType: optionalEnum(ACTIVITY_TYPES),
  difficulty: optionalEnum(DIFFICULTIES),
  exerciseType: optionalEnum(EXERCISE_TYPES),
  impactLevel: optionalEnum(IMPACT_LEVELS),
  fatigueScore: Joi.number().min(1).max(10).allow(null, "").messages({
    "number.min": "Fatigue Score phải nằm trong khoảng 1 đến 10.",
    "number.max": "Fatigue Score phải nằm trong khoảng 1 đến 10.",
  }),

  // Kept on the body so auditRequest can store it; not persisted.
  reason: Joi.string().trim().max(500),
};

// exerciseId is assigned by the server and never changes, so it is not
// accepted here (unknown keys are rejected).
const createSchema = Joi.object({
  ...baseFields,
  name_vi: baseFields.name_vi.required(),
  activityType: optionalEnum(ACTIVITY_TYPES).default("strength_training"),
});

// On update every field is optional (base fields carry no defaults, so
// nothing stored is overwritten unless sent), and isActive: true is how an
// admin restores a soft-deleted exercise.
const updateSchema = Joi.object({
  ...baseFields,
  isActive: Joi.boolean(),
})
  .or(...Object.keys(baseFields).filter((key) => key !== "reason"), "isActive")
  .messages({ "object.missing": "Không có thông tin nào để cập nhật." });

const deleteSchema = Joi.object({
  reason: Joi.string().trim().min(5).max(500).required().messages({
    "any.required": "Vui lòng nhập lý do từ 5 đến 500 ký tự để lưu audit log.",
    "string.empty": "Vui lòng nhập lý do từ 5 đến 500 ký tự để lưu audit log.",
    "string.min": "Vui lòng nhập lý do từ 5 đến 500 ký tự để lưu audit log.",
    "string.max": "Vui lòng nhập lý do từ 5 đến 500 ký tự để lưu audit log.",
  }),
});

const idParamSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    "number.base": "Exercise ID không hợp lệ.",
    "number.integer": "Exercise ID không hợp lệ.",
    "number.positive": "Exercise ID không hợp lệ.",
  }),
});

function sendError(res, error) {
  return res.status(400).json({
    success: false,
    message: error.details[0].message,
    errors: error.details.map((detail) => ({
      field: detail.path.join("."),
      message: detail.message,
    })),
  });
}

function clearEmpty(value) {
  for (const field of NULLABLE_FIELDS) {
    if (value[field] === "") value[field] = null;
  }
  return value;
}

function validate(schema, source = "body") {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[source] || {}, {
      abortEarly: false,
      convert: true,
    });
    if (error) return sendError(res, error);

    // Express 5 exposes req.query as a getter, so only body/params are reassigned.
    if (source === "params") req.params.id = value.id;
    else req[source] = clearEmpty(value);
    next();
  };
}

module.exports = {
  validateExerciseId: validate(idParamSchema, "params"),
  validateCreateExercise: validate(createSchema),
  validateUpdateExercise: validate(updateSchema),
  validateDeleteExercise: validate(deleteSchema),
  schemas: { createSchema, updateSchema, deleteSchema, idParamSchema },
};

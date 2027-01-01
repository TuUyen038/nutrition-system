const mongoose = require("mongoose");

const ExerciseSchema = new mongoose.Schema(
  {
    exerciseId: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      default: "",
    },
    description: {
      type: String,
      default: "",
    },
    // Vietnamese text (scripts/translate_exercises_vi.js). `name` stays
    // English on purpose: exerciseMetadata classifies by English keywords,
    // and a re-import from wger only touches the English fields.
    name_vi: {
      type: String,
      default: "",
    },
    description_vi: {
      type: String,
      default: "",
    },
    categoryId: {
      type: Number,
      default: null,
    },
    category: {
      type: String,
      default: "",
    },
    muscles: {
      type: [
        {
          id: Number,
          name: String,
          name_en: String,
        },
      ],
      default: [],
    },
    muscles_secondary: {
      type: [
        {
          id: Number,
          name: String,
          name_en: String,
        },
      ],
      default: [],
    },
    equipment: {
      type: [
        {
          id: Number,
          name: String,
        },
      ],
      default: [],
    },
    images: {
      type: [String],
      default: [],
    },
    activityType: {
      type: String,
      enum: [
        "strength_training",
        "calisthenics",
        "cardio_machine",
        "hiit",
        "aerobic_dance",
        "yoga_stretching",
        "functional_training"
      ],
      default: "strength_training",
      index: true,
    },
    difficulty: {
      type: String,
      enum: ["beginner", "intermediate", "advanced"],
    },
    exerciseType: {
      type: String,
      enum: [
        "compound",
        "isolation",
        "cardio",
        "mobility",
        "stretching",
      ],
    },
    impactLevel: {
      type: String,
      enum: ["low", "medium", "high"],
    },
    fatigueScore: Number,
    suitableGoals: [String],
    avoidFor: [String],
    videos: {
      type: [String],
      default: [],
    },
    // Soft delete: DELETE /exercises/:id sets this to false so workout plans,
    // sessions and stats that reference the exercise keep resolving it.
    // Documents imported before this field existed have no value and count
    // as active, so queries use { isActive: { $ne: false } }.
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const Exercise = mongoose.model("Exercise", ExerciseSchema);

module.exports = Exercise;

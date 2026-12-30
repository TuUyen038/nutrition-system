const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true},
    password: { type: String, required: true }, // Không trả về password khi query
    role: {
      type: String,
      enum: ["USER", "ADMIN"],
      default: "USER",
    },
    age: Number,
    gender: { type: String, enum: ["male", "female", "other"] },
    height: Number,
    weight: Number,
    goal: {
      type: String,
      enum: ["lose_weight", "maintain_weight", "gain_weight"],
    },
    fitnessLevel: {
      type: String,
      enum: ["sedentary", "beginner", "intermediate", "advanced", "athlete"],
      default: "sedentary",
    },
    allergies: [String],
    // Workout: tags matched against Exercise.avoidFor (e.g. "knee_pain").
    limitations: { type: [String], default: [] },
    // Workout: equipment names the user owns, as in Exercise.equipment.name
    // (e.g. "Dumbbell"). Empty = not filled in -> no equipment filter.
    equipment: { type: [String], default: [] },
    // Workout: longest session the user can fit in (minutes). null = no limit.
    // Plans are trimmed to it (services/workoutSafety.fitToMinutes).
    maxSessionMinutes: { type: Number, min: 10, max: 180, default: null },
    // Legacy field. Favorites are now stored in the Favorite collection.
    // Kept temporarily so the migration script can read existing data.
    favoriteRecipes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Recipe",
      },
    ],
    resetPasswordOTP: { type: String, default: null, select: false },
    resetPasswordOTPExpires: { type: Date, default: null, select: false },
    resetPasswordOTPVerified: { type: Boolean, default: false, select: false },
    resetPasswordOTPLastSentAt: { type: Date, default: null, select: false },

    isEmailVerified: { type: Boolean, default: false },
    emailVerificationOTP: { type: String, default: null, select: false },
    emailVerificationOTPExpires: { type: Date, default: null, select: false },
    emailVerificationOTPLastSentAt: { type: Date, default: null, select: false },
    
    // Snapshot of the last 7 days of Google Health data, rewritten after
    // every sync (services/googleHealth.service.js updateUserHealthSummary).
    // The day-by-day series stays in GoogleHealthData: this is only what
    // the profile and quick checks need without querying that collection.
    // Averages use only days that have the metric; null = no data.
    healthSummary: {
      type: new mongoose.Schema(
        {
          windowDays: { type: Number, default: 7 },
          from: { type: String, default: null }, // YYYY-MM-DD (VN date)
          to: { type: String, default: null },
          avgSteps: { type: Number, default: null },
          avgActiveMinutes: { type: Number, default: null },
          // Moderate + vigorous minutes summed over the window (WHO weekly
          // target is 150); null when no day has the level breakdown.
          moderateVigorousMinutes: { type: Number, default: null },
          avgSleepMinutes: { type: Number, default: null },
          avgCaloriesBurned: { type: Number, default: null },
          daysWithData: { type: Number, default: 0 },
          coverage: { type: Number, default: 0 }, // 0..1
          source: { type: String, default: null }, // google_health | google_health_mock
          lastSyncedAt: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: null,
    },

    /* --- CÁC TRƯỜNG SOFT DELETE & AUDIT LOG --- */
    deletedAt: { type: Date, default: null },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      select: false
    },
    deletionReason: { type: String, default: null, select: false },
  },
  { timestamps: true },
);

// 1. Tạo Partial Index: Đảm bảo Email là duy nhất nhưng CHỈ đối với những người chưa bị xóa.
// Điều này cho phép một email đã xóa có thể được đăng ký lại mà không bị lỗi "Duplicate Key".
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } },
);
userSchema.index({ role: 1, createdAt: 1 });

// 2. Query Middleware: Tự động lọc bỏ các user đã bị xóa khi dùng find, findOne, v.v...
userSchema.pre(/^find/, function (next) {
  // Nếu bạn muốn lấy cả user đã xóa (ví dụ trong trang Admin Audit),
  // hãy sử dụng User.find().withDeleted() (cần viết thêm custom method)
  this.where({ deletedAt: null });
  next();
});

module.exports = mongoose.model("User", userSchema);

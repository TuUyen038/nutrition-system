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

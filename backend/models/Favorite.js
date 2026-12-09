const mongoose = require("mongoose");

// Quan hệ user - recipe. Thông tin món ăn luôn lấy từ Recipe hiện tại.
const favoriteSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    recipeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Recipe",
      required: true,
      index: true,
    },
  },
  { timestamps: true },
);

favoriteSchema.index({ userId: 1, createdAt: -1 });
favoriteSchema.index({ userId: 1, recipeId: 1 }, { unique: true });

module.exports = mongoose.model("Favorite", favoriteSchema);

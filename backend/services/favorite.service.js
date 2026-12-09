const Favorite = require("../models/Favorite");
const Recipe = require("../models/Recipe");
const mongoose = require("mongoose");

function validateIds(userId, recipeId) {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new Error("User ID không hợp lệ");
  }
  if (recipeId && !mongoose.Types.ObjectId.isValid(recipeId)) {
    throw new Error("Recipe ID không hợp lệ");
  }
}

async function ensureRecipeExists(recipeId) {
  const recipe = await Recipe.findOne({
    _id: recipeId,
    deleted: { $ne: true },
  }).lean();

  if (!recipe) {
    const error = new Error("Món ăn không tồn tại hoặc đã bị xóa");
    error.code = "RECIPE_NOT_FOUND";
    throw error;
  }

  return recipe;
}

exports.addFavorite = async (userId, recipeId) => {
  validateIds(userId, recipeId);
  await ensureRecipeExists(recipeId);

  try {
    const favorite = await Favorite.create({ userId, recipeId });
    return Favorite.findById(favorite._id).populate("recipeId").lean();
  } catch (error) {
    if (error?.code === 11000) {
      const duplicate = new Error("Món ăn đã có trong danh sách yêu thích");
      duplicate.code = "ALREADY_FAVORITE";
      throw duplicate;
    }
    throw error;
  }
};

exports.removeFavorite = async (userId, recipeId) => {
  validateIds(userId, recipeId);

  const favorite = await Favorite.findOneAndDelete({ userId, recipeId }).lean();
  if (!favorite) {
    const error = new Error("Món ăn không có trong danh sách yêu thích");
    error.code = "FAVORITE_NOT_FOUND";
    throw error;
  }

  return favorite;
};

exports.getFavoriteRecipes = async (userId, options = {}) => {
  validateIds(userId);

  const page = Number(options.page) > 0 ? Number(options.page) : 1;
  const limit = Number(options.limit) > 0 ? Math.min(Number(options.limit), 100) : 20;
  const skip = (page - 1) * limit;

  const favorites = await Favorite.find({ userId })
    .sort({ createdAt: -1 })
    .populate({
      path: "recipeId",
      match: { deleted: { $ne: true } },
    })
    .lean();

  const validFavorites = favorites.filter((favorite) => favorite.recipeId);
  const recipes = validFavorites
    .slice(skip, skip + limit)
    .map((favorite) => favorite.recipeId);

  return {
    recipes,
    total: validFavorites.length,
    page,
    limit,
    totalPages: Math.ceil(validFavorites.length / limit),
  };
};

exports.isFavorite = async (userId, recipeId) => {
  if (
    !mongoose.Types.ObjectId.isValid(userId) ||
    !mongoose.Types.ObjectId.isValid(recipeId)
  ) {
    return false;
  }

  return Boolean(await Favorite.exists({ userId, recipeId }));
};

exports.getFavoriteStatuses = async (userId, recipeIds) => {
  if (!mongoose.Types.ObjectId.isValid(userId) || !Array.isArray(recipeIds)) {
    return {};
  }

  const validRecipeIds = recipeIds.filter((id) =>
    mongoose.Types.ObjectId.isValid(id),
  );
  const favorites = await Favorite.find({
    userId,
    recipeId: { $in: validRecipeIds },
  })
    .select("recipeId")
    .lean();
  const favoriteIds = new Set(
    favorites.map((favorite) => favorite.recipeId.toString()),
  );

  return recipeIds.reduce((result, recipeId) => {
    result[recipeId] = favoriteIds.has(recipeId.toString());
    return result;
  }, {});
};

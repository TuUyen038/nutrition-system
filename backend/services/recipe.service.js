const Recipe = require("../models/Recipe");
const DailyMenu = require("../models/DailyMenu");
const NutritionGoal = require("../models/NutritionGoal");
const mongoose = require("mongoose");
const { searchByName } = require("../utils/search");
const Ingredient = require("../models/Ingredient");
const { toVNDateString } = require("../utils/date");

const escapeRegex = (text) => {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};
exports.searchRecipesByIngredientName = async (keyword, options = {}) => {
  const page = Number(options.page) > 0 ? Number(options.page) : 1;
  const limit = Number(options.limit) > 0 ? Number(options.limit) : 10;
  const skip = (page - 1) * limit;

  if (!keyword || !keyword.trim()) {
    return {
      recipes: [],
      total: 0,
      page,
      limit,
    };
  }

  const cleanKeyword = keyword.trim();
  const regex = new RegExp(escapeRegex(cleanKeyword), "i");

  // pipeline aggregate để:
  // - match theo name hoặc ingredients.name
  // - thêm cờ matchByName, matchByIngredient
  // - có thể lấy luôn danh sách ingredient match
  const baseMatch = {
    $or: [
      { name: regex },
      { "ingredients.name": regex },
    ],
    deleted: { $ne: true },
  };

  const pipeline = [
    { $match: baseMatch },

    // đánh dấu match theo tên món
    {
      $addFields: {
        matchByName: { $regexMatch: { input: "$name", regex } },
      },
    },
    // lọc ra các ingredients match
    {
      $addFields: {
        matchedIngredients: {
          $filter: {
            input: "$ingredients",
            as: "ing",
            cond: {
              $regexMatch: {
                input: "$$ing.name",
                regex,
              },
            },
          },
        },
      },
    },

    // flag xem có match theo ingredient không
    {
      $addFields: {
        matchByIngredient: {
          $gt: [{ $size: "$matchedIngredients" }, 0],
        },
      },
    },

    // sort mới nhất trước
    { $sort: { createdAt: -1 } },

    // phân trang
    { $skip: skip },
    { $limit: limit },

    // chọn field cần thiết
    {
      $project: {
        name: 1,
        description: 1,
        category: 1,
        imageUrl: 1,
        totalNutrition: 1,
        totalNutritionPerServing: 1,
        servings: 1,
        instructions: 1,
        ingredients: 1,
        matchByName: 1,
        matchByIngredient: 1,
        // nếu không muốn gửi full matchedIngredients ra thì có thể chỉ gửi tên:
        matchedIngredientNames: "$matchedIngredients.name",
      },
    },
  ];

  const [items, totalArr] = await Promise.all([
    Recipe.aggregate(pipeline),
    Recipe.countDocuments(baseMatch),
  ]);

  return {
    recipes: items,
    total: totalArr,
    page,
    limit,
  };

};

exports.searchRecipesByName = async (keyword, options = {}) => {
  const page = Number(options.page) > 0 ? Number(options.page) : 1;
  const limit = Number(options.limit) > 0 ? Number(options.limit) : 10;
  const skip = (page - 1) * limit;

  if (!keyword || !keyword.trim()) {
    return { recipes: [], total: 0, page, limit };
  }

  const regex = new RegExp(escapeRegex(keyword.trim()), "i");
  const query = { name: regex, deleted: { $ne: true } };

  const [recipes, total] = await Promise.all([
    Recipe.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Recipe.countDocuments(query),
  ]);

  return { recipes, total, page, limit };
};

exports.searchRecipes = async (name) => {
  return await searchByName(Recipe, name);
};

exports.getRecipeById = async (id) => {
  return await Recipe.findOne({
    _id: id,
    deleted: { $ne: true },
  });
};

exports.createRecipe = async (recipe) => {
  return await Recipe.create(recipe);
};
exports.saveRecipeToDB = async (recipeData) => {
  try {
    // ✅ Ensure ingredients có originalAmount/originalUnit (fallback to amount/unit)
    const normalized = {
      ...recipeData,
      verified: recipeData.verified ?? false,
      
    };

    if (Array.isArray(normalized.ingredients)) {
      normalized.ingredients = normalized.ingredients.map((ing) => {
        const rawName = ing.rawName ?? ing.rawText ?? ing.name ?? "";
        return {
          ...ing,
          rawName,
          rawText: ing.rawText ?? rawName,
          name: ing.name ?? rawName,
          quantity: {
            ...ing.quantity,
            // ✅ Fallback to amount/unit nếu originalAmount/originalUnit không có
            originalAmount: ing.quantity?.originalAmount ?? ing.quantity?.amount ?? "",
            originalUnit: ing.quantity?.originalUnit ?? ing.quantity?.unit ?? "g",
          },
        };
      });
    }

    const newRecipe = new Recipe(normalized);
    const savedRecipe = await newRecipe.save();
    console.log(`Đã lưu công thức: ${savedRecipe.name}`);
    return savedRecipe;
  } catch (error) {
    throw new Error(
      "Lỗi khi lưu công thức vào cơ sở dữ liệu: " + error.message
    );
  }
};
//danh sach mon an
exports.getVerifiedRecipes = async () => {
  try {
    const recipes = await Recipe.find(
      { verified: true, deleted: { $ne: true } },
      { name: 1, "totalNutrition.calories": 1, imageUrl: 1, public_id: 1 } // projection
    );
    return recipes;
  } catch (error) {
    throw new Error(
      "Lỗi khi lấy danh sách công thức đã xác minh: " + error.message
    );
  }
};

// Hybrid Image→Text→Search
// Tìm kiếm recipes dựa trên tên món ăn đã được detect từ ảnh
exports.searchRecipesByImage = async (foodName, options = {}) => {
  // Sử dụng lại function searchRecipesByIngredientName đã có
  // vì nó tìm trong name và ingredients.name, phù hợp cho tên món ăn
  return await exports.searchRecipesByIngredientName(foodName, options);
};

const WARNING_NUTRIENTS = [
  { key: "calories", label: "calo", unit: "kcal", type: "calories" },
  { key: "protein", label: "đạm", unit: "g", type: "nutrition" },
  { key: "fat", label: "chất béo", unit: "g", type: "unhealthy" },
  { key: "carbs", label: "carbohydrate", unit: "g", type: "nutrition" },
  { key: "fiber", label: "chất xơ", unit: "g", type: "nutrition" },
  { key: "sugar", label: "đường", unit: "g", type: "unhealthy" },
  { key: "sodium", label: "natri", unit: "mg", type: "unhealthy" },
];

const warningNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const emptyWarningNutrition = () =>
  WARNING_NUTRIENTS.reduce((result, nutrient) => {
    result[nutrient.key] = 0;
    return result;
  }, {});

const addWarningNutrition = (left, right) =>
  WARNING_NUTRIENTS.reduce((result, nutrient) => {
    result[nutrient.key] =
      warningNumber(left?.[nutrient.key]) + warningNumber(right?.[nutrient.key]);
    return result;
  }, {});

const multiplyWarningNutrition = (nutrition, multiplier) =>
  WARNING_NUTRIENTS.reduce((result, nutrient) => {
    result[nutrient.key] = warningNumber(nutrition?.[nutrient.key]) * multiplier;
    return result;
  }, {});

const roundWarningNutrition = (nutrition) =>
  WARNING_NUTRIENTS.reduce((result, nutrient) => {
    result[nutrient.key] =
      Math.round(warningNumber(nutrition?.[nutrient.key]) * 100) / 100;
    return result;
  }, {});

function recipeNutritionPerServing(recipe) {
  if (recipe.totalNutritionPerServing) return recipe.totalNutritionPerServing;

  const servings = warningNumber(recipe.servings);
  if (servings > 0 && recipe.totalNutrition) {
    return multiplyWarningNutrition(recipe.totalNutrition, 1 / servings);
  }

  return recipe.totalNutrition || emptyWarningNutrition();
}

exports.checkRecipeWarnings = async ({ userId, recipeId, servings = 1, date }) => {
  const servingCount = Number(servings);
  if (!Number.isFinite(servingCount) || servingCount <= 0) {
    const error = new Error("servings phải là số lớn hơn 0");
    error.statusCode = 400;
    throw error;
  }

  if (!mongoose.Types.ObjectId.isValid(recipeId)) {
    const error = new Error("recipeId không hợp lệ");
    error.statusCode = 400;
    throw error;
  }

  const [goal, recipe] = await Promise.all([
    NutritionGoal.findOne({ userId, status: "active" })
      .sort({ createdAt: -1 })
      .lean(),
    Recipe.findOne({ _id: recipeId, deleted: { $ne: true } }).lean(),
  ]);

  if (!goal) {
    const error = new Error("Người dùng chưa có mục tiêu dinh dưỡng active");
    error.statusCode = 404;
    throw error;
  }

  if (!recipe) {
    const error = new Error("Không tìm thấy món ăn");
    error.statusCode = 404;
    throw error;
  }

  const dateString = toVNDateString(date || new Date());
  const dailyMenu = await DailyMenu.findOne({
    userId,
    date: dateString,
    status: { $in: ["manual", "selected", "completed"] },
  })
    .sort({ updatedAt: -1 })
    .lean();

  const currentNutrition = roundWarningNutrition(
    dailyMenu?.totalNutrition || emptyWarningNutrition(),
  );
  const recipeNutrition = roundWarningNutrition(
    multiplyWarningNutrition(recipeNutritionPerServing(recipe), servingCount),
  );
  const nutritionAfterRecipe = roundWarningNutrition(
    addWarningNutrition(currentNutrition, recipeNutrition),
  );
  const targetNutrition = roundWarningNutrition(
    goal.targetNutrition || emptyWarningNutrition(),
  );
  const remainingNutrition = WARNING_NUTRIENTS.reduce((result, nutrient) => {
    result[nutrient.key] =
      Math.round(
        (targetNutrition[nutrient.key] - currentNutrition[nutrient.key]) * 100,
      ) / 100;
    return result;
  }, {});

  const warnings = WARNING_NUTRIENTS.filter(
    (nutrient) =>
      targetNutrition[nutrient.key] > 0 &&
      nutritionAfterRecipe[nutrient.key] > targetNutrition[nutrient.key],
  ).map((nutrient) => {
    const excess =
      Math.round(
        (nutritionAfterRecipe[nutrient.key] - targetNutrition[nutrient.key]) * 100,
      ) / 100;

    return {
      code: `${nutrient.key}_exceeded`,
      type: nutrient.type,
      nutrient: nutrient.key,
      message: `Món ${recipe.name} sẽ làm thực đơn ngày ${dateString} dư ${excess} ${nutrient.unit} ${nutrient.label}.`,
      excess,
      unit: nutrient.unit,
      currentTotal: currentNutrition[nutrient.key],
      addedByRecipe: recipeNutrition[nutrient.key],
      totalAfterRecipe: nutritionAfterRecipe[nutrient.key],
      target: targetNutrition[nutrient.key],
    };
  });

  return {
    date: dateString,
    recipe: {
      _id: recipe._id,
      name: recipe.name,
      servings: servingCount,
      nutrition: recipeNutrition,
    },
    dailyMenu: {
      _id: dailyMenu?._id || null,
      currentNutrition,
    },
    targetNutrition,
    remainingNutrition,
    nutritionAfterRecipe,
    isWarning: warnings.length > 0,
    warnings,
  };
};

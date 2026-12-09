const fs = require("fs");
const Recipe = require("../models/Recipe");
const mongoose = require("mongoose");
const {
  createRecipe,
  saveRecipeToDB,
  getVerifiedRecipes,
  searchRecipesByIngredientName,
  searchRecipesByName,
  searchRecipesByImage,
  checkRecipeWarnings,
} = require("../services/recipe.service");

const {
  identifyFoodName,
  getRecipe,
  getSubstitutionsAndWarnings,
  getRecipeStream,
  getIngredients,
  getIngredientSubstitutions: getIngredientSubstitutionsAI,
} = require("../utils/ai_providers/aiInterface");
const Analysis = require("../models/Analysis");
const recipeService = require("../services/recipe.service");
const { logAction } = require("../middlewares/auditLog");

const normalizeDetectedFoods = (payload) => {
  const foods = Array.isArray(payload?.foods) ? payload.foods : [];

  return foods
    .map((food) => {
      if (typeof food === "string") {
        return {
          name: food.trim(),
          confidence: null,
          servings: 1,
          ingredients: [],
          instructions: [],
          nutrition: {
            calories: null,
            protein: null,
            carbs: null,
            fat: null,
            fiber: null,
            sugar: null,
            sodium: null,
            isEstimated: true,
            basis: "per_serving",
          },
        };
      }

      if (!food || typeof food !== "object" || typeof food.name !== "string") return null;

      return {
        name: food.name.trim(),
        confidence: typeof food.confidence === "number" ? food.confidence : null,
        servings: Number.isFinite(Number(food.servings)) ? Number(food.servings) : 1,
        ingredients: Array.isArray(food.ingredients) ? food.ingredients : [],
        instructions: Array.isArray(food.instructions) ? food.instructions : [],
        nutrition: {
          calories: food.nutrition?.calories ?? null,
          protein: food.nutrition?.protein ?? null,
          carbs: food.nutrition?.carbs ?? null,
          fat: food.nutrition?.fat ?? null,
          fiber: food.nutrition?.fiber ?? null,
          sugar: food.nutrition?.sugar ?? null,
          sodium: food.nutrition?.sodium ?? null,
          isEstimated: food.nutrition?.isEstimated !== false,
          basis: food.nutrition?.basis || "per_serving",
        },
      };
    })
    .filter((food) => food?.name);
};

const searchByIngredientName = async (req, res) => {
  try {
    const { keyword, page, limit } = req.query;
    const result = await searchRecipesByIngredientName(keyword, {
      page,
      limit,
    });
    return res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    console.error("searchRecipes error:", err);
    return res.status(500).json({
      success: false,
      message: "Lỗi khi tìm kiếm món ăn",
    });
  }
};
//lay danh sach mon an
const getAllRecipe = async (req, res) => {
  try {
    const {
      name,
      search,
      category,
      page = 1,
      limit = 20,
      sortBy = "createdAt",
      sortOrder = "desc",
    } = req.query;

    const query = {};
    const searchTerm = (name || search || "").trim();
    if (searchTerm) {
      query.$or = [
        { name: { $regex: searchTerm, $options: "i" } },
        { description: { $regex: searchTerm, $options: "i" } },
      ];
    }

    if (category) query.category = category;

    // Build sort
    const sort = {};
    const validSortFields = [
      "name",
      "category",
      "servings",
      "source",
      "createdAt",
      "updatedAt",
    ];
    const sortField = validSortFields.includes(sortBy) ? sortBy : "createdAt";
    sort[sortField] = sortOrder === "asc" ? 1 : -1;

    // Pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitNum = parseInt(limit);

    // Filter deleted: false (chỉ lấy món chưa bị xóa)
    query.deleted = { $ne: true };

    // Execute query
    const [recipes, total] = await Promise.all([
      Recipe.find(query).sort(sort).skip(skip).limit(limitNum).lean(),
      Recipe.countDocuments(query),
    ]);
    res.status(200).json({
      success: true,
      data: recipes,
      pagination: {
        page: parseInt(page),
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const detectImage = async (req, res, next) => {
  const imageFile = req.file;
  const modelToUse = req.body.model || "gemini-2.5-flash"; // Đặt model mặc định rõ ràng hơn
  const userId = req.user?._id; // Có thể undefined nếu route không yêu cầu auth

  let foodName;

  // Hàm Parse an toàn và loại bỏ ký tự không mong muốn (```json)
  const safeParse = (text, defaultVal = {}) => {
    if (typeof text !== "string") return defaultVal;
    try {
      return JSON.parse(text.replace(/```json|```/g, "").trim());
    } catch (e) {
      console.warn(`⚠️ Lỗi Parse JSON: ${e.message}. Trả về giá trị mặc định.`);
      // Trả về một đối tượng chứa chuỗi thô để debug, nếu parse lỗi
      return { error: `Lỗi Parse JSON: ${e.message}`, rawText: text };
    }
  };

  if (!imageFile) {
    return res.status(400).json({ message: "Vui lòng cung cấp file ảnh." });
  }

  try {
    console.log("1. Bắt đầu nhận diện món ăn...");

    const detectionJsonString = await identifyFoodName(imageFile);
    const parsedDetection = safeParse(detectionJsonString);
console.log(">>>>Kết quả multi-dish: ",parsedDetection);
    const foods = normalizeDetectedFoods(parsedDetection);
    const foodNames = foods.map((food) => food.name);
    foodName = foodNames;
    if (foods.length === 0 || parsedDetection.error) {
      return res.status(400).json({
        message: "Không thể nhận diện món ăn trong hình ảnh.",
        rawDetection: parsedDetection,
      });
    }

    res.status(200).json({
      success: true,
      data: { foods },
      // Giữ field cũ để frontend hiện tại không bị vỡ.
      foodName,
    });
  } catch (error) {
    console.error("Global Error:", error);
    next(error);
  } finally {
    // Dọn file tạm
    if (imageFile && fs.existsSync(imageFile.path)) {
      fs.unlink(imageFile.path, (err) => {
        if (err) console.error("Lỗi khi xóa file tạm:", err);
      });
    }
  }
};

/**
 * Hybrid Image→Text→Search
 * Tìm kiếm recipes trong database dựa trên ảnh món ăn
 * 1. Detect tên món từ ảnh (dùng Gemini)
 * 2. Text search trong database với tên món vừa detect
 * 3. Return kết quả
 */
const searchByImage = async (req, res, next) => {
  const imageFile = req.file;
  const { page = 1, limit = 20 } = req.query;

  // Hàm Parse an toàn
  const safeParse = (text, defaultVal = {}) => {
    if (typeof text !== "string") return defaultVal;
    try {
      return JSON.parse(text.replace(/```json|```/g, "").trim());
    } catch (e) {
      console.warn(`⚠️ Lỗi Parse JSON: ${e.message}`);
      return { error: `Lỗi Parse JSON: ${e.message}`, rawText: text };
    }
  };

  if (!imageFile) {
    return res.status(400).json({ message: "Vui lòng cung cấp file ảnh." });
  }

  try {
    console.log("Bắt đầu tìm kiếm món ăn bằng ảnh...");

    // Bước 1: Detect tên món từ ảnh
    const detectionJsonString = await identifyFoodName(imageFile);
    const parsedDetection = safeParse(detectionJsonString);
    const detectedFoodDetails = normalizeDetectedFoods(parsedDetection);
    const detectedFoods = detectedFoodDetails.map((food) => food.name);
    const foodName = detectedFoods[0] || parsedDetection.foodName || null;

    if (!foodName || foodName === "Không xác định" || parsedDetection.error) {
      return res.status(400).json({
        success: false,
        message: "Không thể nhận diện món ăn trong hình ảnh.",
        rawDetection: parsedDetection,
      });
    }

    console.log(`Tên món được nhận diện: "${foodName}"`);

    // Bước 2: Text search trong database
    const searchResult = await searchRecipesByImage(foodName, {
      page: Number(page),
      limit: Number(limit),
    });

    console.log(`Tìm thấy ${searchResult.recipes.length} kết quả`);

    // Bước 3: Return kết quả
    res.status(200).json({
      success: true,
      detectedFoodName: foodName,
      detectedFoods: detectedFoods.length ? detectedFoods : [foodName],
      foods: detectedFoodDetails,
      data: searchResult.recipes,
      pagination: {
        page: searchResult.page,
        limit: searchResult.limit,
        total: searchResult.total,
        totalPages: Math.ceil(searchResult.total / searchResult.limit),
      },
    });
  } catch (error) {
    console.error("[Hybrid Search] Error:", error);
    next(error);
  } finally {
    // Dọn file tạm
    if (imageFile && fs.existsSync(imageFile.path)) {
      fs.unlink(imageFile.path, (err) => {
        if (err) console.error("Lỗi khi xóa file tạm:", err);
      });
    }
  }
};
const getRecipeById = async (req, res) => {
  const userId = req.user?._id; // Có thể undefined nếu route không yêu cầu auth
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid recipe ID" });
  }

  try {
    const recipe = await Recipe.findOne({
      _id: id,
      deleted: { $ne: true },
    })
      .populate({
        path: "ingredients.ingredientId",
        select: "name name_en",
        match: { deleted: { $ne: true } },
      })
      .lean();
    if (!recipe) {
      return res.status(404).json({ message: "Recipe not found" });
    }

    // Map ingredients để thêm ingredientLabel từ populated data
    if (recipe.ingredients && Array.isArray(recipe.ingredients)) {
      recipe.ingredients = recipe.ingredients.map((ing) => {
        const populatedIngredient = ing.ingredientId;
        // Nếu ingredientId được populate thành object (có _id, name, name_en)
        // thì đây là ingredient hợp lệ, lấy name từ đó
        if (
          populatedIngredient &&
          typeof populatedIngredient === "object" &&
          populatedIngredient._id
        ) {
          return {
            ...ing,
            ingredientLabel:
              populatedIngredient.name ||
              populatedIngredient.name_en ||
              ing.name ||
              "",
          };
        }
        // Nếu ingredientId là ObjectId nhưng không populate được (ingredient bị xóa)
        // hoặc không có ingredientId, giữ nguyên name từ DB
        return {
          ...ing,
          ingredientLabel: ing.ingredientLabel || ing.name || "",
        };
      });
    }

    return res.status(200).json(recipe);
  } catch (error) {
    console.error("Lỗi khi tìm món ăn:", error);
    return res
      .status(500)
      .json({ message: "Lỗi server.", error: error.message });
  }
};

const findRecipeByName = async (req, res) => {
  const { foodName } = req.params;

  try {
    const recipe = await Recipe.findOne({
      name: { $regex: new RegExp(foodName, "i") },
      verified: true,
      deleted: { $ne: true }, // Filter deleted
    })
      .select("name ingredients instructions totalNutrition")
      .populate("ingredients", "name quantity unit")
      .lean();
    if (!recipe) {
      console.log(` Không tìm thấy trong DB: ${foodName}`);

      return res.status(200).json(null);
    }

    console.log(`Đã tìm thấy công thức trong DB: ${recipe.name}`);
    return res.status(200).json(recipe);
  } catch (error) {
    console.error("Lỗi khi tìm mon an:", error);
    return res
      .status(500)
      .json({ message: "Lỗi server khi tìm công thức.", error: error.message });
  }
};

const safeParse = (text, defaultVal = {}) => {
  if (!text || typeof text !== "string") return defaultVal;
  try {
    return JSON.parse(text.replace(/```json|```/g, "").trim());
  } catch (e) {
    console.warn(`Lỗi Parse JSON: ${e.message}. Trả về raw text.`);
    return { error: e.message, rawText: text };
  }
};
const createNewRecipe = async (req, res) => {
  // Recipe được tạo từ trang quản trị luôn có nguồn là admin.
  const recipeData = { ...req.body, source: "admin" };

  try {
    const savedRecipe = await saveRecipeToDB(recipeData);
    return res.status(201).json(savedRecipe);
  } catch (error) {
    console.error(error);
    // Trả về lỗi nếu service báo lỗi
    return res
      .status(500)
      .json({ message: "Lỗi server khi tạo công thức.", error: error.message });
  }
};

const findIngrAndInstrByAi = async (req, res, next) => {
  const foodName = req.params.foodName || req.body?.foodName;
  console.log("foodName:", foodName);
  if (!foodName) {
    return res
      .status(400)
      .json({ message: "Thiếu foodName (params hoặc body)." });
  }

  try {
    console.log("Bắt đầu tìm trong AI cho:", foodName);

    const aiRaw = await getRecipe(foodName);
    const aiData = typeof aiRaw === "string" ? safeParse(aiRaw) : aiRaw || {};
    const result = {
      name: foodName,
      ingredients: aiData.ingredients || [],
      instructions: aiData.instructions || [],
      servings: aiData.servings || 1,
    };
    if (
      (result.ingredients && result.ingredients.length > 0) ||
      (result.instructions && result.instructions.length > 0)
    ) {
      // Tạo object dữ liệu công thức hoàn chỉnh
      const recipeDataToSave = {
        name: result.name,
        description: `Công thức gợi ý bởi AI cho món ${result.name}.`,
        category: "main",
        instructions: result.instructions,
        ingredients: result.ingredients,
        totalNutrition: null,
        createdBy: "ai",
        verified: false,
      };
      // saveRecipeToDB(recipeDataToSave)
    }
    return res.status(200).json(result);
  } catch (error) {
    console.error("Global Error:", error);
    return next(error);
  }
};
const findIngredientsByAi = async (req, res, next) => {
  const { recipe, servings } = req.body;

  if (!recipe) {
    return res.status(400).json({ message: "Thiếu recipe" });
  }

  try {
    console.log(
      "Bắt đầu tìm nguyên liệu bởi AI",
      servings ? `(servings: ${servings})` : "",
    );

    const aiRaw = await getIngredients(recipe, servings);
    const aiData = typeof aiRaw === "string" ? safeParse(aiRaw) : aiRaw || {};
    const result = {
      ingredients: aiData.ingredients || [],
    };
    // Trả về servings nếu có từ AI response
    if (aiData.servings) {
      result.servings = aiData.servings;
    }
    const dataToSave = {
      ingredients: result.ingredients,
    };
    if (result.servings) {
      dataToSave.servings = result.servings;
    }
    return res.status(200).json(dataToSave);
  } catch (error) {
    console.error("Global Error:", error);
    return next(error);
  }
};
const getBackUpNutrition = async (req, res) => {
  const { ingrs } = req.body;
  const result = await getNutritionByAi(ingrs);
  return res.status(200).json(result);
};

/**
 * Lấy thống kê recipes
 */
const getRecipeStats = async (req, res) => {
  try {
    const [total, byCategory, byCreatedBy] = await Promise.all([
      Recipe.countDocuments(),
      Recipe.aggregate([
        {
          $group: {
            _id: "$category",
            count: { $sum: 1 },
          },
        },
        {
          $sort: { count: -1 },
        },
      ]),
      Recipe.aggregate([
        {
          $group: {
            _id: "$createdBy",
            count: { $sum: 1 },
          },
        },
        {
          $sort: { count: -1 },
        },
      ]),
    ]);

    const categoryMap = {
      main: "Món chính",
      side: "Món phụ",
      dessert: "Tráng miệng",
      drink: "Đồ uống",
    };

    const stats = {
      total,
      byCategory: byCategory.map((item) => ({
        category: item._id,
        categoryLabel: categoryMap[item._id] || item._id,
        count: item.count,
      })),
      byCreatedBy: byCreatedBy.map((item) => ({
        createdBy: item._id || "admin",
        count: item.count,
      })),
    };

    res.status(200).json(stats);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Kiểm tra trùng tên
 */
const checkDuplicateName = async (req, res) => {
  try {
    const { name, excludeId } = req.query;

    if (!name) {
      return res.status(400).json({ message: "Tên món ăn là bắt buộc" });
    }

    const query = {
      name: { $regex: new RegExp(`^${name.trim()}$`, "i") },
      deleted: { $ne: true }, // Filter deleted
    };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    const existing = await Recipe.findOne(query);
    res.status(200).json({ isDuplicate: !!existing });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Validation helper
 */
const validateRecipe = (data, isUpdate = false) => {
  const errors = [];

  if (!isUpdate && !data.name?.trim()) {
    errors.push("Tên món ăn là bắt buộc");
  }

  if (
    data.servings !== undefined &&
    data.servings !== null &&
    data.servings !== "" &&
    (data.servings < 1 || data.servings > 100)
  ) {
    errors.push("Khẩu phần phải từ 1 đến 100");
  }

  if (
    data.category &&
    ![
      "main",
      "side",
      "dessert",
      "drink",
      "base_starch",
      "light_supplement",
      "one_dish_meal",
      "soup_veg",
    ].includes(data.category)
  ) {
    errors.push("Danh mục không hợp lệ");
  }

  if (data.ingredients && !Array.isArray(data.ingredients)) {
    errors.push("Nguyên liệu phải là mảng");
  }

  if (data.status && !["draft", "published"].includes(data.status)) {
    errors.push("Trạng thái món ăn không hợp lệ");
  }

  return errors;
};

/**
 * Cập nhật recipe
 */
const updateRecipe = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid recipe ID" });
    }

    // Lấy recipe hiện tại
    const existingRecipe = await Recipe.findById(id);
    if (!existingRecipe) {
      return res.status(404).json({ message: "Recipe not found" });
    }

    // Validate PATCH
    const validationErrors = validateRecipe(req.body, true);
    if (validationErrors.length > 0) {
      return res.status(400).json({
        message: validationErrors.join(", "),
        errors: validationErrors,
      });
    }

    // Check duplicate name
    if (
      req.body.name &&
      req.body.name.trim().toLowerCase() !==
        existingRecipe.name.trim().toLowerCase()
    ) {
      const existing = await Recipe.findOne({
        name: { $regex: new RegExp(`^${req.body.name.trim()}$`, "i") },
        _id: { $ne: id },
        deleted: { $ne: true },
      });

      if (existing) {
        return res.status(400).json({
          message: `Món ăn "${req.body.name}" đã tồn tại`,
        });
      }
    }
    const {
      calculateRecipeNutrition,
    } = require("../utils/calculateRecipeNutrition");

    // Build update object
    const updateData = { source: "admin" };

    if (req.body.name !== undefined) updateData.name = req.body.name.trim();

    if (req.body.description !== undefined)
      updateData.description = req.body.description?.trim();

    if (req.body.category !== undefined)
      updateData.category = req.body.category;

    if (req.body.servings !== undefined)
      updateData.servings = req.body.servings;

    if (req.body.instructions !== undefined)
      updateData.instructions = req.body.instructions;

    // ✅ Preserve original amount/unit khi update ingredients
    // IMPORTANT: Match by name, not index! (vì user có thể reorder/delete)
    if (req.body.ingredients !== undefined) {
      updateData.ingredients = req.body.ingredients.map((newIng) => {
        // Ưu tiên match theo subdocument _id; fallback theo rawName/name.
        const oldIng = existingRecipe.ingredients?.find(
          (ing) =>
            (newIng._id && String(ing._id) === String(newIng._id)) ||
            (newIng.rawName && ing.rawName === newIng.rawName) ||
            ing.name === newIng.name,
        );

        // ✅ Merge quantity: lấy từ newIng, fallback to oldIng, fallback to defaults
        const mergedQuantity = {
          amount: newIng.quantity?.amount ?? oldIng?.quantity?.amount ?? 0,
          unit: newIng.quantity?.unit ?? oldIng?.quantity?.unit ?? "g",
          originalAmount:
            newIng.quantity?.originalAmount ??
            oldIng?.quantity?.originalAmount ??
            newIng.quantity?.amount ??
            oldIng?.quantity?.amount ??
            0,
          originalUnit:
            newIng.quantity?.originalUnit ??
            oldIng?.quantity?.originalUnit ??
            newIng.quantity?.unit ??
            oldIng?.quantity?.unit ??
            "g",
        };

        return {
          ...newIng,
          rawName: newIng.rawName ?? oldIng?.rawName ?? newIng.rawText ?? newIng.name,
          rawText: newIng.rawText ?? oldIng?.rawText ?? newIng.rawName ?? newIng.name,
          name: newIng.name ?? oldIng?.name ?? newIng.rawName,
          ingredientId:
            newIng.ingredientId !== undefined
              ? newIng.ingredientId
              : oldIng?.ingredientId ?? null,
          quantity: mergedQuantity,
        };
      });
    }

    if (req.body.status !== undefined) updateData.status = req.body.status;

    if (req.body.verified !== undefined)
      updateData.verified = req.body.verified;

    // image
    if (req.body.imageUrl !== undefined) {
      updateData.imageUrl = req.body.imageUrl || null;
    }

    // ✅ chỉ calculate nutrition nếu ingredients hoặc servings thay đổi
    if (req.body.ingredients !== undefined || req.body.servings !== undefined) {
      try {
        const ingredientsToUse =
          req.body.ingredients ?? existingRecipe.ingredients;

        const servingsToUse = req.body.servings ?? existingRecipe.servings;

        const nutrition = await calculateRecipeNutrition(
          ingredientsToUse,
          servingsToUse,
        );

        updateData.totalNutrition = nutrition.totalNutrition;

        updateData.totalNutritionPer100g = nutrition.totalNutritionPer100g;

        updateData.totalWeight = nutrition.totalWeight;

        if (nutrition.totalNutritionPerServing) {
          updateData.totalNutritionPerServing =
            nutrition.totalNutritionPerServing;
        } else {
          updateData.$unset = {
            ...(updateData.$unset || {}),
            totalNutritionPerServing: "",
          };
        }
      } catch (error) {
        console.error("Nutrition calculation failed:", error);
      }
    }

    const updatedRecipe = await Recipe.findByIdAndUpdate(
      id,
      { $set: updateData },
      {
        new: true,
        runValidators: true,
      },
    );

    res.status(200).json(updatedRecipe);
  } catch (error) {
    console.error("Update recipe error:", error);
    res.status(500).json({ message: error.message });
  }
};
/**
 * Xóa recipe
 */
const deleteRecipe = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid recipe ID" });
    }

    const recipe = await Recipe.findById(id);
    if (!recipe) {
      return res.status(404).json({ message: "Recipe not found" });
    }

    const oldRecipe = recipe.toObject();

    // Soft delete: Set deleted = true thay vì xóa
    recipe.deleted = true;
    await recipe.save();

    // Ghi audit trực tiếp để lưu được snapshot cũ và tên món ăn.
    await logAction(
      req,
      "DELETE",
      "Recipe",
      recipe._id,
      oldRecipe,
      null,
      req.body?.reason,
    );

    res.status(200).json({ message: "Recipe deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Gợi ý nguyên liệu thay thế
 */
const getIngredientSubstitutions = async (req, res) => {
  try {
    const {
      ingredientsToSubstitute,
      allIngredients,
      userGoal,
      instructions,
      dishName,
    } = req.body;

    // LOG: Request từ frontend
    console.log("🔵 [Controller] ===== REQUEST TỪ FRONTEND =====");
    console.log(
      "ingredientsToSubstitute count:",
      ingredientsToSubstitute?.length || 0,
    );
    console.log("📋 allIngredients count:", allIngredients?.length || 0);
    console.log("🎯 userGoal:", userGoal);
    console.log("🍽️ dishName:", dishName);
    console.log("📝 instructions length:", instructions?.length || 0);
    if (ingredientsToSubstitute && ingredientsToSubstitute.length > 0) {
      console.log(
        "📄 ingredientsToSubstitute details:",
        JSON.stringify(ingredientsToSubstitute, null, 2),
      );
    }

    if (
      !ingredientsToSubstitute ||
      !Array.isArray(ingredientsToSubstitute) ||
      ingredientsToSubstitute.length === 0
    ) {
      console.log(
        "[Controller] Validation failed: ingredientsToSubstitute is empty",
      );
      return res.status(400).json({
        success: false,
        message: "Danh sách nguyên liệu cần thay thế là bắt buộc",
      });
    }

    if (
      !allIngredients ||
      !Array.isArray(allIngredients) ||
      allIngredients.length === 0
    ) {
      console.log("[Controller] Validation failed: allIngredients is empty");
      return res.status(400).json({
        success: false,
        message: "Danh sách tất cả nguyên liệu là bắt buộc",
      });
    }

    if (!userGoal) {
      console.log(" [Controller] Validation failed: userGoal is missing");
      return res.status(400).json({
        success: false,
        message: "Mục tiêu của người dùng là bắt buộc",
      });
    }

    const result = await getIngredientSubstitutionsAI(
      ingredientsToSubstitute,
      allIngredients,
      userGoal,
      instructions || "",
      dishName || "",
    );

    // Parse JSON result
    let parsedResult;
    try {
      parsedResult = JSON.parse(result);
      console.log("[Controller] ===== KẾT QUẢ TRẢ VỀ FRONTEND =====");
    } catch (parseError) {
      return res.status(500).json({
        success: false,
        message: "Lỗi khi xử lý kết quả từ AI",
      });
    }

    return res.json({
      success: true,
      data: parsedResult,
    });
  } catch (error) {
    console.error("getIngredientSubstitutions error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Lỗi khi gợi ý nguyên liệu thay thế",
    });
  }
};

/**
 * Smart search for ingredients, recipe names, or food images.
 *
 * JSON body for text search:
 *   { type: "ingredient" | "name", query, page?, limit? }
 * Multipart body for image search:
 *   type=image, foodImage=<file>, page?, limit?
 */
const smartSearch = async (req, res, next) => {
  const imageFile = req.file;

  const safeParse = (text, defaultVal = {}) => {
    if (typeof text !== "string") return defaultVal;
    try {
      return JSON.parse(text.replace(/```json|```/g, "").trim());
    } catch (error) {
      return { error: `Lỗi Parse JSON: ${error.message}`, rawText: text };
    }
  };

  try {
    const type = (req.body?.type || (imageFile ? "image" : "name"))
      .toString()
      .trim()
      .toLowerCase();
    const query = (req.body?.query || req.body?.keyword || "").toString().trim();
    const page = Number(req.body?.page || req.query?.page || 1);
    const limit = Number(req.body?.limit || req.query?.limit || 20);
    const safePage = Number.isFinite(page) && page > 0 ? page : 1;
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 20;

    if (!["ingredient", "name", "image"].includes(type)) {
      return res.status(400).json({
        success: false,
        message: "type phải là ingredient, name hoặc image",
      });
    }

    if (type === "image") {
      if (!imageFile) {
        return res.status(400).json({
          success: false,
          message: "Vui lòng cung cấp file ảnh ở field foodImage",
        });
      }

      const detectionJsonString = await identifyFoodName(imageFile);
      const parsedDetection = safeParse(detectionJsonString);
      const detectedFoods = normalizeDetectedFoods(parsedDetection);
      const detectedNames = detectedFoods.map((food) => food.name).filter(Boolean);

      if (!detectedNames.length || parsedDetection.error) {
        return res.status(400).json({
          success: false,
          message: "Không thể nhận diện món ăn trong hình ảnh",
          rawDetection: parsedDetection,
        });
      }

      const resultGroups = await Promise.all(
        detectedNames.map((name) =>
          searchRecipesByImage(name, { page: 1, limit: safeLimit }),
        ),
      );
      const uniqueRecipes = [];
      const seenIds = new Set();

      resultGroups.flatMap((group) => group.recipes).forEach((recipe) => {
        const id = recipe._id?.toString();
        if (!id || !seenIds.has(id)) {
          if (id) seenIds.add(id);
          uniqueRecipes.push(recipe);
        }
      });

      const start = (safePage - 1) * safeLimit;
      const recipes = uniqueRecipes.slice(start, start + safeLimit);

      return res.status(200).json({
        success: true,
        type,
        data: recipes,
        detectedFoods,
        detectedFoodNames: detectedNames,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total: uniqueRecipes.length,
          totalPages: Math.ceil(uniqueRecipes.length / safeLimit),
        },
      });
    }

    if (!query) {
      return res.status(400).json({
        success: false,
        message: "query là bắt buộc khi tìm kiếm theo tên hoặc nguyên liệu",
      });
    }

    const result = type === "ingredient"
      ? await searchRecipesByIngredientName(query, { page: safePage, limit: safeLimit })
      : await searchRecipesByName(query, { page: safePage, limit: safeLimit });

    return res.status(200).json({
      success: true,
      type,
      query,
      data: result.recipes,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / result.limit),
      },
    });
  } catch (error) {
    console.error("[smartSearch] Error:", error);
    return next(error);
  } finally {
    if (imageFile && fs.existsSync(imageFile.path)) {
      fs.unlink(imageFile.path, (err) => {
        if (err) console.error("Lỗi khi xóa file tạm:", err);
      });
    }
  }
};

const checkRecipeWarningsController = async (req, res) => {
  try {
    const { recipeId, servings = 1, date } = req.body || {};

    if (!recipeId) {
      return res.status(400).json({
        success: false,
        message: "recipeId là bắt buộc",
      });
    }

    const data = await checkRecipeWarnings({
      userId: req.user._id,
      recipeId,
      servings,
      date,
    });

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("[checkRecipeWarnings] Error:", error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Không thể kiểm tra cảnh báo dinh dưỡng",
    });
  }
};

module.exports = {
  searchByIngredientName,
  searchByImage,
  smartSearch,
  checkRecipeWarnings: checkRecipeWarningsController,
  getAllRecipe,
  detectImage,
  findRecipeByName,
  findIngrAndInstrByAi,
  getBackUpNutrition,
  createNewRecipe,
  getRecipeById,
  findIngredientsByAi,
  getRecipeStats,
  checkDuplicateName,
  updateRecipe,
  deleteRecipe,
  getIngredientSubstitutions,
};

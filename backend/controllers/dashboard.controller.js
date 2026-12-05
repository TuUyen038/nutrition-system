const User = require("../models/User");
const Recipe = require("../models/Recipe");
const Ingredient = require("../models/Ingredient");
const MealPlan = require("../models/MealPlan");
const DailyMenu = require("../models/DailyMenu");

function buildPeriod({ period = "sixMonths", year, month } = {}) {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;

  if (period === "month") {
    const selectedYear = Number(year) || currentYear;
    const selectedMonth = Number(month) || currentMonth;
    const from = new Date(Date.UTC(selectedYear, selectedMonth - 1, 1));
    const to = new Date(Date.UTC(selectedYear, selectedMonth, 1));
    return { period, from, to, granularity: "day", year: selectedYear, month: selectedMonth };
  }

  if (period === "year") {
    const selectedYear = Number(year) || currentYear;
    return {
      period,
      from: new Date(Date.UTC(selectedYear, 0, 1)),
      to: new Date(Date.UTC(selectedYear + 1, 0, 1)),
      granularity: "month",
      year: selectedYear,
    };
  }

  if (period === "all") {
    return {
      period,
      from: new Date(Date.UTC(2025, 0, 1)),
      to: new Date(Date.UTC(currentYear, currentMonth, 1)),
      granularity: "month",
      year: 2025,
    };
  }

  const from = new Date(Date.UTC(currentYear, currentMonth - 1, 1));
  from.setUTCMonth(from.getUTCMonth() - 5);
  return { period: "sixMonths", from, to: new Date(Date.UTC(currentYear, currentMonth, 1)), granularity: "month" };
}

function periodLabels(period) {
  const labels = [];
  if (period.granularity === "day") {
    const days = new Date(Date.UTC(period.year, period.month, 0)).getUTCDate();
    for (let day = 1; day <= days; day += 1) labels.push(`Ngày ${day}`);
  } else {
    const start = period.from ? new Date(period.from) : new Date(Date.UTC(2025, 0, 1));
    const end = period.to ? new Date(period.to) : new Date();
    const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    while (cursor < end && labels.length < 60) {
      labels.push(`${String(cursor.getUTCMonth() + 1).padStart(2, "0")}/${cursor.getUTCFullYear()}`);
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    if (!period.from && labels.length === 60) labels[0] = "...";
  }
  return labels;
}

/**
 * Lấy thống kê tổng quan cho admin dashboard
 */
exports.getDashboardStats = async (req, res) => {
  try {
    const selectedPeriod = buildPeriod(req.query);
    // 1. Stats cards: tổng users, recipes, meal plans
    const [totalUsers, totalRecipes, totalIngredients, totalMealPlans] = await Promise.all([
      User.countDocuments({ role: "USER" }), // Chỉ đếm user, không đếm admin
      Recipe.countDocuments({ deleted: { $ne: true } }),
      Ingredient.countDocuments(),
      MealPlan.countDocuments(),
    ]);

    // 2. Top recipe được sử dụng nhiều nhất trong khoảng thời gian đã chọn.
    const dailyMenuMatch = { "recipes.recipeId": { $ne: null } };
    if (selectedPeriod.from) dailyMenuMatch.date = { $gte: selectedPeriod.from.toISOString().slice(0, 10) };
    if (selectedPeriod.to) dailyMenuMatch.date = { ...(dailyMenuMatch.date || {}), $lt: selectedPeriod.to.toISOString().slice(0, 10) };
    const topRecipesAggregation = await DailyMenu.aggregate([
      { $match: dailyMenuMatch },
      { $unwind: "$recipes" },
      { $match: { "recipes.recipeId": { $ne: null } } },
      {
        $group: {
          _id: "$recipes.recipeId",
          usageCount: { $sum: 1 },
          avgCalories: {
            $avg: {
              $cond: [
                { $gt: [{ $ifNull: ["$recipes.nutrition.calories", 0] }, 0] },
                "$recipes.nutrition.calories",
                "$recipes.totalNutritionPerServing.calories",
              ],
            },
          },
        },
      },
      { $sort: { usageCount: -1 } },
      { $limit: 5 },
    ]);

    // Lấy tên món phổ biến nhất
    let mostPopularRecipe = "Chưa có dữ liệu";
    if (topRecipesAggregation.length > 0) {
      const topRecipeId = topRecipesAggregation[0]._id;
      const topRecipe = await Recipe.findById(topRecipeId);
      mostPopularRecipe = topRecipe ? topRecipe.name : "Chưa có dữ liệu";
    }

    // 3. Tăng trưởng người dùng theo khoảng thời gian đã chọn.
    const userMatch = { role: "USER" };
    if (selectedPeriod.from || selectedPeriod.to) userMatch.createdAt = {};
    if (selectedPeriod.from) userMatch.createdAt.$gte = selectedPeriod.from;
    if (selectedPeriod.to) userMatch.createdAt.$lt = selectedPeriod.to;
    const groupId = selectedPeriod.granularity === "day"
      ? { day: { $dayOfMonth: "$createdAt" } }
      : { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } };
    const userGrowthAggregation = await User.aggregate([
      { $match: userMatch },
      {
        $group: {
          _id: groupId,
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1, "_id.day": 1 } },
    ]);

    const labels = periodLabels(selectedPeriod);
    const userGrowthData = labels.map((label, index) => {
      const match = selectedPeriod.granularity === "day"
        ? userGrowthAggregation.find((item) => item._id.day === index + 1)
        : userGrowthAggregation.find((item) => label.endsWith(`${item._id.year}`) && label.startsWith(String(item._id.month).padStart(2, "0")));
      return match?.count || 0;
    });

    // 4. Recipe distribution by category
    const recipeCategoryAggregation = await Recipe.aggregate([
      { $match: { deleted: { $ne: true } } },
      {
        $group: {
          _id: "$category",
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
    ]);

    const categoryMap = {
      main: "Món chính",
      side: "Món phụ",
      dessert: "Tráng miệng",
      drink: "Đồ uống",
      base_starch: "Tinh bột cơ bản",
      light_supplement: "Bổ sung nhẹ",
      one_dish_meal: "Món ăn một món",
      soup_veg: "Canh rau",
    };

    const recipeDistribution = {
      labels: recipeCategoryAggregation.map((item) => categoryMap[item._id] || item._id || "Khác"),
      data: recipeCategoryAggregation.map((item) => item.count),
    };

    // 5. Top recipes table với thông tin đầy đủ
    const topRecipesTable = await Promise.all(
      topRecipesAggregation.map(async (item) => {
        const recipe = await Recipe.findById(item._id).lean();
        return {
          id: item._id,
          name: recipe?.name || "Unknown",
          author: recipe?.createdBy === "admin" ? "admin" : "user",
          usageCount: item.usageCount,
          avgCalories: Math.round(
            item.avgCalories
              ?? recipe?.nutrition?.calories
              ?? recipe?.totalNutritionPerServing?.calories
              ?? 0,
          ),
        };
      })
    );

    res.json({
      stats: {
        totalUsers,
        totalRecipes,
        totalIngredients,
        totalMealPlans,
        mostPopularRecipe,
      },
      userGrowth: {
        labels,
        data: userGrowthData,
      },
      period: { type: selectedPeriod.period, year: selectedPeriod.year, month: selectedPeriod.month },
      recipeDistribution,
      topRecipes: topRecipesTable,
    });
  } catch (error) {
    console.error("Get dashboard stats error:", error);
    res.status(500).json({ message: error.message });
  }
};


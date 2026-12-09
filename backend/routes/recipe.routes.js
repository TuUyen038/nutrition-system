const express = require("express");
const multer = require("multer");
const router = express.Router();
const upload = multer({ dest: "uploads/" });

const {
  searchByIngredientName,
  searchByImage,
  smartSearch,
  checkRecipeWarnings,
  getAllRecipe,
  findRecipeByName,
  detectImage,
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
} = require("../controllers/recipe.controller");

const { authenticate, authorize } = require("../middlewares/auth");
const { auditRequest, requireAuditReason } = require("../middlewares/auditLog");

/* =====================================================
   PUBLIC ROUTES
===================================================== */

// search & filter
router.get("/search", getAllRecipe); // thay cho "/"
router.get("/search/by-ingredient", searchByIngredientName);
router.get("/search/by-name/:foodName", findRecipeByName);

// stats
router.get("/stats", getRecipeStats);

// validate
router.get("/validate/duplicate-name", checkDuplicateName);

// detail
router.get("/:id", getRecipeById); // chuẩn REST


/* =====================================================
   AUTHENTICATED ROUTES
===================================================== */

router.use(authenticate);

// AI / image
router.post("/ai/search-by-image", upload.single("foodImage"), searchByImage);
router.post("/smart-search", upload.single("foodImage"), smartSearch);
router.post("/warnings/check", checkRecipeWarnings);
router.post("/ai/detect-food", upload.single("foodImage"), detectImage);
router.post("/ai/extract-ingredients", findIngredientsByAi);
router.get("/ai/recommendations/:foodName", findIngrAndInstrByAi);

// nutrition
router.post("/nutrition/fallback", getBackUpNutrition);

// ingredient utils
router.post("/ingredients/substitutions", getIngredientSubstitutions);


/* =====================================================
   ADMIN ONLY ROUTES
===================================================== */

router.post("/", authorize("ADMIN"), auditRequest("CREATE", "Recipe"), createNewRecipe);
router.put(
  "/:id",
  authorize("ADMIN"),
  auditRequest("UPDATE", "Recipe"),
  requireAuditReason({ when: (req) => req.body?.status !== undefined || req.body?.verified !== undefined }),
  updateRecipe,
);
router.delete(
  "/:id",
  authorize("ADMIN"),
  requireAuditReason(),
  deleteRecipe,
);

module.exports = router;

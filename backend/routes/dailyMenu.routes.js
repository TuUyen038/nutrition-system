const express = require('express');
const dailyMenuController = require('../controllers/dailyMenu.controller');
const { authenticate } = require('../middlewares/auth');
const { auditRequest } = require('../middlewares/auditLog');
const rcmController = require("../controllers/mealRcm.controller");
const { validateAdd, validateUpdateRecipe, validateDeleteRecipe, validateUpdateStatus, validateCreateDailyMenu } = require('../middlewares/dailyMenu.validator');

const router = express.Router();

// Tất cả route đều cần xác thực
router.use(authenticate);

router.post("/add-recipe", auditRequest("CREATE", "DailyMenu"), validateAdd, dailyMenuController.addRecipe);
router.patch("/update-status", auditRequest("UPDATE", "DailyMenu"), validateUpdateStatus, dailyMenuController.updateStatus);
router.patch("/update-recipe", auditRequest("UPDATE", "DailyMenu"), validateUpdateRecipe, dailyMenuController.updateRecipe);
router.delete("/delete-recipe", auditRequest("DELETE", "DailyMenu"), validateDeleteRecipe, dailyMenuController.deleteRecipe);
router.post("/recommendations/day", auditRequest("CREATE", "DailyMenu"), validateCreateDailyMenu, dailyMenuController.suggestDailyMenuV2);
router.get("/by-range", dailyMenuController.getDailyMenusByRange);
router.get("/by-date", dailyMenuController.getDailyMenuByDate);
//v1
// router.post("/suggest", dailyMenuController.suggestDailyMenu);
// router.get('/recipes', dailyMenuController.getRecipesByDateAndStatus)
// router.post('/', validateCreateDailyMenu, dailyMenuController.createDailyMenu);

module.exports = router;

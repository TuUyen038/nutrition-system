import React, { useEffect, useState } from "react";
import { Box, Grid, Divider, Card } from "@mui/material";
import MDBox from "components/MDBox";
import MDTypography from "components/MDTypography";
import DashboardLayout from "examples/LayoutContainers/DashboardLayout";
import DashboardNavbar from "examples/Navbars/DashboardNavbar";
import BigFoodCard from "examples/Cards/FoodCards/BigFoodCard";
import { findRecipeById } from "services/recipeApi";
import { useParams, useNavigate } from "react-router-dom";
import MDButton from "components/MDButton";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";

const SOURCE_LABELS = {
  savoury: "Savoury",
  viendinhduong: "Viện dinh dưỡng Việt Nam",
  admin: "System",
  user: "User",
  imported: "Imported",
  manual: "Manual",
  ai: "AI",
};

function AdminRecipeDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [recipe, setRecipe] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const data = await findRecipeById(id);
        setRecipe(data);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [id]);

  if (isLoading)
    return (
      <DashboardLayout>
        <DashboardNavbar />
        <Box p={2}>Loading...</Box>
      </DashboardLayout>
    );
  if (!recipe)
    return (
      <DashboardLayout>
        <DashboardNavbar />
        <Box p={2}>Không tìm thấy món ăn</Box>
      </DashboardLayout>
    );

  const {
    name,
    imageUrl,
    description,
    ingredients,
    instructions,
    totalNutrition,
    totalNutritionPerServing,
    servings,
    source,
  } = recipe;
  const nutrition = {
    ...(totalNutritionPerServing || {}),
    ...(totalNutrition || {}),
    calories: totalNutrition?.calories ?? totalNutritionPerServing?.calories,
  };
  const hasNutrition = Object.keys(nutrition).some((key) => nutrition[key] !== null && nutrition[key] !== undefined);
  const calories = nutrition.calories ?? "-";
  const sourceLabel = SOURCE_LABELS[source] || source || "Chưa xác định";
  return (
    <DashboardLayout>
      <DashboardNavbar />

      <Box pt={2} px={3}>
        {/* Back button */}
        <MDBox mb={2}>
          <MDButton
            variant="outlined"
            color="info"
            size="small"
            startIcon={<ArrowBackIcon />}
            onClick={() => navigate("/admin/recipes")}
          >
            Quay lại danh sách
          </MDButton>
        </MDBox>

        {/* Tên + hình + mô tả */}
        <Grid container spacing={3} alignItems="flex-start">
          <Grid item xs={12} md={4}>
            <BigFoodCard
              imageUrl={imageUrl}
              label={`${calories} kcal`}
              title={name}
              description={description}
            />
          </Grid>

          <Grid item xs={12} md={8}>
            {/* Tổng quan dinh dưỡng */}
            <Card sx={{ p: 2 }}>
              <MDBox mb={3} px={2} pt={2}>
                <MDTypography variant="h6">Thông tin dinh dưỡng</MDTypography>
                <Divider sx={{ mb: 1 }} />
                <Grid container spacing={1}>
                  {hasNutrition ? (
                    Object.entries(nutrition).map(([key, value]) => (
                      <Grid item xs={6} sm={4} md={3} key={key}>
                        <MDTypography variant="button" color="text">
                          {key.charAt(0).toUpperCase() + key.slice(1)}:{" "}
                          {value?.toFixed?.(1) || value}
                        </MDTypography>
                      </Grid>
                    ))
                  ) : (
                    <Grid item xs={12}>
                      <MDTypography variant="button" color="dark">
                        Chưa có thông tin dinh dưỡng
                      </MDTypography>
                    </Grid>
                  )}
                  <Grid item xs={6}>
                    <MDTypography variant="button" color="dark">
                      Servings: {servings}
                    </MDTypography>
                  </Grid>
                </Grid>
              </MDBox>

              {/* Nguyên liệu */}
              <MDBox mb={3} px={2}>
                <MDTypography variant="h6">Nguyên liệu</MDTypography>
                <Divider sx={{ mb: 1 }} />
                <Grid container spacing={2}>
                  {Array.isArray(ingredients) && ingredients.length > 0 ? (
                    ingredients.map((item, index) => (
                      <Grid item xs={6} key={index}>
                        <MDTypography variant="button" color="text">
                          {item.name} {item.quantity?.amount} {item.quantity?.unit || "g"}
                        </MDTypography>
                      </Grid>
                    ))
                  ) : (
                    <Grid item xs={12}>
                      <MDTypography variant="button" color="dark">
                        Chưa có nguyên liệu
                      </MDTypography>
                    </Grid>
                  )}
                </Grid>
              </MDBox>

              {/* Hướng dẫn */}
              <MDBox mb={3} px={2}>
                <MDTypography variant="h6">Công thức nấu</MDTypography>
                <Divider sx={{ mb: 1 }} />
                <Grid container spacing={2}>
                  {Array.isArray(instructions) && instructions.length > 0 ? (
                    instructions.map((item, index) => (
                      <Grid item xs={12} key={index}>
                        <MDTypography variant="button" color="text">
                          {item}
                        </MDTypography>
                      </Grid>
                    ))
                  ) : (
                    <Grid item xs={12}>
                      <MDTypography variant="button" color="dark">
                        Chưa có công thức nấu
                      </MDTypography>
                    </Grid>
                  )}
                </Grid>
              </MDBox>

              {/* Nguồn */}
              <MDBox mb={3} px={2}>
                <MDTypography variant="h6">Nguồn</MDTypography>
                <Divider sx={{ mb: 1 }} />
                <MDTypography variant="button" color="dark">
                  {sourceLabel}
                </MDTypography>
              </MDBox>
            </Card>
          </Grid>
        </Grid>
      </Box>
    </DashboardLayout>
  );
}

export default AdminRecipeDetail;

import { useEffect, useMemo, useRef, useState } from "react";
import Grid from "@mui/material/Grid";
import { Card, Divider, CircularProgress, Box, MenuItem, TextField, LinearProgress } from "@mui/material";

import DashboardLayout from "examples/LayoutContainers/DashboardLayout";
import DashboardNavbar from "examples/Navbars/DashboardNavbar";

import MDBox from "components/MDBox";
import MDTypography from "components/MDTypography";

import DefaultDoughnutChart from "examples/Charts/DoughnutCharts/DefaultDoughnutChart";
import LineChart from "examples/Charts/LineChart";

import AdminStatsCards from "./components/AdminStatsCards";
import TopRecipesTable from "./components/TopRecipesTable";

import { getDashboardStats } from "services/adminStatsApi";
import { useToast } from "context/ToastContext";

function AdminDashboard() {
  const { showError } = useToast();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [donutData, setDonutData] = useState(null);
  const [userLineData, setUserLineData] = useState(null);
  const [topRecipes, setTopRecipes] = useState([]);
  const overviewStatsLoaded = useRef(false);
  const now = new Date();
  const firstYear = 2025;
  const availableYears = Array.from(
    { length: Math.max(now.getFullYear() - firstYear + 1, 1) },
    (_, index) => firstYear + index,
  );
  const [period, setPeriod] = useState("sixMonths");
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);

  const [isInitialLoad, setIsInitialLoad] = useState(true); // Chỉ dùng cho lần đầu
  useEffect(() => {
    const fetchData = async () => {
      try {
        const data = await getDashboardStats({
          period,
          year: period === "month" || period === "year" ? selectedYear : undefined,
          month: period === "month" ? selectedMonth : undefined,
        });
        // 4 stat tổng quan không phụ thuộc khoảng thời gian đã chọn.
        // Chỉ lấy một lần để đổi bộ lọc không làm chúng bị cập nhật lại.
        if (!overviewStatsLoaded.current && data.stats) {
          setStats(data.stats);
          overviewStatsLoaded.current = true;
        }
        
        // Format data cho donut chart
        setDonutData({
          labels: data.recipeDistribution.labels,
          datasets: {
            label: "Số công thức",
            data: data.recipeDistribution.data,
          },
        });

        // Format data cho line chart
        setUserLineData({
          labels: data.userGrowth.labels,
          datasets: [
            {
              label: "Người dùng mới",
              data: data.userGrowth.data,
            },
          ],
        });

        setTopRecipes(data.topRecipes || []);
      } catch (err) {
        showError(err.message);
      } finally {
        setLoading(false);
        setIsInitialLoad(false); // Kết thúc lần load đầu tiên
      }
    };

    fetchData();
  }, [period, selectedYear, selectedMonth]);

  const memoizedLineData = useMemo(() => userLineData, [userLineData]);
const memoizedDonutData = useMemo(() => donutData, [donutData]);

const lineChartComponent = useMemo(() => {
    if (!userLineData) return null;
    return (
      <LineChart
                  icon={{ color: "primary", component: "show_chart" }}
        title="Tăng trưởng người dùng"
        description="Số lượng người dùng mới theo từng tháng"
        chart={userLineData}
        chartOptions={{
                    beginAtZero: true,
                    yAxisLabel: "người",
                  }}
      />
    );
  }, [userLineData]); // Chỉ re-render khi userLineData thay đổi

  const donutChartComponent = useMemo(() => {
    if (!donutData) return null;
    return (
      <DefaultDoughnutChart
        color="info"
        title="Phân bố loại món ăn"
        description="Tỉ lệ các nhóm món phổ biến trong hệ thống"
        chart={donutData}
      />
    );
  }, [donutData]);

  const reportSelectSx = {
    label: { pb: 1 },
    ".css-12n1zae-MuiInputBase-root-MuiOutlinedInput-root": {
      lineHeight: "3.12",
    },
    "& .MuiOutlinedInput-root": {
      backgroundColor: "#ffffff",
      "& fieldset": {
        borderColor: "#8b9bb5",
        borderWidth: 1.5,
      },
      "&:hover fieldset": { borderColor: "#344767" },
      "&.Mui-focused fieldset": { borderColor: "#1976d2" },
    },
    "& .MuiInputLabel-root": {
      color: "#43536d",
      fontWeight: 600,
      backgroundColor: "#f5f8fc",
      padding: "0 5px",
    },
    "& .MuiSelect-select": {
      color: "#26364d",
      fontWeight: 600,
    },
  };

  if (loading && isInitialLoad) {
    return (
      <DashboardLayout>
        <DashboardNavbar />
        <MDBox py={3}>
          <Box display="flex" justifyContent="center" alignItems="center" minHeight={400}>
            <CircularProgress />
          </Box>
        </MDBox>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <DashboardNavbar />
      <MDBox py={3}>
        {/* Các stat tổng quan không phụ thuộc bộ lọc thời gian. */}
        <AdminStatsCards stats={stats} />

        {/* Container chung cho các báo cáo có bộ lọc thời gian. */}
        <Box
          sx={{
            mt: 3,
            p: 3,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 2,
            bgcolor: "#f5f8fc",
          }}
        >
          <Box display="flex" gap={2} alignItems="center" flexWrap="wrap">
            <Box sx={{ width: 210 }}>
              <TextField fullWidth select size="small" label="Khoảng thời gian" value={period} onChange={(event) => setPeriod(event.target.value)} sx={reportSelectSx}>
                <MenuItem value="sixMonths">6 tháng gần đây</MenuItem>
                <MenuItem value="month">Theo tháng</MenuItem>
                <MenuItem value="year">Theo năm</MenuItem>
                <MenuItem value="all">Từ 2025 đến nay</MenuItem>
              </TextField>
            </Box>
            {period === "month" && (
              <>
                <Box sx={{ width: 150 }}>
                  <TextField fullWidth select size="small" label="Năm" value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))} sx={reportSelectSx}>
                    {availableYears.map((year) => <MenuItem key={year} value={year}>{year}</MenuItem>)}
                  </TextField>
                </Box>
                <Box sx={{ width: 150 }}>
                  <TextField fullWidth select size="small" label="Tháng" value={selectedMonth} onChange={(event) => setSelectedMonth(Number(event.target.value))} sx={reportSelectSx}>
                    {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                      <MenuItem key={month} value={month}>Tháng {month}</MenuItem>
                    ))}
                  </TextField>
                </Box>
              </>
            )}
            {period === "year" && (
              <Box sx={{ width: 150 }}>
                <TextField fullWidth select size="small" label="Năm" value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))} sx={reportSelectSx}>
                  {availableYears.map((year) => <MenuItem key={year} value={year}>{year}</MenuItem>)}
                </TextField>
              </Box>
            )}
            {loading && !isInitialLoad && <LinearProgress sx={{ flex: 1, minWidth: 120 }} />}
          </Box>

        {/* Hàng biểu đồ chính: tăng trưởng user + phân bố món ăn */}
        <MDBox mt={3}>
          <Grid container spacing={3}>
            {/* Line chart: tăng trưởng người dùng */}
            <Grid item xs={12} md={7} lg={8}>
              <Card sx={{ p: 3, height: "100%" }}>
                {lineChartComponent}
              </Card>
            </Grid>

            {/* Doughnut chart: phân bố loại món ăn */}
            <Grid item xs={12} md={5} lg={4}>
              <Card sx={{ p: 3, height: "100%" }}>
                {donutChartComponent}
              </Card>
            </Grid>
          </Grid>
        </MDBox>

        {/* Bảng top món ăn */}
        <MDBox mt={3}>
          <Card sx={{ p: 3 }}>
            <MDTypography variant="h6" color="dark" mb={2}>
              Món ăn được sử dụng nhiều nhất
            </MDTypography>
            <Divider sx={{ mb: 2 }} />
            <TopRecipesTable topRecipes={topRecipes} />
          </Card>
        </MDBox>
        </Box>
      </MDBox>
    </DashboardLayout>
  );
}

export default AdminDashboard;

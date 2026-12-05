import { useEffect, useMemo, useState } from "react";
import { Card, Grid, IconButton, Tooltip } from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import DashboardLayout from "examples/LayoutContainers/DashboardLayout";
import DashboardNavbar from "examples/Navbars/DashboardNavbar";
import MDBox from "components/MDBox";
import MDTypography from "components/MDTypography";
import { getExercises, importExercises } from "services/exerciseApi";
import { useToast } from "context/ToastContext";
import ExerciseFilters from "./components/ExerciseFilters";
import ExerciseTable from "./components/ExerciseTable";

function ExerciseManagement() {
  const { showError, showSuccess } = useToast();
  const [exercises, setExercises] = useState([]);
  const [filters, setFilters] = useState({
    search: "",
    difficulty: "",
    activityType: "",
    exerciseType: "",
    video: "",
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const limit = 20;

  const loadExercises = async () => {
    try { setLoading(true); setExercises(await getExercises(filters)); }
    catch (error) { showError(error.message || "Không thể tải danh sách bài tập"); setExercises([]); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const timer = window.setTimeout(loadExercises, filters.search ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [filters]);
  useEffect(() => setPage(1), [filters]);

  const pagination = useMemo(() => ({ page, limit, total: exercises.length, totalPages: Math.max(1, Math.ceil(exercises.length / limit)) }), [exercises.length, page]);
  const pageExercises = useMemo(() => exercises.slice((page - 1) * limit, page * limit), [exercises, page]);

  const handleImport = async () => {
    try {
      setImporting(true);
      const result = await importExercises();
      showSuccess(`Đã nhập ${result.data?.imported || 0} bài tập và cập nhật metadata.`);
      await loadExercises();
    } catch (error) { showError(error.message || "Không thể nhập dữ liệu bài tập"); }
    finally { setImporting(false); }
  };

  return (
    <DashboardLayout>
      <DashboardNavbar />
      <MDBox py={3}>
        <MDBox display="flex" justifyContent="space-between" alignItems="center" mb={2}>
          <div>
            <MDTypography variant="h5" fontWeight="medium">Quản lý bài tập</MDTypography>
            <MDTypography variant="button" color="text">Theo dõi và cập nhật danh sách bài tập phục vụ kế hoạch tập luyện</MDTypography>
          </div>
          <Tooltip title="Nhập và cập nhật bài tập từ Wger">
            <span><IconButton color="primary" onClick={handleImport} disabled={importing} sx={{ borderRadius: "12px", boxShadow: 2 }}><RefreshIcon /></IconButton></span>
          </Tooltip>
        </MDBox>
        <Grid container spacing={3}><Grid item xs={12}><Card sx={{ p: 3 }}>
          <ExerciseFilters filters={filters} onFiltersChange={setFilters} />
          <Grid item xs={12} sx={{ textAlign: "right", mb: 1 }}><MDTypography variant="caption" color="text">Hiển thị danh sách bài tập và metadata đã được chuẩn hóa</MDTypography></Grid>
          <ExerciseTable loading={loading} exercises={pageExercises} pagination={pagination} onPageChange={setPage} />
        </Card></Grid></Grid>
      </MDBox>
    </DashboardLayout>
  );
}

export default ExerciseManagement;

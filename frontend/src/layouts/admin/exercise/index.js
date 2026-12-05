import { useEffect, useMemo, useState } from "react";
import { Button, Card, Grid, IconButton, Tooltip } from "@mui/material";
import CloudDownloadIcon from "@mui/icons-material/CloudDownload";
import AddIcon from "@mui/icons-material/Add";
import DashboardLayout from "examples/LayoutContainers/DashboardLayout";
import DashboardNavbar from "examples/Navbars/DashboardNavbar";
import MDBox from "components/MDBox";
import MDTypography from "components/MDTypography";
import { createExercise, deleteExercise, getExerciseById, getExercises, importExercises, updateExercise } from "services/exerciseApi";
import { useToast } from "context/ToastContext";
import ExerciseFilters from "./components/ExerciseFilters";
import ExerciseTable from "./components/ExerciseTable";
import ExerciseFormDialog from "./components/ExerciseFormDialog";
import DeleteConfirmDialog from "components/shared/DeleteConfirmDialog";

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
  const [formOpen, setFormOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [exerciseToDelete, setExerciseToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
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

  const handleAdd = () => {
    setEditingExercise(null);
    setFormOpen(true);
  };

  const handleEdit = async (exercise) => {
    try {
      setSaving(true);
      const exerciseDetails = await getExerciseById(exercise.exerciseId, "en");
      setEditingExercise(exerciseDetails);
      setFormOpen(true);
    } catch (error) {
      showError(error.message || "Không thể tải thông tin bài tập để chỉnh sửa.");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (formData) => {
    try {
      setSaving(true);
      if (editingExercise) {
        await updateExercise(editingExercise.exerciseId, formData);
        showSuccess("Đã cập nhật bài tập.");
      } else {
        await createExercise(formData);
        showSuccess("Đã thêm bài tập.");
      }
      setFormOpen(false);
      setEditingExercise(null);
      setPage(1);
      await loadExercises();
    } catch (error) {
      showError(error.message || "Không thể lưu bài tập.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (reason) => {
    if (!exerciseToDelete) return;
    try {
      setDeleting(true);
      await deleteExercise(exerciseToDelete.exerciseId, reason);
      showSuccess(`Đã xóa bài tập "${exerciseToDelete.name}".`);
      setDeleteOpen(false);
      setExerciseToDelete(null);
      setPage(1);
      await loadExercises();
    } catch (error) {
      showError(error.message || "Không thể xóa bài tập.");
    } finally {
      setDeleting(false);
    }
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
          <MDBox display="flex" gap={1}>
            <Tooltip title="Thêm bài tập">
              <span><IconButton color="primary" onClick={handleAdd} sx={{ borderRadius: "12px", boxShadow: 2 }}><AddIcon /></IconButton></span>
            </Tooltip>
            <Button
              variant="contained"
              color="info"
              onClick={handleImport}
              disabled={importing}
              startIcon={<CloudDownloadIcon />}
            >
              {importing ? "Đang import..." : "Import bài tập"}
            </Button>
          </MDBox>
        </MDBox>
        <Grid container spacing={3}><Grid item xs={12}><Card sx={{ p: 3 }}>
          <ExerciseFilters filters={filters} onFiltersChange={setFilters} />
          <Grid item xs={12} sx={{ textAlign: "right", mb: 1 }}><MDTypography variant="caption" color="text">Hiển thị danh sách bài tập và metadata đã được chuẩn hóa</MDTypography></Grid>
          <ExerciseTable
            loading={loading}
            exercises={pageExercises}
            pagination={pagination}
            onPageChange={setPage}
            onEdit={handleEdit}
            onDelete={(exercise) => {
              setExerciseToDelete(exercise);
              setDeleteOpen(true);
            }}
          />
        </Card></Grid></Grid>
      </MDBox>
      <ExerciseFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingExercise(null);
        }}
        onSubmit={handleSave}
        exercise={editingExercise}
        saving={saving}
      />
      <DeleteConfirmDialog
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false);
          setExerciseToDelete(null);
        }}
        onConfirm={handleDelete}
        title="Xác nhận xóa bài tập"
        itemName={exerciseToDelete?.name}
        requireReason
        loading={deleting}
      />
    </DashboardLayout>
  );
}

export default ExerciseManagement;

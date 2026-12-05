import { useEffect, useState } from "react";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  TextField,
} from "@mui/material";
import MDButton from "components/MDButton";
import MDTypography from "components/MDTypography";
import PropTypes from "prop-types";
import { useToast } from "context/ToastContext";

const ACTIVITY_TYPES = [
  "strength_training",
  "calisthenics",
  "cardio_machine",
  "hiit",
  "aerobic_dance",
  "yoga_stretching",
  "functional_training",
];
const DIFFICULTIES = ["beginner", "intermediate", "advanced"];
const EXERCISE_TYPES = ["compound", "isolation", "cardio", "mobility", "stretching"];
const IMPACT_LEVELS = ["low", "medium", "high"];

const emptyForm = {
  exerciseId: "",
  name: "",
  name_vi: "",
  categoryId: "",
  category: "",
  description: "",
  description_vi: "",
  equipment: "",
  muscles: "",
  muscles_secondary: "",
  images: "",
  videos: "",
  activityType: "",
  difficulty: "",
  exerciseType: "",
  impactLevel: "",
  fatigueScore: "",
  suitableGoals: "",
  avoidFor: "",
};

const lines = (value) => String(value || "").split("\n").map((item) => item.trim()).filter(Boolean);
const displayLines = (items) => (items || []).map((item) => (typeof item === "string" ? item : item?.name)).filter(Boolean).join("\n");

function mapNamedItems(value, existingItems = []) {
  return lines(value).map((name) => {
    const existing = existingItems.find((item) => item.name?.toLowerCase() === name.toLowerCase());
    return existing ? { ...existing, name } : { name };
  });
}

function ExerciseFormDialog({ open, onClose, onSubmit, exercise, saving = false }) {
  const { showError } = useToast();
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    if (!open) return;
    if (!exercise) {
      setForm({ ...emptyForm, activityType: "strength_training" });
      return;
    }

    setForm({
      exerciseId: exercise.exerciseId ?? "",
      name: exercise.name || "",
      name_vi: exercise.name_vi || "",
      categoryId: exercise.categoryId ?? "",
      category: exercise.category || "",
      description: exercise.description || "",
      description_vi: exercise.description_vi || "",
      equipment: displayLines(exercise.equipment),
      muscles: displayLines(exercise.muscles),
      muscles_secondary: displayLines(exercise.muscles_secondary),
      images: (exercise.images || []).join("\n"),
      videos: (exercise.videos || []).join("\n"),
      activityType: exercise.activityType || "",
      difficulty: exercise.difficulty || "",
      exerciseType: exercise.exerciseType || "",
      impactLevel: exercise.impactLevel || "",
      fatigueScore: exercise.fatigueScore ?? "",
      suitableGoals: (exercise.suitableGoals || []).join("\n"),
      avoidFor: (exercise.avoidFor || []).join("\n"),
    });
  }, [exercise, open]);

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const handleSubmit = () => {
    const exerciseId = Number(form.exerciseId);
    if (!exercise && (!Number.isInteger(exerciseId) || exerciseId <= 0)) {
      showError("Exercise ID phải là số nguyên dương.");
      return;
    }
    if (!form.name.trim()) {
      showError("Tên bài tập (tiếng Anh) là bắt buộc.");
      return;
    }
    if (form.fatigueScore !== "" && (Number(form.fatigueScore) < 1 || Number(form.fatigueScore) > 10)) {
      showError("Fatigue Score phải nằm trong khoảng 1 đến 10.");
      return;
    }

    onSubmit({
      ...(exercise ? {} : { exerciseId }),
      name: form.name.trim(),
      name_vi: form.name_vi.trim(),
      categoryId: form.categoryId === "" ? null : Number(form.categoryId),
      category: form.category.trim(),
      description: form.description,
      description_vi: form.description_vi,
      equipment: mapNamedItems(form.equipment, exercise?.equipment),
      muscles: mapNamedItems(form.muscles, exercise?.muscles),
      muscles_secondary: mapNamedItems(form.muscles_secondary, exercise?.muscles_secondary),
      images: lines(form.images),
      videos: lines(form.videos),
      activityType: form.activityType,
      difficulty: form.difficulty,
      exerciseType: form.exerciseType,
      impactLevel: form.impactLevel,
      fatigueScore: form.fatigueScore === "" ? null : Number(form.fatigueScore),
      suitableGoals: lines(form.suitableGoals),
      avoidFor: lines(form.avoidFor),
    });
  };

  const renderSelect = (field, label, options) => (
    <Grid item xs={12} sm={6} md={3} key={field}>
      <TextField
        select
        fullWidth
        label={label}
        value={form[field]}
        onChange={update(field)}
        sx={{
          label: { pb: 1 },
          ".css-12n1zae-MuiInputBase-root-MuiOutlinedInput-root": {
            lineHeight: "3.12",
          },
        }}
      >
        <MenuItem value="">Không chọn</MenuItem>
        {options.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
      </TextField>
    </Grid>
  );

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <MDTypography variant="h6">{exercise ? "Chỉnh sửa bài tập" : "Thêm bài tập"}</MDTypography>
      </DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={2} mt={0.5}>
          <Grid item xs={12} sm={4}>
            <TextField required fullWidth type="number" label="Exercise ID" value={form.exerciseId} onChange={update("exerciseId")} disabled={Boolean(exercise)} inputProps={{ min: 1, step: 1 }} helperText={exercise ? "Không thể thay đổi ID sau khi tạo." : "ID duy nhất, bắt buộc."} />
          </Grid>
          <Grid item xs={12} sm={8}>
            <TextField required fullWidth label="Tên bài tập (tiếng Anh)" value={form.name} onChange={update("name")} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Tên tiếng Việt (tùy chọn)" value={form.name_vi} onChange={update("name_vi")} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField fullWidth type="number" label="Category ID" value={form.categoryId} onChange={update("categoryId")} inputProps={{ min: 0, step: 1 }} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField fullWidth label="Danh mục" value={form.category} onChange={update("category")} />
          </Grid>
          {renderSelect("activityType", "Hoạt động", ACTIVITY_TYPES)}
          {renderSelect("exerciseType", "Loại bài tập", EXERCISE_TYPES)}
          {renderSelect("difficulty", "Độ khó", DIFFICULTIES)}
          {renderSelect("impactLevel", "Mức tác động", IMPACT_LEVELS)}
          <Grid item xs={12} sm={4}>
            <TextField fullWidth type="number" label="Fatigue Score (1-10)" value={form.fatigueScore} onChange={update("fatigueScore")} inputProps={{ min: 1, max: 10, step: 1 }} />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth multiline minRows={3} label="Mô tả (HTML tùy chọn)" value={form.description} onChange={update("description")} helperText="Có thể dùng thẻ p, ol, ul, li để định dạng hướng dẫn." />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth multiline minRows={3} label="Mô tả tiếng Việt (HTML tùy chọn)" value={form.description_vi} onChange={update("description_vi")} helperText="Có thể dùng thẻ p, ol, ul, li để định dạng hướng dẫn." />
          </Grid>
          {[
            ["equipment", "Thiết bị (mỗi dòng một tên)"],
            ["muscles", "Nhóm cơ chính (mỗi dòng một tên)"],
            ["muscles_secondary", "Nhóm cơ phụ (mỗi dòng một tên)"],
            ["images", "URL hình ảnh (mỗi dòng một URL)"],
            ["videos", "URL video (mỗi dòng một URL)"],
            ["suitableGoals", "Mục tiêu phù hợp (mỗi dòng một giá trị)"],
            ["avoidFor", "Không phù hợp với (mỗi dòng một giá trị)"],
          ].map(([field, label]) => (
            <Grid item xs={12} sm={6} key={field}>
              <TextField fullWidth multiline minRows={2} label={label} value={form[field]} onChange={update(field)} />
            </Grid>
          ))}
        </Grid>
      </DialogContent>
      <DialogActions>
        <MDButton variant="outlined" color="secondary" onClick={onClose} disabled={saving}>Hủy</MDButton>
        <MDButton variant="contained" color="info" onClick={handleSubmit} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</MDButton>
      </DialogActions>
    </Dialog>
  );
}

ExerciseFormDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  exercise: PropTypes.shape({
    exerciseId: PropTypes.number,
    name: PropTypes.string,
    name_vi: PropTypes.string,
    categoryId: PropTypes.number,
    category: PropTypes.string,
    description: PropTypes.string,
    description_vi: PropTypes.string,
    equipment: PropTypes.array,
    muscles: PropTypes.array,
    muscles_secondary: PropTypes.array,
    images: PropTypes.array,
    videos: PropTypes.array,
    activityType: PropTypes.string,
    difficulty: PropTypes.string,
    exerciseType: PropTypes.string,
    impactLevel: PropTypes.string,
    fatigueScore: PropTypes.number,
    suitableGoals: PropTypes.arrayOf(PropTypes.string),
    avoidFor: PropTypes.arrayOf(PropTypes.string),
  }),
  saving: PropTypes.bool,
};

export default ExerciseFormDialog;

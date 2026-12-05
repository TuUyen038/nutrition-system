import Grid from "@mui/material/Grid";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { IconButton, InputAdornment, Tooltip } from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import MDBox from "components/MDBox";
import PropTypes from "prop-types";
import { ACTIVITY_LABELS, EXERCISE_TYPE_LABELS } from "../constants";

function ExerciseFilters({ filters, onFiltersChange }) {
  const update = (key) => (event) => onFiltersChange({ ...filters, [key]: event.target.value });
  return <MDBox mb={3}><Grid container spacing={3} alignItems="center">
    <Grid item xs={12} md={4}><TextField fullWidth size="small" placeholder="Tìm kiếm theo tên hoặc mô tả…" value={filters.search} onChange={update("search")} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>, endAdornment: filters.search ? <InputAdornment position="end"><Tooltip title="Xóa"><IconButton size="small" onClick={() => onFiltersChange({ ...filters, search: "" })}><ClearIcon fontSize="small" /></IconButton></Tooltip></InputAdornment> : null }} sx={{ ".MuiOutlinedInput-root": { borderRadius: 10 } }} /></Grid>
    <Grid item xs={12} sm={6} md={2}><TextField fullWidth select size="small" label="Độ khó" value={filters.difficulty} onChange={update("difficulty")}><MenuItem value="">Tất cả</MenuItem>{["beginner", "intermediate", "advanced"].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></Grid>
    <Grid item xs={12} sm={6} md={2}><TextField fullWidth select size="small" label="Hoạt động" value={filters.activityType} onChange={update("activityType")}><MenuItem value="">Tất cả</MenuItem>{Object.keys(ACTIVITY_LABELS).map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></Grid>
    <Grid item xs={12} sm={6} md={2}><TextField fullWidth select size="small" label="Loại bài tập" value={filters.exerciseType} onChange={update("exerciseType")}><MenuItem value="">Tất cả</MenuItem>{Object.entries(EXERCISE_TYPE_LABELS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField></Grid>
    <Grid item xs={12} sm={6} md={2}><TextField fullWidth select size="small" label="Video" value={filters.video} onChange={update("video")}><MenuItem value="">Tất cả</MenuItem><MenuItem value="yes">Có</MenuItem><MenuItem value="no">Không</MenuItem></TextField></Grid>
  </Grid></MDBox>;
}

ExerciseFilters.propTypes = { filters: PropTypes.shape({ search: PropTypes.string, difficulty: PropTypes.string, activityType: PropTypes.string, exerciseType: PropTypes.string, video: PropTypes.string }).isRequired, onFiltersChange: PropTypes.func.isRequired };
export default ExerciseFilters;

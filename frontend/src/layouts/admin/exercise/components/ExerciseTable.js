import { useState } from "react";
import { Box, Chip, IconButton, LinearProgress, Tooltip } from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MDTypography from "components/MDTypography";
import Pagination from "components/shared/Pagination";
import PropTypes from "prop-types";
import { ACTIVITY_LABELS, DIFFICULTY_LABELS } from "../constants";

const cellStyle = { padding: "10px 12px", borderRight: "1px solid #eee", verticalAlign: "top" };
const names = (items) => items?.map((item) => item.name).filter(Boolean).join(", ") || "-";
const displayName = (exercise) => exercise?.name?.trim() || "Chưa có tên";
const displayDescription = (exercise) => exercise?.description?.trim() || "Chưa có mô tả.";
const displayVietnameseDescription = (exercise) => exercise?.description_vi?.trim();
const hasVideos = (exercise) => Array.isArray(exercise?.videos) && exercise.videos.some((video) => String(video || "").trim());
const descriptionHtml = (text) => ({
  __html: text,
});
const CATEGORY_LABELS = {
  Arms: "Arms (Tay)",
  Legs: "Legs (Chân)",
  Abs: "Abs (Bụng)",
  Chest: "Chest (Ngực)",
  Back: "Back (Lưng)",
  Shoulders: "Shoulders (Vai)",
  Calves: "Calves (Bắp chân)",
  Cardio: "Cardio (Cardio)",
};
const displayCategory = (category) => CATEGORY_LABELS[category] || category || "-";
const displayActivity = (activity) => ACTIVITY_LABELS[activity] || activity || "-";
const displayDifficulty = (difficulty) => DIFFICULTY_LABELS[difficulty] || difficulty || "-";
const IMPACT_LEVEL_LABELS = { low: "Thấp", medium: "Trung bình", high: "Cao" };
const displayImpactLevel = (impactLevel) => IMPACT_LEVEL_LABELS[impactLevel] || impactLevel || "-";

function ExerciseTable({ loading, exercises, pagination, onPageChange, onEdit, onDelete }) {
  const [selected, setSelected] = useState(null);
  return <Box width="100%">
    {loading && <LinearProgress sx={{ mb: 1 }} />}
    <Box sx={{ border: "1px solid", borderColor: "grey.300", borderRadius: 2, overflow: "hidden", bgcolor: "background.paper" }}>
      <Box sx={{ overflowX: "auto" }}><table style={{ width: "100%", minWidth: 950, borderCollapse: "collapse", tableLayout: "fixed" }}>
        <colgroup><col style={{ width: 240 }} /><col style={{ width: 130 }} /><col style={{ width: 150 }} /><col style={{ width: 125 }} /><col style={{ width: 100 }} /><col style={{ width: 85 }} /><col style={{ width: 120 }} /></colgroup>
        <thead style={{ display: "table-header-group" }}><tr style={{ background: "#f5f5f5" }}>{["Tên bài tập", "Nhóm cơ", "Hoạt động", "Loại bài tập", "Độ khó", "Video", "Thao tác"].map((header) => <th key={header} style={{ padding: "10px 12px", borderBottom: "1px solid #d9d9d9", fontWeight: 600, textAlign: header === "Thao tác" ? "center" : "left", whiteSpace: "nowrap" }}><MDTypography variant="button" fontWeight="medium">{header}</MDTypography></th>)}</tr></thead>
        <tbody>{!loading && exercises.length === 0 ? <tr><td colSpan={7} style={{ padding: 18, textAlign: "center" }}><MDTypography variant="button" color="text">Chưa có bài tập nào phù hợp.</MDTypography></td></tr> : exercises.map((exercise, index) => <tr key={exercise.exerciseId} style={{ borderBottom: "1px solid #eee", background: index % 2 === 1 ? "rgba(0,0,0,0.01)" : "transparent" }}>
          <td style={{ ...cellStyle, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={displayName(exercise)}><MDTypography variant="button" fontWeight="medium">{displayName(exercise)}</MDTypography></td>
          <td style={{ ...cellStyle, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={names(exercise.muscles)}><MDTypography variant="caption">{names(exercise.muscles)}</MDTypography></td>
          <td style={{ ...cellStyle, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={displayActivity(exercise.activityType)}><MDTypography variant="caption">{displayActivity(exercise.activityType)}</MDTypography></td>
          <td style={cellStyle}><MDTypography variant="caption">{exercise.exerciseType || "-"}</MDTypography></td>
          <td style={cellStyle}><MDTypography variant="caption">{displayDifficulty(exercise.difficulty)}</MDTypography></td>
          <td style={cellStyle}><Chip size="small" variant="outlined" color={hasVideos(exercise) ? "success" : "default"} sx={{ fontSize: "0.75rem" }} label={hasVideos(exercise) ? "Có" : "Không"} /></td>
          <td style={{ ...cellStyle, textAlign: "center", whiteSpace: "nowrap" }}>
            <Tooltip title="Xem chi tiết"><IconButton size="small" onClick={() => setSelected(exercise)}><VisibilityIcon fontSize="small" /></IconButton></Tooltip>
            <Tooltip title="Chỉnh sửa"><IconButton size="small" onClick={() => onEdit(exercise)}><EditIcon fontSize="small" /></IconButton></Tooltip>
            <Tooltip title="Xóa"><IconButton size="small" color="error" onClick={() => onDelete(exercise)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
          </td>
        </tr>)}</tbody>
      </table></Box>
    </Box>
    {pagination && <Pagination currentPage={pagination.page} totalPages={pagination.totalPages} onPageChange={onPageChange} />}
    {pagination && <Box mt={2} textAlign="center"><MDTypography variant="caption" color="text">Hiển thị {exercises.length} / {pagination.total} bài tập</MDTypography></Box>}
    <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} fullWidth maxWidth="md">
      <DialogTitle>{displayName(selected)}</DialogTitle>
      <DialogContent dividers>
        <Box display="flex" gap={1} flexWrap="wrap" mb={2}>
          <Chip label={`Mã bài tập: ${selected?.exerciseId ?? "-"}`} />
          <Chip label={`Danh mục: ${displayCategory(selected?.category)}`} />
          <Chip label={`Loại hoạt động: ${displayActivity(selected?.activityType)}`} />
          <Chip label={`Loại bài tập: ${selected?.exerciseType || "-"}`} />
          <Chip label={`Độ khó: ${displayDifficulty(selected?.difficulty)}`} />
          <Chip label={`Mức tác động: ${displayImpactLevel(selected?.impactLevel)}`} />
          <Chip label={`Fatigue Score: ${selected?.fatigueScore ?? "-"}`} />
        </Box>
        <MDTypography variant="button" fontWeight="medium">Tên bài tập</MDTypography>
        <MDTypography variant="body2" mb={2}>{selected?.name || "-"}</MDTypography>
        {selected?.name_vi && (
          <>
            <MDTypography variant="button" fontWeight="medium">Tên Tiếng Việt</MDTypography>
            <MDTypography variant="body2" mb={2}>{selected.name_vi}</MDTypography>
          </>
        )}
        <MDTypography variant="button" fontWeight="medium">Mô tả</MDTypography>
        <MDTypography
          component="div"
          variant="body2"
          mb={2}
          sx={{
            "& p": { my: 1 },
            "& ol": { pl: 3, my: 1 },
            "& ul": { pl: 3, my: 1 },
            "& li": { mb: 0.5 },
          }}
          dangerouslySetInnerHTML={descriptionHtml(displayDescription(selected))}
        />
        {selected?.images?.length ? (
          <Box display="grid" gridTemplateColumns="repeat(auto-fit, minmax(240px, 1fr))" gap={2} mb={3}>
            {selected.images.map((image, index) => (
              <Box key={image || index} component="a" href={image} target="_blank" rel="noreferrer" sx={{ display: "block", width: "100%", maxHeight: 360, borderRadius: 1, overflow: "hidden", border: "1px solid #ddd" }}>
                <Box component="img" src={image} alt={`Exercise ${index + 1}`} sx={{ width: "100%", height: "100%", maxHeight: 360, display: "block", objectFit: "contain", bgcolor: "#f7f7f7" }} />
              </Box>
            ))}
          </Box>
        ) : <MDTypography variant="body2" mb={3}>Không có hình ảnh.</MDTypography>}
        {selected?.description_vi && (
          <>
            <MDTypography variant="button" fontWeight="medium">Mô tả Tiếng Việt</MDTypography>
            <MDTypography
              component="div"
              variant="body2"
              mb={2}
              sx={{
                "& p": { my: 1 },
                "& ol": { pl: 3, my: 1 },
                "& ul": { pl: 3, my: 1 },
                "& li": { mb: 0.5 },
              }}
              dangerouslySetInnerHTML={descriptionHtml(displayVietnameseDescription(selected))}
            />
          </>
        )}
        <MDTypography variant="button" fontWeight="medium">Thiết bị</MDTypography>
        <MDTypography variant="body2" mb={2}>{names(selected?.equipment)}</MDTypography>
        <MDTypography variant="button" fontWeight="medium">Nhóm cơ chính</MDTypography>
        <MDTypography variant="body2" mb={2}>{names(selected?.muscles)}</MDTypography>
        <MDTypography variant="button" fontWeight="medium">Nhóm cơ phụ</MDTypography>
        <MDTypography variant="body2" mb={2}>{names(selected?.muscles_secondary)}</MDTypography>
        <MDTypography variant="button" fontWeight="medium">Video</MDTypography>
        {hasVideos(selected) ? (
          <Box mt={1}>
            {selected.videos.filter((video) => String(video || "").trim()).map((video, index) => (
              <MDTypography key={video || index} component="a" href={video} target="_blank" rel="noreferrer" variant="button" color="info" sx={{ display: "inline-block", textDecoration: "underline", fontWeight: "bold", mr: 2 }}>
                Click vào đây để xem video {selected.videos.filter((item) => String(item || "").trim()).length > 1 ? index + 1 : ""}
              </MDTypography>
            ))}
          </Box>
        ) : <MDTypography variant="body2">Không</MDTypography>}
      </DialogContent>
    </Dialog>
  </Box>;
}

ExerciseTable.propTypes = {
  loading: PropTypes.bool,
  exercises: PropTypes.array.isRequired,
  pagination: PropTypes.shape({ page: PropTypes.number, total: PropTypes.number, totalPages: PropTypes.number }),
  onPageChange: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
};
export default ExerciseTable;

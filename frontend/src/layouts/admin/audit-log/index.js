import React, { useState, useEffect } from "react";
import {
  Box,
  Grid,
  Card,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  TextField,
  MenuItem,
  Pagination,
  Chip,
  Typography,
  CircularProgress,
  Alert,
  Tooltip,
  Button,
  IconButton,
  InputAdornment,
} from "@mui/material";
import FilterAltOffIcon from "@mui/icons-material/FilterAltOff";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import DashboardLayout from "examples/LayoutContainers/DashboardLayout";
import DashboardNavbar from "examples/Navbars/DashboardNavbar";
import MDBox from "components/MDBox";
import MDTypography from "components/MDTypography";
import { getAuditLogs } from "services/auditLogApi";
import { useToast } from "context/ToastContext";

const ACTION_COLORS = {
  CREATE: "success",
  UPDATE: "info",
  DELETE: "error",
  LOGIN: "primary",
  PASSWORD_RESET_REQUEST: "warning",
  PASSWORD_RESET: "info",
  LOGOUT: "secondary",
  VERIFY: "success",
  UNVERIFY: "warning",
};

const RESOURCE_TYPE_COLORS = {
  User: "primary",
  Recipe: "success",
  Ingredient: "info",
  Auth: "default",
  DailyMenu: "warning",
  MealPlan: "secondary",
  MealLog: "warning",
  Favorite: "error",
  WorkoutSession: "primary",
  WorkoutPlan: "info",
};

const ACTION_LABELS = {
  CREATE: "Tạo mới",
  UPDATE: "Cập nhật",
  DELETE: "Xóa",
  LOGIN: "Đăng nhập",
  LOGOUT: "Đăng xuất",
  VERIFY: "Xác thực",
  UNVERIFY: "Hủy xác thực",
  PASSWORD_RESET_REQUEST: "Yêu cầu đặt lại mật khẩu",
  PASSWORD_RESET: "Đặt lại mật khẩu",
};

const RESOURCE_TYPE_LABELS = {
  User: "Người dùng",
  Recipe: "Công thức",
  Ingredient: "Nguyên liệu",
  Auth: "Xác thực",
  DailyMenu: "Thực đơn hằng ngày",
  MealPlan: "Kế hoạch ăn uống",
  MealLog: "Nhật ký bữa ăn",
  Favorite: "Món yêu thích",
  WorkoutSession: "Buổi tập",
  WorkoutPlan: "Kế hoạch tập luyện",
};

const TABLE_CELL_STYLE = {
  display: "table-cell",
  boxSizing: "border-box",
  padding: "10px 8px",
  borderRight: "1px solid #eee",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  verticalAlign: "middle",
};

function AuditLogManagement() {
  const { showError } = useToast();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 50,
    total: 0,
    totalPages: 1,
  });

  // Filters
  const [filters, setFilters] = useState({
    action: "",
    resourceType: "",
    search: "",
    startDate: "",
    endDate: "",
    success: "",
  });

  const fetchLogs = async (page = 1) => {
    try {
      setLoading(true);
      const result = await getAuditLogs(filters, page, pagination.limit);
      setLogs(result.logs || []);
      setPagination({
        page: result.page || page,
        limit: result.limit || pagination.limit,
        total: result.total || 0,
        totalPages: result.totalPages || 1,
      });
    } catch (err) {
      console.error("Fetch audit logs error:", err);
      showError(err.message || "Không thể tải lịch sử hoạt động");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs(1);
  }, [filters]);

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handlePageChange = (event, newPage) => {
    fetchLogs(newPage);
  };

  const clearFilters = () => {
    setFilters({ action: "", resourceType: "", search: "", startDate: "", endDate: "", success: "" });
  };

  const formatDateParts = (dateString) => {
    if (!dateString) return { date: "-", time: "" };
    const date = new Date(dateString);
    return {
      date: date.toLocaleDateString("vi-VN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }),
      time: date.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
  };

  return (
    <DashboardLayout>
      <DashboardNavbar />
      <MDBox py={3} px={2}>
        <MDBox mb={3}>
          <MDTypography variant="h4" fontWeight="bold" mb={1}>
            Lịch sử hoạt động
          </MDTypography>
          <MDTypography variant="body2" color="text">
            Theo dõi tất cả các hoạt động trong hệ thống
          </MDTypography>
        </MDBox>

        {/* Filters */}
        <Card sx={{ mb: 3, p: 2 }}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6} md={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="Hành động"
                value={filters.action}
                onChange={(e) => handleFilterChange("action", e.target.value)}
                sx={{
                  label: {
                    pb: 1,
                  },
                  ".css-12n1zae-MuiInputBase-root-MuiOutlinedInput-root": {
                    lineHeight: "3.12",
                  },
                }}
              >
                <MenuItem value="">Tất cả</MenuItem>
                {Object.entries(ACTION_LABELS).map(([value, label]) => (
                  <MenuItem key={value} value={value}>{label}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6} md={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="Loại tài nguyên"
                value={filters.resourceType}
                onChange={(e) => handleFilterChange("resourceType", e.target.value)}
                sx={{
                  label: {
                    pb: 1,
                  },
                  ".css-12n1zae-MuiInputBase-root-MuiOutlinedInput-root": {
                    lineHeight: "3.12",
                  },
                }}
              >
                <MenuItem value="">Tất cả</MenuItem>
                {Object.entries(RESOURCE_TYPE_LABELS).map(([value, label]) => (
                  <MenuItem key={value} value={value}>{label}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6} md={2}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Từ ngày"
                value={filters.startDate}
                onChange={(e) => handleFilterChange("startDate", e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={2}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Đến ngày"
                value={filters.endDate}
                onChange={(e) => handleFilterChange("endDate", e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="Kết quả"
                value={filters.success}
                onChange={(e) => handleFilterChange("success", e.target.value)}
                sx={{
                  label: { pb: 1 },
                  ".css-12n1zae-MuiInputBase-root-MuiOutlinedInput-root": {
                    lineHeight: "3.12",
                  },
                }}
              >
                <MenuItem value="">Tất cả</MenuItem>
                <MenuItem value="true">Thành công</MenuItem>
                <MenuItem value="false">Thất bại</MenuItem>
              </TextField>
            </Grid>
          </Grid>
          <Box
            display="flex"
            alignItems="center"
            justifyContent="space-between"
            gap={2}
            flexWrap="wrap"
            mt={2}
          >
            <TextField
              size="small"
              placeholder="Tìm kiếm theo mã tài nguyên hoặc lý do…"
              value={filters.search}
              onChange={(e) => handleFilterChange("search", e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: filters.search ? (
                  <InputAdornment position="end">
                    <Tooltip title="Xóa">
                      <IconButton
                        size="small"
                        onClick={() => handleFilterChange("search", "")}
                      >
                        <ClearIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </InputAdornment>
                ) : null,
              }}
              sx={{
                flex: "1 1 460px",
                minWidth: { xs: "100%", sm: 360 },
                ".MuiOutlinedInput-root": { borderRadius: 10 },
              }}
            />
            <Button
              variant="contained"
              color="primary"
              startIcon={<FilterAltOffIcon />}
              onClick={clearFilters}
              sx={{
                minWidth: 140,
                px: 2,
                color: "#fff",
                "& .MuiButton-startIcon": { color: "#fff" },
              }}
            >
              Xóa bộ lọc
            </Button>
          </Box>
        </Card>

        {/* Table */}
        {loading ? (
          <Box display="flex" justifyContent="center" alignItems="center" minHeight={400}>
            <CircularProgress />
          </Box>
        ) : logs.length === 0 ? (
          <Alert severity="info">Không có dữ liệu</Alert>
        ) : (
          <>
            <Card>
              <Box
                sx={{
                  overflowX: "auto",
                  "& .audit-log-table td": {
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    verticalAlign: "middle",
                  },
                  "& .audit-log-table .MuiChip-root": { maxWidth: "100%" },
                  "& .audit-log-table .MuiChip-label": {
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  },
                }}
              >
                <table
                  className="audit-log-table"
                  style={{
                    width: "100%",
                    minWidth: 1180,
                    borderCollapse: "collapse",
                    tableLayout: "fixed",
                  }}
                >
                  <colgroup>
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "17%" }} />
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "11%" }} />
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "11%" }} />
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "5%" }} />
                    <col style={{ width: "20%" }} />
                  </colgroup>

                  <thead style={{ display: "table-header-group" }}>
                    <tr style={{ background: "#f5f5f5" }}>
                      {[
                        "Thời gian",
                        "Người thực hiện",
                        "Hành động",
                        "Loại tài nguyên",
                        "Mã tài nguyên",
                        "Tên tài nguyên",
                        "Địa chỉ IP",
                        "Kết quả",
                        "Lý do",
                      ].map((h, i) => (
                        <th
                          key={h}
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            textAlign: h === "Kết quả" ? "center" : "left",
                            padding: "12px 8px",
                            borderBottom: "2px solid #d9d9d9",
                            borderRight: i === 8 ? "none" : "1px solid #e6e6e6",
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            fontSize: "0.8rem",
                          }}
                        >
                          <MDTypography variant="button" fontWeight="medium" fontSize="0.8rem">
                            {h}
                          </MDTypography>
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {logs.map((log, idx) => (
                      <tr
                        key={log._id}
                        style={{
                          background: idx % 2 === 0 ? "#fff" : "#fafafa",
                          borderBottom: "1px solid #eee",
                        }}
                      >
                        {/* Thời gian */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                            borderRight: "1px solid #eee",
                          }}
                        >
                          {(() => {
                            const dateParts = formatDateParts(log.createdAt);
                            return (
                              <Box>
                                <MDTypography variant="caption" color="dark" fontWeight="medium" display="block" fontSize="0.7rem">
                                  {dateParts.date}
                                </MDTypography>
                                {dateParts.time && (
                                  <MDTypography variant="caption" color="dark" display="block" fontSize="0.68rem">
                                    {dateParts.time}
                                  </MDTypography>
                                )}
                              </Box>
                            );
                          })()}
                        </td>

                        {/* Người thực hiện */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                            borderRight: "1px solid #eee",
                          }}
                        >
                          <Box>
                            <Tooltip title={log.userId?.name || log.userEmail || "Hệ thống"} arrow>
                              <MDTypography variant="caption" fontWeight="medium" display="block" fontSize="0.75rem">
                                {log.userId?.name || log.userEmail || "Hệ thống"}
                              </MDTypography>
                            </Tooltip>
                            <Tooltip title={log.userId?.email || log.userEmail || "-"} arrow>
                              <MDTypography variant="caption" color="dark" display="block" fontSize="0.7rem">
                                {log.userId?.email || log.userEmail || "-"}
                              </MDTypography>
                            </Tooltip>
                            {log.userId?.role && (
                              <Chip
                                label={log.userId.role === "ADMIN" ? "Quản trị viên" : "Người dùng"}
                                size="small"
                                color={log.userId.role === "ADMIN" ? "error" : "default"}
                                sx={{ mt: 0.5, height: 18, fontSize: "0.6rem" }}
                              />
                            )}
                          </Box>
                        </td>

                        {/* Hành động */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                            borderRight: "1px solid #eee",
                          }}
                        >
                          <Tooltip title={ACTION_LABELS[log.action] || log.action || "Không xác định"} arrow>
                            <MDTypography
                              variant="caption"
                              color="dark"
                              fontSize="0.7rem"
                            >
                              {ACTION_LABELS[log.action] || log.action || "Không xác định"}
                            </MDTypography>
                          </Tooltip>
                        </td>

                        {/* Loại tài nguyên */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                            borderRight: "1px solid #eee",
                          }}
                        >
                          <Tooltip title={RESOURCE_TYPE_LABELS[log.resourceType] || log.resourceType || "Không xác định"} arrow>
                            <MDTypography
                              variant="caption"
                              color="dark"
                              fontSize="0.7rem"
                            >
                              {RESOURCE_TYPE_LABELS[log.resourceType] || log.resourceType || "Không xác định"}
                            </MDTypography>
                          </Tooltip>
                        </td>

                        {/* Mã tài nguyên */}
                        <td style={TABLE_CELL_STYLE}>
                          <Tooltip title={log.resourceId || "-"} arrow>
                            <MDTypography variant="caption" color="dark" fontSize="0.7rem">
                              {log.resourceId || "-"}
                            </MDTypography>
                          </Tooltip>
                        </td>

                        {/* Tên tài nguyên */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                            borderRight: "1px solid #eee",
                          }}
                        >
                          <Tooltip title={log.resourceName || "-"} arrow>
                            <MDTypography
                              variant="caption"
                              color="dark"
                              fontSize="0.7rem"
                              sx={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                            >
                              {log.resourceName || "-"}
                            </MDTypography>
                          </Tooltip>
                        </td>

                        {/* IP Address */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                            borderRight: "1px solid #eee",
                          }}
                        >
                          <Tooltip title={log.ipAddress || "-"} arrow>
                            <MDTypography variant="caption" color="dark" fontSize="0.7rem">
                              {log.ipAddress || "-"}
                            </MDTypography>
                          </Tooltip>
                        </td>

                        {/* Kết quả */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                            borderRight: "1px solid #eee",
                            textAlign: "center",
                          }}
                        >
                          <Tooltip title={log.success ? "Thành công" : "Thất bại"} arrow>
                            {log.success ? (
                              <CheckCircleIcon color="success" fontSize="small" />
                            ) : (
                              <CancelIcon color="error" fontSize="small" />
                            )}
                          </Tooltip>
                        </td>

                        {/* Lý do */}
                        <td
                          style={{
                            display: "table-cell",
                            boxSizing: "border-box",
                            padding: "12px 8px",
                          }}
                        >
                          <Tooltip title={log.errorMessage || log.reason || "-"} arrow>
                            <MDTypography
                              variant="caption"
                              color="dark"
                              sx={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "0.7rem" }}
                            >
                              {log.errorMessage || log.reason || "-"}
                            </MDTypography>
                          </Tooltip>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Box>
            </Card>

            {/* Pagination */}
            {pagination.totalPages > 1 && (
              <Box display="flex" justifyContent="center" mt={3}>
                <Pagination
                  count={pagination.totalPages}
                  page={pagination.page}
                  onChange={handlePageChange}
                  color="primary"
                  size="large"
                />
              </Box>
            )}

            <Box mt={2} textAlign="center">
              <Typography variant="caption" color="text.secondary">
                Hiển thị {logs.length} / {pagination.total} bản ghi
              </Typography>
            </Box>
          </>
        )}
      </MDBox>
    </DashboardLayout>
  );
}

export default AuditLogManagement;

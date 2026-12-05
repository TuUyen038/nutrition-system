// src/layouts/admin/ingredients/components/IngredientFilters.jsx
import Grid from "@mui/material/Grid";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";

import MDBox from "components/MDBox";
import PropTypes from "prop-types";
import { IconButton, InputAdornment, Tooltip } from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";

const SOURCE_OPTIONS = [
  { value: "VTN_FCT_2007", label: "VTN_FCT_2007" },
  { value: "usda_fdc", label: "USDA FDC" },
  { value: "edamam", label: "Edamam" },
  { value: "openfoodfacts", label: "Open Food Facts" },
  { value: "fatsecret", label: "FatSecret" },
  { value: "other", label: "Khác" },
];

function IngredientFilters({ search, onSearchChange, source, onSourceChange }) {
  return (
    <MDBox mb={3}>
      <Grid container spacing={3} alignItems="center">
        <Grid item xs={12} md={6}>
          <TextField
            fullWidth
            size="small"
            placeholder="Tìm kiếm theo tên (VI/EN)…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: search ? (
                <InputAdornment position="end">
                  <Tooltip title="Xóa">
                    <IconButton size="small" onClick={() => onSearchChange("")}>
                      <ClearIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </InputAdornment>
              ) : null,
            }}
            sx={{
              ".MuiOutlinedInput-root": {
                borderRadius: 10,
              },
            }}
          />
        </Grid>
        <Grid item xs={12} md={3}>
          <TextField
            select
            fullWidth
            size="small"
            label="Nguồn"
            value={source}
            onChange={(e) => onSourceChange(e.target.value)}
            sx={{
              label: { pb: 1 },
              ".css-12n1zae-MuiInputBase-root-MuiOutlinedInput-root": {
                lineHeight: "3.12",
              },
            }}
          >
            <MenuItem value="all">Tất cả</MenuItem>
            {SOURCE_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
      </Grid>
    </MDBox>
  );
}

IngredientFilters.propTypes = {
  search: PropTypes.string.isRequired,
  onSearchChange: PropTypes.func.isRequired,
  source: PropTypes.string.isRequired,
  onSourceChange: PropTypes.func.isRequired,
};

export default IngredientFilters;

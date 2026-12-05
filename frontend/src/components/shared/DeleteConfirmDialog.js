import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  TextField,
} from "@mui/material";
import { useEffect, useState } from "react";
import MDButton from "components/MDButton";
import MDTypography from "components/MDTypography";
import PropTypes from "prop-types";

function DeleteConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = "Xác nhận xóa",
  message,
  itemName,
  loading = false,
  requireReason = false,
}) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (open) setReason("");
  }, [open]);
  const handleConfirm = () => {
    const normalizedReason = reason.trim();
    if (requireReason && normalizedReason.length < 5) return;
    onConfirm(normalizedReason);
  };

  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      maxWidth="sm"
      fullWidth
    >
      <DialogTitle>
        <MDTypography variant="h6" fontWeight="medium">
          {title}
        </MDTypography>
      </DialogTitle>
      <DialogContent>
        <DialogContentText>
          {message || (
            <>
              Bạn có chắc chắn muốn xóa{" "}
              {itemName && <strong>&quot;{itemName}&quot;</strong>}?
              <br />
              <br />
              Hành động này không thể hoàn tác.
            </>
          )}
        </DialogContentText>
        {requireReason && (
          <TextField
            fullWidth
            required
            multiline
            minRows={2}
            margin="normal"
            label="Lý do xóa"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            error={reason.length > 0 && reason.trim().length < 5}
            helperText="Bắt buộc, tối thiểu 5 ký tự."
            disabled={loading}
          />
        )}
      </DialogContent>
      <DialogActions>
        <MDButton
          variant="outlined"
          color="secondary"
          onClick={onClose}
          disabled={loading || (requireReason && reason.trim().length < 5)}
        >
          Hủy
        </MDButton>
        <MDButton
          variant="contained"
          color="error"
          onClick={handleConfirm}
          disabled={loading}
        >
          {loading ? "Đang xóa..." : "Xóa"}
        </MDButton>
      </DialogActions>
    </Dialog>
  );
}

DeleteConfirmDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
  title: PropTypes.string,
  message: PropTypes.string,
  itemName: PropTypes.string,
  loading: PropTypes.bool,
  requireReason: PropTypes.bool,
};

export default DeleteConfirmDialog;


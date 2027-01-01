const AuditLog = require("../models/AuditLog");

const ACTION_BY_METHOD = {
  POST: "CREATE",
  PUT: "UPDATE",
  PATCH: "UPDATE",
  DELETE: "DELETE",
};

/**
 * Hàm để ghi audit log
 * @param {Object} req - Express request object
 * @param {String} action - Hành động (CREATE, UPDATE, DELETE, LOGIN, etc.)
 * @param {String} resourceType - Loại tài nguyên (User, Recipe, etc.)
 * @param {String|ObjectId} resourceId - ID của tài nguyên (optional)
 * @param {Object} oldData - Dữ liệu cũ (optional)
 * @param {Object} newData - Dữ liệu mới (optional)
 * @param {String} reason - Lý do (optional)
 * @param {String|ObjectId} userIdOverride - User ID override (dùng khi req.user chưa có, như LOGIN)
 * @param {String} userEmailOverride - User email override (dùng khi req.user chưa có)
 */

const SENSITIVE_FIELDS = new Set([
  "password",
  "currentPassword",
  "newPassword",
  "confirmPassword",
  "token",
  "accessToken",
  "refreshToken",
  "resetPasswordToken",
  "resetPasswordOTP",
  "resetPasswordOTPExpires",
  "emailVerificationOTP",
  "emailVerificationOTPExpires",
].map((field) => field.toLowerCase()));

function sanitizeData(data) {
  if (!data) return null;

  if (Array.isArray(data)) return data.map(sanitizeData);
  if (typeof data !== "object") return data;

  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      SENSITIVE_FIELDS.has(key.toLowerCase()) ? "[REDACTED]" : sanitizeData(value),
    ]),
  );
}

async function logAction(
  req,
  action,
  resourceType,
  resourceId,
  oldData,
  newData,
  reason,
  userIdOverride = null,
  userEmailOverride = null,
  success = true,
  errorMessage = null,
) {
  try {
    // Lấy thông tin user từ request hoặc override
    let userId = userIdOverride || req.user?.id || req.user?._id || null;
    let userEmail = userEmailOverride || req.user?.email || "anonymous";
    
    // Nếu vẫn không có userId và action là LOGIN, dùng resourceId làm userId
    if (!userId && action === "LOGIN" && resourceId) {
      userId = resourceId;
    }
    
    // Lấy thông tin request
    const forwardedFor = req.headers["x-forwarded-for"];
    const ipAddress = req.ip || req.connection?.remoteAddress || (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor?.split(",")[0]?.trim()) || "unknown";
    const userAgent = req?.get?.("user-agent") || "unknown";
    
    // Lấy resource name nếu có
    let resourceName = null;
    if (newData?.name) resourceName = newData.name;
    else if (oldData?.name) resourceName = oldData.name;
    else if (newData?.email) resourceName = newData.email;
    else if (oldData?.email) resourceName = oldData.email;

    await AuditLog.create({
      userId,
      userEmail,
      action,
      resourceType,
      resourceId: resourceId || null,
      resourceName,
      oldData: oldData ? sanitizeData(oldData) : null,
      newData: newData ? sanitizeData(newData) : null,
      ipAddress,
      userAgent,
      reason,
      success,
      errorMessage: errorMessage ? String(errorMessage).slice(0, 1000) : undefined,
      requestId: req.headers["x-request-id"] || undefined,
    });
  } catch (error) {
    console.error("Failed to log audit:", error);
    // Không throw error để không làm gián đoạn request
  }
}

/**
 * Route-level audit coverage for authenticated CRUD endpoints.
 * It records the request only after the response finishes, so audit failures
 * can never change the API response. Controllers with richer before/after
 * snapshots can continue to call logAction directly.
 */
function auditRequest(action, resourceType) {
  return (req, res, next) => {
    res.once("finish", () => {
      const statusCode = res.statusCode;
      const success = statusCode >= 200 && statusCode < 400;
      // Controllers may fill res.locals.audit with the real ObjectId and a
      // before/after snapshot (e.g. resources addressed by a numeric id).
      const audit = res.locals?.audit || {};
      const candidateId = audit.resourceId || req.params?.id || req.params?.planId || req.params?.recipeId;
      const resourceId = /^[a-f\d]{24}$/i.test(String(candidateId || "")) ? String(candidateId) : null;
      const requestData = req.body && Object.keys(req.body).length ? req.body : null;

      void logAction(
        req,
        action || ACTION_BY_METHOD[req.method] || "UPDATE",
        resourceType,
        resourceId,
        audit.oldData || null,
        audit.newData || requestData,
        success ? req.body?.reason : `HTTP ${statusCode}`,
        null,
        null,
        success,
        success ? null : `Request returned HTTP ${statusCode}`,
      );
    });
    next();
  };
}

function requireAuditReason({ when = () => true, minLength = 5, maxLength = 500 } = {}) {
  return (req, res, next) => {
    if (!when(req)) return next();

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (reason.length < minLength || reason.length > maxLength) {
      return res.status(400).json({
        message: `Vui lòng nhập lý do từ ${minLength} đến ${maxLength} ký tự để lưu audit log.`,
        field: "reason",
      });
    }

    req.body.reason = reason;
    next();
  };
}

module.exports = { logAction, auditRequest, requireAuditReason };


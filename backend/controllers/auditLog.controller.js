const AuditLog = require("../models/AuditLog");
const mongoose = require("mongoose");

/**
 * Lấy danh sách audit logs (CHỈ ADMIN)
 */
exports.getAuditLogs = async (req, res) => {
  try {
    const { 
      userId, 
      resourceType, 
      resourceId, 
      action,
      search,
      userEmail,
      startDate,
      endDate,
      success,
      page = 1,
      limit = 50 
    } = req.query;

    const query = {};
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
    
    if (userId) {
      if (!mongoose.isValidObjectId(userId)) return res.status(400).json({ message: "userId không hợp lệ" });
      query.userId = userId;
    }
    if (resourceType) query.resourceType = resourceType;
    if (resourceId) {
      if (!mongoose.isValidObjectId(resourceId)) return res.status(400).json({ message: "resourceId không hợp lệ" });
      query.resourceId = resourceId;
    }
    if (action) query.action = action;
    if (search) {
      const escapedSearch = String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [
        { reason: { $regex: escapedSearch, $options: "i" } },
        {
          $expr: {
            $regexMatch: {
              input: { $ifNull: [{ $toString: "$resourceId" }, ""] },
              regex: escapedSearch,
              options: "i",
            },
          },
        },
      ];
    }
    if (userEmail) {
      const escapedEmail = String(userEmail).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.userEmail = { $regex: escapedEmail, $options: "i" };
    }
    if (success === "true" || success === "false") query.success = success === "true";
    
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        const from = new Date(`${startDate}T00:00:00.000Z`);
        if (Number.isNaN(from.getTime())) return res.status(400).json({ message: "startDate không hợp lệ" });
        query.createdAt.$gte = from;
      }
      if (endDate) {
        // Exclusive next-day bound includes the whole selected end date.
        const to = new Date(`${endDate}T00:00:00.000Z`);
        if (Number.isNaN(to.getTime())) return res.status(400).json({ message: "endDate không hợp lệ" });
        to.setUTCDate(to.getUTCDate() + 1);
        query.createdAt.$lt = to;
      }
      if (query.createdAt.$gte && query.createdAt.$lt && query.createdAt.$gte >= query.createdAt.$lt) {
        return res.status(400).json({ message: "Khoảng ngày không hợp lệ" });
      }
    }

    const skip = (parsedPage - 1) * parsedLimit;

    const [logs, total] = await Promise.all([
      AuditLog.find(query)
        .populate("userId", "name email role")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsedLimit),
      AuditLog.countDocuments(query)
    ]);

    res.json({
      logs,
      total,
      page: parsedPage,
      limit: parsedLimit,
      totalPages: Math.max(Math.ceil(total / parsedLimit), 1)
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * Lấy chi tiết 1 audit log (CHỈ ADMIN)
 */
exports.getAuditLogById = async (req, res) => {
  try {
    const log = await AuditLog.findById(req.params.id)
      .populate("userId", "name email role");
    
    if (!log) {
      return res.status(404).json({ message: "Audit log not found" });
    }
    
    res.json(log);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};


const json = (schema) => ({ "application/json": { schema } });
const errorBody = (message) =>
  json({
    type: "object",
    properties: {
      success: { type: "boolean", example: false },
      message: { type: "string", example: message },
    },
  });

// Shared responses of the ADMIN-only routes.
const adminResponses = {
  401: { description: "Thiếu hoặc sai token", content: errorBody("Không có token xác thực. Vui lòng đăng nhập.") },
  403: { description: "Không phải ADMIN", content: errorBody("Bạn không có quyền thực hiện hành động này.") },
};

const idParam = {
  in: "path",
  name: "id",
  required: true,
  schema: { type: "integer", minimum: 1 },
  example: 101,
  description: "exerciseId (số nguyên dương)",
};

module.exports = {
  "/exercises/import": {
    post: {
      tags: ["Exercise"],
      summary: "Import và enrich exercises từ Wger API (ADMIN)",
      description:
        "Lấy dữ liệu bài tập từ Wger và lưu vào hệ thống. Chỉ ADMIN, có ghi audit log. " +
        "Bài tập đã xóa mềm vẫn giữ isActive = false sau khi import lại.",
      security: [{ bearerAuth: [] }],
      responses: {
        ...adminResponses,
        201: {
          description: "Import và enrich thành công",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  message: { type: "string", example: "Exercises imported and metadata enriched successfully" },
                  data: {
                    type: "object",
                    description: "Kết quả import (số lượng, danh sách...)",
                    properties: {
                      count: { type: "number", example: 50 },
                      imported: { type: "array", items: { type: "object" } },
                    },
                  },
                },
              },
            },
          },
        },
        400: {
          description: "Yêu cầu không hợp lệ",
        },
        500: {
          description: "Lỗi server",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: false },
                  message: { type: "string", example: "Failed to import exercises" },
                  error: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  },

  "/exercises": {
    post: {
      tags: ["Exercise"],
      summary: "Tạo bài tập (ADMIN)",
      description:
        "Tạo bài tập mới, exerciseId do server cấp (lớn nhất + 1). Dữ liệu được kiểm tra bằng Joi " +
        "(validators/exercise.validator.js) và ghi audit log CREATE kèm bản ghi mới.",
      security: [{ bearerAuth: [] }],
      requestBody: {
        required: true,
        content: json({ $ref: "#/components/schemas/ExerciseInput" }),
      },
      responses: {
        201: { description: "Đã tạo", content: json({ $ref: "#/components/schemas/Exercise" }) },
        400: { description: "Dữ liệu không hợp lệ", content: json({ $ref: "#/components/schemas/ExerciseValidationError" }) },
        ...adminResponses,
        409: { description: "Trùng exerciseId", content: errorBody("Exercise ID đã tồn tại.") },
        500: { description: "Lỗi server", content: errorBody("Không thể tạo bài tập.") },
      },
    },
    get: {
      tags: ["Exercise"],
      summary: "Lấy danh sách exercise (có filter)",
      description: "Lấy danh sách bài tập theo category, muscle, equipment. Bài tập đã xóa mềm (isActive = false) không được trả về.",
      parameters: [
        {
          in: "query",
          name: "categoryId",
          schema: { type: "string" },
          example: "10",
          description: "ID của category (vd: 10 = Cardio)",
        },
        {
          in: "query",
          name: "muscleIds",
          schema: { type: "string" },
          example: "1,2,3",
          description: "Danh sách muscleId (comma-separated)",
        },
        {
          in: "query",
          name: "equipmentIds",
          schema: { type: "string" },
          example: "4,5",
          description: "Danh sách equipmentId (comma-separated)",
        },
      ],
      responses: {
        200: {
          description: "Danh sách exercise",
          content: {
            "application/json": {
              schema: {
                type: "array",
                items: {
                  $ref: "#/components/schemas/Exercise",
                },
              },
              example: [
                {
                  exerciseId: 101,
                  name: "Push-up",
                  description: "Basic push-up exercise",
                  categoryId: 8,
                  category: "Strength",
                  muscles: [
                    { id: 1, name: "Chest", name_en: "Chest" }
                  ],
                  muscles_secondary: [
                    { id: 2, name: "Triceps", name_en: "Triceps" }
                  ],
                  equipment: [
                    { id: 1, name: "Bodyweight" }
                  ],
                  images: [],
                  videos: [],
                  activityType: "strength_training",
                },
              ],
            },
          },
        },
        500: {
          description: "Lỗi server",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: false },
                  message: { type: "string", example: "Failed to fetch exercises" },
                  error: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  },

  "/exercises/{id}": {
    put: {
      tags: ["Exercise"],
      summary: "Cập nhật bài tập (ADMIN)",
      description:
        "Cập nhật một phần: chỉ các trường được gửi mới thay đổi. Gửi isActive: true để khôi phục " +
        "bài tập đã xóa mềm. Ghi audit log UPDATE kèm dữ liệu trước và sau.",
      security: [{ bearerAuth: [] }],
      parameters: [idParam],
      requestBody: {
        required: true,
        content: json({ $ref: "#/components/schemas/ExerciseUpdateInput" }),
      },
      responses: {
        200: { description: "Đã cập nhật", content: json({ $ref: "#/components/schemas/Exercise" }) },
        400: { description: "ID hoặc dữ liệu không hợp lệ", content: json({ $ref: "#/components/schemas/ExerciseValidationError" }) },
        ...adminResponses,
        404: { description: "Không tìm thấy bài tập", content: errorBody("Không tìm thấy bài tập.") },
        500: { description: "Lỗi server", content: errorBody("Không thể cập nhật bài tập.") },
      },
    },
    delete: {
      tags: ["Exercise"],
      summary: "Xóa mềm bài tập (ADMIN)",
      description:
        "Đặt isActive = false (và deletedAt). Bài tập biến mất khỏi danh sách, tìm kiếm, gợi ý và đổi bài, " +
        "nhưng kế hoạch, buổi tập và thống kê cũ vẫn tra được. Bắt buộc gửi lý do; ghi audit log DELETE. " +
        "Khôi phục bằng PUT /exercises/{id} với isActive: true.",
      security: [{ bearerAuth: [] }],
      parameters: [idParam],
      requestBody: {
        required: true,
        content: json({
          type: "object",
          required: ["reason"],
          properties: {
            reason: { type: "string", minLength: 5, maxLength: 500, example: "Trùng với bài tập #102" },
          },
        }),
      },
      responses: {
        200: {
          description: "Đã xóa mềm",
          content: json({
            type: "object",
            properties: {
              success: { type: "boolean", example: true },
              message: { type: "string", example: "Đã xóa bài tập." },
              data: {
                type: "object",
                properties: {
                  exerciseId: { type: "integer", example: 101 },
                  isActive: { type: "boolean", example: false },
                },
              },
            },
          }),
        },
        400: { description: "ID không hợp lệ hoặc thiếu lý do", content: json({ $ref: "#/components/schemas/ExerciseValidationError" }) },
        ...adminResponses,
        404: { description: "Không tìm thấy hoặc đã bị xóa", content: errorBody("Không tìm thấy bài tập.") },
        500: { description: "Lỗi server", content: errorBody("Không thể xóa bài tập.") },
      },
    },
    get: {
      tags: ["Exercise"],
      summary: "Lấy chi tiết exercise theo ID",
      description: "Lấy thông tin chi tiết của một bài tập. Vẫn trả về bài tập đã xóa mềm (isActive = false) để kế hoạch và lịch sử cũ hiển thị được.",
      parameters: [
        {
          in: "path",
          name: "id",
          required: true,
          schema: { type: "number" },
          example: 101,
          description: "ID của exercise",
        },
      ],
      responses: {
        200: {
          description: "Thông tin exercise",
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/Exercise",
              },
              example: {
                exerciseId: 101,
                name: "Push-up",
                description: "Basic push-up exercise",
                categoryId: 8,
                category: "Strength",
                muscles: [
                  { id: 1, name: "Chest", name_en: "Chest" }
                ],
                muscles_secondary: [
                  { id: 2, name: "Triceps", name_en: "Triceps" }
                ],
                equipment: [
                  { id: 1, name: "Bodyweight" }
                ],
                images: ["https://wger.de/media/exercise/101/medium.jpg"],
                videos: [],
                activityType: "strength_training",
              },
            },
          },
        },
        400: {
          description: "ID không hợp lệ",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: false },
                  message: { type: "string", example: "Invalid exercise ID" },
                },
              },
            },
          },
        },
        404: {
          description: "Không tìm thấy exercise",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: false },
                  message: { type: "string", example: "Exercise not found" },
                },
              },
            },
          },
        },
        500: {
          description: "Lỗi server",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: false },
                  message: { type: "string", example: "Failed to fetch exercise" },
                  error: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  },

  "/exercises/batch": {
    post: {
      tags: ["Exercise"],
      summary: "Lấy danh sách bài tập theo IDs",
      description: "Batch fetch exercises bằng danh sách IDs (tối đa 100 IDs, tự động deduplicate)",
      security: [{ bearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["ids"],
              properties: {
                ids: {
                  type: "array",
                  items: { type: "number" },
                  example: [1, 2, 3, 4, 5],
                  description: "Danh sách exercise IDs",
                },
              },
            },
          },
        },
      },
      responses: {
        200: {
          description: "Lấy danh sách bài tập thành công",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "array",
                    items: { $ref: "#/components/schemas/Exercise" },
                  },
                },
              },
            },
          },
        },
        400: {
          description: "Dữ liệu không hợp lệ",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: false },
                  message: { type: "string", example: "Invalid request data" },
                },
              },
            },
          },
        },
        401: {
          description: "Unauthorized - Token không hợp lệ",
        },
        500: {
          description: "Lỗi server",
        },
      },
    },
  },
};
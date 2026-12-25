module.exports = {
  Exercise: {
    type: "object",
    properties: {
      exerciseId: {
        type: "number",
        example: 123,
        description: "ID bài tập",
      },
      name: {
        type: "string",
        example: "Chạy bộ",
        description: "Tên bài tập",
      },
      description: {
        type: "string",
        example: "Chạy 5km",
      },
      categoryId: {
        type: "number",
        nullable: true,
        example: 10,
        description: "ID category từ nguồn",
      },
      category: {
        type: "string",
        example: "Cardio",
      },
      muscles: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "number" },
            name: { type: "string" },
            name_en: { type: "string" },
          },
        },
      },
      muscles_secondary: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "number" },
            name: { type: "string" },
            name_en: { type: "string" },
          },
        },
      },
      equipment: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "number" },
            name: { type: "string" },
          },
        },
      },
      images: {
        type: "array",
        items: { type: "string", format: "uri" },
      },
      videos: {
        type: "array",
        items: { type: "string", format: "uri" },
      },
      activityType: {
        type: "string",
        enum: [
          "strength_training",
          "calisthenics",
          "cardio_machine",
          "hiit",
          "aerobic_dance",
          "yoga_stretching",
          "functional_training",
        ],
        example: "strength_training",
        description: "Loại hoạt động",
      },
      difficulty: {
        type: "string",
        enum: ["beginner", "intermediate", "advanced"],
        example: "beginner",
        description: "Độ khó bài tập",
      },
      exerciseType: {
        type: "string",
        enum: [
          "compound",
          "isolation",
          "cardio",
          "mobility",
          "stretching",
        ],
        example: "compound",
        description: "Loại bài tập",
      },
      impactLevel: {
        type: "string",
        enum: ["low", "medium", "high"],
        example: "medium",
        description: "Mức độ tác động lên khớp/cơ thể",
      },
      fatigueScore: {
        type: "number",
        example: 7,
        description: "Mức độ gây mệt mỏi (1-10)",
      },
      suitableGoals: {
        type: "array",
        items: {
          type: "string",
          enum: [
            "lose_weight",
            "maintain_weight",
            "gain_weight",
            "endurance",
            "strength",
            "mobility",
          ],
        },
        example: ["lose_weight", "strength"],
        description: "Mục tiêu phù hợp với bài tập",
      },
      avoidFor: {
        type: "array",
        items: {
          type: "string",
          enum: [
            "knee_pain",
            "lower_back_pain",
            "shoulder_pain",
            "obesity",
          ],
        },
        example: ["lower_back_pain"],
        description: "Các trường hợp nên tránh bài tập này",
      },
      isActive: {
        type: "boolean",
        example: true,
        description: "false khi bài tập đã bị xóa mềm (ẩn khỏi danh sách, tìm kiếm và gợi ý)",
      },
      deletedAt: {
        type: "string",
        format: "date-time",
        nullable: true,
        description: "Thời điểm xóa mềm",
      },
    },
  },

  ExerciseInput: {
    type: "object",
    description:
      "Dữ liệu tạo bài tập (ADMIN). exerciseId do server cấp, không gửi lên. " +
      "Các trường enum và fatigueScore nhận \"\" hoặc null để xóa giá trị. Trường lạ bị từ chối.",
    required: ["name_vi"],
    additionalProperties: false,
    properties: {
      name_vi: { type: "string", minLength: 1, maxLength: 200, example: "Hít đất" },
      name: { type: "string", maxLength: 200, example: "Push-up", description: "Tên tiếng Anh (dùng để phân loại metadata)" },
      description: { type: "string", maxLength: 10000 },
      description_vi: { type: "string", maxLength: 10000 },
      category: { type: "string", maxLength: 100, example: "Chest" },
      categoryId: { type: "integer", nullable: true },
      muscles: { type: "array", maxItems: 30, items: { $ref: "#/components/schemas/ExerciseNamedItem" } },
      muscles_secondary: { type: "array", maxItems: 30, items: { $ref: "#/components/schemas/ExerciseNamedItem" } },
      equipment: { type: "array", maxItems: 30, items: { $ref: "#/components/schemas/ExerciseNamedItem" } },
      images: { type: "array", maxItems: 30, items: { type: "string", format: "uri-reference" } },
      videos: { type: "array", maxItems: 30, items: { type: "string", format: "uri-reference" } },
      suitableGoals: { type: "array", items: { type: "string" } },
      avoidFor: { type: "array", items: { type: "string" } },
      activityType: {
        type: "string",
        nullable: true,
        enum: ["strength_training", "calisthenics", "cardio_machine", "hiit", "aerobic_dance", "yoga_stretching", "functional_training", ""],
        default: "strength_training",
      },
      difficulty: { type: "string", nullable: true, enum: ["beginner", "intermediate", "advanced", ""] },
      exerciseType: { type: "string", nullable: true, enum: ["compound", "isolation", "cardio", "mobility", "stretching", ""] },
      impactLevel: { type: "string", nullable: true, enum: ["low", "medium", "high", ""] },
      fatigueScore: { type: "number", nullable: true, minimum: 1, maximum: 10, example: 5 },
      reason: { type: "string", maxLength: 500, description: "Ghi chú cho audit log (không lưu vào bài tập)" },
    },
  },

  ExerciseUpdateInput: {
    type: "object",
    description:
      "Giống ExerciseInput nhưng mọi trường đều tùy chọn (cần ít nhất một trường ngoài reason). " +
      "Gửi isActive: true để khôi phục bài tập đã xóa mềm.",
    additionalProperties: false,
    properties: {
      name_vi: { type: "string", minLength: 1, maxLength: 200 },
      name: { type: "string", maxLength: 200 },
      description: { type: "string" },
      description_vi: { type: "string" },
      category: { type: "string" },
      categoryId: { type: "integer", nullable: true },
      muscles: { type: "array", items: { $ref: "#/components/schemas/ExerciseNamedItem" } },
      muscles_secondary: { type: "array", items: { $ref: "#/components/schemas/ExerciseNamedItem" } },
      equipment: { type: "array", items: { $ref: "#/components/schemas/ExerciseNamedItem" } },
      images: { type: "array", items: { type: "string" } },
      videos: { type: "array", items: { type: "string" } },
      suitableGoals: { type: "array", items: { type: "string" } },
      avoidFor: { type: "array", items: { type: "string" } },
      activityType: { type: "string", nullable: true },
      difficulty: { type: "string", nullable: true, enum: ["beginner", "intermediate", "advanced", ""] },
      exerciseType: { type: "string", nullable: true, enum: ["compound", "isolation", "cardio", "mobility", "stretching", ""] },
      impactLevel: { type: "string", nullable: true, enum: ["low", "medium", "high", ""] },
      fatigueScore: { type: "number", nullable: true, minimum: 1, maximum: 10 },
      isActive: { type: "boolean", example: true },
      reason: { type: "string", maxLength: 500 },
    },
    example: { difficulty: "intermediate", fatigueScore: 6 },
  },

  ExerciseNamedItem: {
    type: "object",
    required: ["name"],
    properties: {
      id: { type: "integer", nullable: true, description: "ID từ wger (giữ nguyên khi sửa)" },
      name: { type: "string", example: "Chest" },
      name_en: { type: "string", description: "Chỉ dùng cho muscles" },
    },
  },

  ExerciseValidationError: {
    type: "object",
    properties: {
      success: { type: "boolean", example: false },
      message: { type: "string", example: "Tên bài tập là bắt buộc." },
      errors: {
        type: "array",
        items: {
          type: "object",
          properties: {
            field: { type: "string", example: "name_vi" },
            message: { type: "string", example: "Tên bài tập là bắt buộc." },
          },
        },
      },
    },
  },
};

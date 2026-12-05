module.exports = {
  AuditLog: {
    type: "object",
    properties: {
      _id: {
        type: "string",
        format: "ObjectId",
      },
      userId: {
        type: "string",
        format: "ObjectId",
        nullable: true,
      },
      userEmail: {
        type: "string",
        description: "Email snapshot; anonymous for pre-authentication events.",
      },
      action: {
        type: "string",
        enum: [
          "CREATE",
          "UPDATE",
          "DELETE",
          "LOGIN",
          "LOGOUT",
          "VERIFY",
          "UNVERIFY",
          "PASSWORD_RESET_REQUEST",
          "PASSWORD_RESET",
        ],
      },
      resourceType: {
        type: "string",
        enum: [
          "User",
          "Ingredient",
          "Recipe",
          "DailyMenu",
          "MealPlan",
          "MealLog",
          "Favorite",
          "WorkoutSession",
          "WorkoutPlan",
          "Exercise",
          "Auth",
        ],
      },
      resourceId: {
        type: "string",
        format: "ObjectId",
        nullable: true,
      },
      resourceName: {
        type: "string",
      },
      oldData: {
        type: "object",
      },
      newData: {
        type: "object",
      },
      ipAddress: {
        type: "string",
      },
      userAgent: {
        type: "string",
      },
      timestamp: {
        type: "string",
        format: "date-time",
      },
      success: {
        type: "boolean",
      },
      errorMessage: {
        type: "string",
      },
      requestId: {
        type: "string",
      },
    },
  },
};

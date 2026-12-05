/**
 * Vietnamese labels for the fixed vocabularies of the wger exercise data
 * (categories, muscles, equipment), keyed by wger id so a re-import never
 * loses them. Exercise names and descriptions are translated by
 * scripts/translate_exercises_vi.js and stored as name_vi / description_vi.
 */

const CATEGORY_VI = {
  8: "Tay",
  9: "Chân",
  10: "Bụng",
  11: "Ngực",
  12: "Lưng",
  13: "Vai",
  14: "Bắp chân",
  15: "Cardio",
};

const MUSCLE_VI = {
  1: "Cơ nhị đầu cánh tay",
  2: "Cơ delta trước (vai)",
  3: "Cơ răng trước",
  4: "Cơ ngực lớn",
  5: "Cơ tam đầu cánh tay",
  6: "Cơ thẳng bụng",
  7: "Cơ bắp chuối (bắp chân)",
  8: "Cơ mông lớn",
  9: "Cơ thang",
  10: "Cơ tứ đầu đùi",
  11: "Cơ đùi sau",
  12: "Cơ xô (lưng xô)",
  13: "Cơ cánh tay trước",
  14: "Cơ chéo bụng ngoài",
  15: "Cơ dép (bắp chân)",
};

const EQUIPMENT_VI = {
  1: "Tạ đòn",
  2: "Thanh SZ",
  3: "Tạ đơn",
  4: "Thảm tập",
  5: "Bóng tập Swiss",
  6: "Xà đơn",
  7: "Không dụng cụ (tập với trọng lượng cơ thể)",
  8: "Ghế tập",
  9: "Ghế dốc",
  10: "Tạ chuông",
  11: "Dây kháng lực",
  12: "Máy cáp",
};

// session.muscleGroups stores the English muscle name (name_en), or the Latin
// name when wger has no English one: map both to Vietnamese.
const MUSCLE_BY_NAME_VI = {
  Biceps: "Tay trước (nhị đầu)",
  Shoulders: "Vai",
  Chest: "Ngực",
  Triceps: "Tay sau (tam đầu)",
  Abs: "Bụng",
  Calves: "Bắp chân",
  Glutes: "Mông",
  Quads: "Đùi trước",
  Hamstrings: "Đùi sau",
  Lats: "Lưng xô",
  "Biceps brachii": MUSCLE_VI[1],
  "Anterior deltoid": MUSCLE_VI[2],
  "Serratus anterior": MUSCLE_VI[3],
  "Pectoralis major": MUSCLE_VI[4],
  "Triceps brachii": MUSCLE_VI[5],
  "Rectus abdominis": MUSCLE_VI[6],
  Gastrocnemius: MUSCLE_VI[7],
  "Gluteus maximus": MUSCLE_VI[8],
  Trapezius: MUSCLE_VI[9],
  "Quadriceps femoris": MUSCLE_VI[10],
  "Biceps femoris": MUSCLE_VI[11],
  "Latissimus dorsi": MUSCLE_VI[12],
  Brachialis: MUSCLE_VI[13],
  "Obliquus externus abdominis": MUSCLE_VI[14],
  Soleus: MUSCLE_VI[15],
};

const FOCUS_VI = {
  push: "Đẩy",
  pull: "Kéo",
  legs: "Chân",
  upper: "Thân trên",
  lower: "Thân dưới",
  full_body_push: "Toàn thân - Đẩy",
  full_body_pull: "Toàn thân - Kéo",
  full_body_legs: "Toàn thân - Chân",
  recovery: "Phục hồi",
};

const INTENSITY_VI = { light: "Nhẹ", moderate: "Vừa", vigorous: "Mạnh" };

// trainingState.status
const STATUS_VI = {
  ready: "sẵn sàng",
  normal: "bình thường",
  tired: "mệt",
  overreached: "quá tải",
};

const displayName = (exercise) => exercise?.name_vi || exercise?.name || "";

/**
 * Returns the exercise in Vietnamese (default) or untouched for lang "en".
 * Anything without a translation falls back to the English text.
 * The original English text stays available as name_en / description_en /
 * category_en, and muscles[].name_en is never changed (it is used as a key
 * by the recommendation code and by clients).
 */
function localizeExercise(exercise, lang = "vi") {
  if (!exercise || lang === "en") return exercise;

  return {
    ...exercise,
    name: exercise.name_vi || exercise.name,
    name_en: exercise.name,
    description: exercise.description_vi || exercise.description,
    description_en: exercise.description,
    category: CATEGORY_VI[exercise.categoryId] || exercise.category,
    category_en: exercise.category,
    muscles: (exercise.muscles || []).map((m) => ({
      ...m,
      name: MUSCLE_VI[m.id] || m.name,
      name_latin: m.name,
    })),
    muscles_secondary: (exercise.muscles_secondary || []).map((m) => ({
      ...m,
      name: MUSCLE_VI[m.id] || m.name,
      name_latin: m.name,
    })),
    equipment: (exercise.equipment || []).map((e) => ({
      ...e,
      name: EQUIPMENT_VI[e.id] || e.name,
      name_en: e.name,
    })),
  };
}

function resolveLang(query = {}) {
  return String(query.lang || "vi").toLowerCase() === "en" ? "en" : "vi";
}

module.exports = {
  CATEGORY_VI,
  MUSCLE_VI,
  EQUIPMENT_VI,
  MUSCLE_BY_NAME_VI,
  FOCUS_VI,
  INTENSITY_VI,
  STATUS_VI,
  displayName,
  localizeExercise,
  resolveLang,
};

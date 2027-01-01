/**
 * Yêu cầu thực tế của một bài tập, bổ sung cho dữ liệu wger còn thiếu.
 *
 * - Khoảng 25% bài trong DB có `equipment` rỗng dù cần máy, xà, vòng
 *   treo... (vd "Calf Press Using Leg Press Machine", "Ring Dips").
 *   Trước đây rỗng = "không cần gì" nên lọt bộ lọc dụng cụ. Giờ suy ra
 *   dụng cụ từ tên bài khi `equipment` rỗng.
 * - Bài bật nổ kiểu cử tạ (clean, snatch, jerk...) bị gắn nhãn
 *   beginner / medium nên lọt luật "không va đập cao".
 * - Một số bài đè trực tiếp lên vùng đau dù nhóm cơ chính khác
 *   (vd Good Mornings đặt thanh đòn trên vai, tải lên lưng dưới).
 */
const { safety: SAFETY } = require("../config/adaptiveWorkout.config");

const lower = (s) => String(s || "").toLowerCase().trim();

// Thứ tự quan trọng: luật đầu tiên khớp được dùng cho mỗi nhóm dụng cụ.
const EQUIPMENT_FROM_NAME = [
  { equipment: "cable machine", re: /machine|multi[- ]?press|hackenschmi|leverage|leg press|pulley|cable|pull[- ]?downs?|smith|pec deck|lat pull/i },
  { equipment: "rings/trx", re: /\brings?\b|\btrx\b|suspension/i },
  { equipment: "pull-up bar", re: /fingerboard|pull[- ]?ups?|chin[- ]?ups?|parallel bar|straight[- ]bar|rope climb|hanging|front lever|back lever|toes[- ]to[- ]bar|dead hang/i },
  { equipment: "barbell", re: /barbell|t-bar|trap bar|hip thrusts?|good mornings?|deadlifts?|hack squats?|\bbench press\b/i },
  { equipment: "dumbbell", re: /dumbbell/i },
  { equipment: "kettlebell", re: /kettlebell/i },
  { equipment: "sz-bar", re: /\b(sz|ez)[- ]?bar\b|preacher/i },
  { equipment: "bench", re: /^(?!.*\b(rings?|trx|parallel)\b).*(\bbench\b|\bdips?\b)/i },
  { equipment: "resistance band", re: /\bband(ed)?\b(?<!it band)/i },
  { equipment: "swiss ball", re: /swiss ball|ball crunch|stability ball/i },
  { equipment: "other", re: /battle ropes?|sled|foam roll|lax ball|medicine ball|ball slams?|\bbox\b/i },
];

/** Tên dụng cụ (chữ thường) bài cần. `equipment` rỗng -> suy từ tên. */
// Dụng cụ chắc chắn cần khi tên bài nhắc tới, kể cả khi dữ liệu ghi
// "none (bodyweight exercise)" (vd "Pullup on fingerboard" cần xà).
// (Không gồm "barbell" suy từ tên bài như Good Morning, Hip Thrust: hai bài này
// có biến thể tay không hợp lệ.)
const STRONG = new Set(["cable machine", "rings/trx", "pull-up bar"]);
const BODYWEIGHT = "none (bodyweight exercise)";

function fromName(name) {
  const found = [];
  for (const rule of EQUIPMENT_FROM_NAME) {
    if (rule.re.test(name) && !found.includes(rule.equipment)) found.push(rule.equipment);
  }
  return found;
}

/**
 * Tên dụng cụ (chữ thường) bài cần.
 * - `equipment` rỗng -> suy từ tên.
 * - Chỉ ghi bodyweight mà tên cần máy/xà/vòng/thanh đòn -> thêm dụng cụ đó.
 */
// Suy từ mô tả (wger): chỉ dụng cụ rõ ràng; bỏ ghế/bục vì nhà nào cũng có.
const EQUIPMENT_FROM_DESCRIPTION = [
  { equipment: "cable machine", re: /\bmachine\b|multi[- ]?press|smith|\bcable\b|pulley|lat[- ]?pull/ },
  { equipment: "rings/trx", re: /\brings?\b|\btrx\b|suspension trainer/ },
  { equipment: "pull-up bar", re: /pull[- ]?up bar|chin[- ]?up bar|hang (from|on) (a|the) bar/ },
  { equipment: "barbell", re: /\bbarbell\b/ },
  { equipment: "dumbbell", re: /\bdumbbells?\b/ },
  { equipment: "kettlebell", re: /\bkettlebells?\b/ },
  { equipment: "sz-bar", re: /\b(sz|ez)[- ]?bar\b/ },
  { equipment: "resistance band", re: /resistance band|\bband\b(?! of)/ },
  { equipment: "swiss ball", re: /swiss ball|stability ball|exercise ball/ },
];

// Câu so sánh / phủ định không có nghĩa là cần dụng cụ đó:
// "alternative to Leg Extension machine with no equipment", "same as with a free barbell".
const NEGATED = /\b(no|without|alternative to|instead of|(basically )?the same as( with)?|like (with )?(a|an|the)?|similar to|replaces?|rather than)\b[^.:;,]{0,40}/g;
// Câu tùy chọn: "To make the exercise more intense, you can add weight by letting a barbell rest..."
const OPTIONAL = /[^.]*\b(to make (the|this|it) (exercise )?(more|harder)|you can (also )?(add|use|hold)|optional(ly)?|if you (want|have|like)|for (more|extra) (resistance|difficulty))\b[^.]*\.?/g;

function stripHtml(text) {
  return String(text || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .toLowerCase();
}

function fromDescription(description) {
  const text = stripHtml(description).replace(OPTIONAL, " ").replace(NEGATED, " ");
  if (!text.trim()) return [];
  return EQUIPMENT_FROM_DESCRIPTION.filter((r) => r.re.test(text)).map((r) => r.equipment);
}

function requiredEquipment(exercise) {
  const listed = (exercise.equipment || []).map((e) => lower(e.name || e)).filter(Boolean);
  const inferred = fromName(exercise.name || "");

  if (!listed.length) {
    // Tên trước, mô tả bổ sung (vd "Push Press" không nói dụng cụ, mô tả có "dumbbells")
    for (const eq of fromDescription(exercise.description)) {
      if (!inferred.includes(eq)) inferred.push(eq);
    }
    return inferred;
  }
  if (listed.every((n) => n === BODYWEIGHT)) {
    const strong = inferred.filter((n) => STRONG.has(n));
    if (strong.length) return strong;
  }
  return listed;
}

// Cử tạ bật nổ: cần kỹ thuật, tải va đập lên khớp và lưng.
// Bài vung (kettlebell swing) cũng là bật hông nhanh, tải va đập lên lưng.
const EXPLOSIVE = /\b(power |hang |squat )?(clean|cleans|snatch|snatches|jerk|jerks)\b|\bkipping\b|\bmuscle[- ]?ups?\b|\bthrusters?\b|\b(kettlebell |dumbbell )?swings?\b/i;

function isExplosive(exercise) {
  return EXPLOSIVE.test(exercise.name || "");
}

/** Nhãn giới hạn mà tên bài bị tránh (config safety.limitations[tag].avoidNameKeywords). */
function avoidedByName(exercise, limitations = []) {
  const name = exercise.name || "";
  return limitations.map(lower).find((tag) => {
    const words = SAFETY.limitations[tag]?.avoidNameKeywords || [];
    return words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(name));
  }) || null;
}

module.exports = { requiredEquipment, isExplosive, avoidedByName, fromDescription, EQUIPMENT_FROM_NAME };

/**
 * Ràng buộc an toàn của người dùng cho hệ thống tập thích ứng, gom từ
 * tuổi (User.age) và giới hạn sức khỏe (User.limitations) theo
 * config.safety. Thuần (không truy vấn DB), dùng chung cho chấm điểm
 * bài tập, quyết định điều chỉnh và cắt buổi tập cho vừa thời gian.
 */
const { safety: CFG } = require("../config/adaptiveWorkout.config");

const INTENSITIES = ["light", "moderate", "vigorous"];

function lower(value) {
  return String(value || "").trim().toLowerCase();
}

/**
 * -> { avoidGroups[], noHighImpact, noIncrease, maxIntensity|null, labels[], maxSessionMinutes|null }
 */
function safetyProfile(user = {}) {
  const rules = [];
  const age = Number(user.age);

  if (Number.isFinite(age) && age >= CFG.olderAdultAge) rules.push(CFG.olderAdult);

  for (const tag of (user.limitations || []).map(lower)) {
    if (CFG.limitations[tag]) rules.push(CFG.limitations[tag]);
  }

  const noIncrease = rules.some((r) => r.noIncrease);
  const limit = Number(user.maxSessionMinutes);

  return {
    avoidGroups: [...new Set(rules.flatMap((r) => r.avoidPrimaryGroups || []))],
    noHighImpact: rules.some((r) => r.noHighImpact),
    noIncrease,
    maxIntensity: noIncrease ? CFG.cautiousMaxIntensity : null,
    labels: rules.map((r) => r.label).filter(Boolean),
    maxSessionMinutes: Number.isFinite(limit) && limit > 0 ? limit : null,
  };
}

/** Hạ cường độ xuống trần (nếu có). */
function capIntensity(intensity, maxIntensity) {
  if (!maxIntensity) return intensity;
  const i = INTENSITIES.indexOf(intensity);
  const max = INTENSITIES.indexOf(maxIntensity);
  return i > max ? maxIntensity : intensity;
}

/**
 * Cắt buổi tập cho vừa maxMinutes: bỏ bớt bài cuối (bài điểm thấp nhất)
 * nhưng giữ ít nhất CFG.minExercisesWhenTrimming bài, rồi nếu vẫn dài thì
 * rút đều thời lượng từng bài (không dưới CFG.minExerciseMinutes).
 * recalc(detail) -> calories mới (async), gọi cho bài bị đổi thời lượng.
 * Trả về mảng mới; không đổi mảng gốc.
 */
async function fitToMinutes(details, maxMinutes, recalc) {
  if (!maxMinutes || !details.length) return details;

  const total = (list) => list.reduce((t, d) => t + (d.duration || 0), 0);
  let out = details.map((d) => ({ ...d }));

  while (total(out) > maxMinutes && out.length > CFG.minExercisesWhenTrimming) {
    out = out.slice(0, -1);
  }

  if (total(out) > maxMinutes) {
    const per = Math.max(CFG.minExerciseMinutes, Math.floor(maxMinutes / out.length));
    for (const d of out) {
      if (d.duration > per) {
        d.duration = per;
        if (recalc) d.calories = await recalc(d);
      }
    }
  }

  return out;
}

module.exports = { safetyProfile, capIntensity, fitToMinutes, INTENSITIES };

const API_BASE_URL = "http://localhost:3000/api/exercises";
import { getToken } from "./authApi";

export async function getExercises(filters = {}) {
  const token = getToken();
  if (!token) throw new Error("Chưa đăng nhập");

  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  });

  const response = await fetch(`${API_BASE_URL}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Không thể tải danh sách bài tập");
  return Array.isArray(data) ? data : data.data || [];
}

export async function getExerciseById(exerciseId, lang = "en") {
  const token = getToken();
  if (!token) throw new Error("Chưa đăng nhập");
  const response = await fetch(`${API_BASE_URL}/${exerciseId}?lang=${encodeURIComponent(lang)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Không thể tải bài tập");
  return data;
}

export async function importExercises() {
  const token = getToken();
  if (!token) throw new Error("Chưa đăng nhập");

  const response = await fetch(`${API_BASE_URL}/import`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Không thể nhập dữ liệu bài tập");
  return data;
}

async function sendExerciseRequest(url, method, body) {
  const token = getToken();
  if (!token) throw new Error("Chưa đăng nhập");

  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Không thể lưu bài tập");
  return data;
}

export async function createExercise(exercise) {
  return sendExerciseRequest(API_BASE_URL, "POST", exercise);
}

export async function updateExercise(exerciseId, exercise) {
  return sendExerciseRequest(`${API_BASE_URL}/${exerciseId}`, "PUT", exercise);
}

export async function deleteExercise(exerciseId, reason) {
  return sendExerciseRequest(`${API_BASE_URL}/${exerciseId}`, "DELETE", { reason });
}

/**
 * Client HTTP nhỏ cho các script kiểm thử API (e2e_api.js, bench_chat_latency.js).
 * Đọc từ biến môi trường, KHÔNG in mật khẩu hay token:
 *   API_BASE_URL   mặc định http://localhost:3000/api (Render: https://nutrition-system-backend.onrender.com/api)
 *   E2E_EMAIL, E2E_PASSWORD   tài khoản thử nghiệm (nên là tài khoản riêng, không phải tài khoản thật)
 */
const { performance } = require("perf_hooks");

const BASE = (process.env.API_BASE_URL || "http://localhost:3000/api").replace(/\/$/, "");

async function call(method, path, { token, body, timeoutMs = 120000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, ok: res.ok, json, ms: performance.now() - t0 };
  } catch (err) {
    return { status: 0, ok: false, json: null, ms: performance.now() - t0, error: err.name === "AbortError" ? "timeout" : err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function login() {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) {
    console.error("Thiếu E2E_EMAIL / E2E_PASSWORD (tài khoản thử nghiệm). Ví dụ:\n  E2E_EMAIL=test@example.com E2E_PASSWORD='...' node scripts/e2e_api.js");
    process.exit(1);
  }
  const r = await call("POST", "/auth/login", { body: { email, password } });
  if (!r.ok || !r.json?.token) {
    console.error(`Đăng nhập thất bại (HTTP ${r.status}${r.error ? ", " + r.error : ""}). Kiểm tra API_BASE_URL và tài khoản.`);
    process.exit(1);
  }
  return { token: r.json.token, user: r.json.user, ms: r.ms };
}

function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

module.exports = { BASE, call, login, percentile };

const crypto = require("crypto");
const { AsyncLocalStorage } = require("async_hooks");
const axios = require("axios");

/**
 * Log 1 dòng / request:
 *   <ISO time> <IP> [backend] GET /path?query → 200 (387ms) req=<id> user=<userId|->
 * Lời gọi đi (backend → ai-service / search-service):
 *   <ISO time> - [backend] → ai-service POST /rag/retrieve → 200 (120ms) req=<id>
 * req=<id> được truyền qua header X-Request-Id để grep xuyên 3 service.
 */
const als = new AsyncLocalStorage();
const SKIP = [/^\/api\/ping/, /^\/health/, /^\/api-docs/];
const SENSITIVE = /(token|password|secret|key|authorization)/i;

const maskUrl = (url) =>
  String(url).replace(/([?&])([^=&]+)=([^&]*)/g, (m, sep, k, v) =>
    SENSITIVE.test(k) ? `${sep}${k}=***` : m,
  );

const clientIp = (req) =>
  (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
  req.socket?.remoteAddress ||
  "-";

const line = (...parts) => console.log(new Date().toISOString(), ...parts);

function requestLogger(req, res, next) {
  const id = String(req.headers["x-request-id"] || crypto.randomBytes(4).toString("hex"));
  req.id = id;
  res.setHeader("X-Request-Id", id);
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    if (req.method === "OPTIONS" || SKIP.some((r) => r.test(req.originalUrl))) return;
    const ms = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    const user = req.user?._id || req.user?.id || "-";
    line(clientIp(req), "[backend]", req.method, maskUrl(req.originalUrl), "→", res.statusCode, `(${ms}ms)`, `req=${id}`, `user=${user}`);
  });
  als.run({ id }, next);
}

const currentId = () => als.getStore()?.id;

function serviceLabel(url) {
  const match = (base) => base && String(url).startsWith(String(base).replace(/\/+$/, ""));
  if (match(process.env.AI_SERVICE_URL) || match(process.env.RAG_BASE_URL)) return "ai-service";
  if (match(process.env.MAPPING_API_URL)) return "search-service";
  try { return new URL(url).host; } catch { return "external"; }
}

/** Log lời gọi đi; trả về hàm done(statusOrError) */
function startOutbound(method, url) {
  const start = Date.now();
  const id = currentId() || "-";
  let path = String(url);
  try { const u = new URL(url); path = u.pathname + u.search; } catch {}
  let logged = false;
  return (result) => {
    if (logged) return;
    logged = true;
    const status = typeof result === "number" ? result : `ERR ${result?.code || result?.message || ""}`.trim();
    line("-", "[backend]", "→", serviceLabel(url), String(method).toUpperCase(), maskUrl(path), "→", status, `(${Date.now() - start}ms)`, `req=${id}`);
  };
}

// axios (ragClient...) – gắn interceptor toàn cục
axios.interceptors.request.use((config) => {
  const id = currentId();
  if (id) config.headers.set("X-Request-Id", id);
  const url = axios.getUri(config);
  config.metadata = { done: startOutbound(config.method || "get", /^https?:/.test(url) ? url : `${config.baseURL || ""}${url}`) };
  return config;
});
axios.interceptors.response.use(
  (res) => { res.config.metadata?.done(res.status); return res; },
  (err) => { err.config?.metadata?.done(err.response?.status ?? err); return Promise.reject(err); },
);

module.exports = { requestLogger, currentId, startOutbound };

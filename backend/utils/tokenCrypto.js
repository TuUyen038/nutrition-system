const crypto = require("crypto");

/**
 * AES-256-GCM for OAuth tokens stored in MongoDB (GoogleConnection).
 *
 * Stored format: "enc:v1:<iv>:<authTag>:<ciphertext>" (base64url parts).
 * The prefix lets decrypt() tell encrypted values from legacy plaintext
 * tokens written before encryption existed, so the app keeps working
 * until scripts/encrypt_google_tokens.js has been run.
 *
 * Key: GOOGLE_TOKEN_ENC_KEY, 32 bytes given as 64 hex chars or base64.
 * Generate one with:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 */

const PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12; // recommended nonce size for GCM

function parseKey(raw) {
  if (!raw) {
    throw new Error("GOOGLE_TOKEN_ENC_KEY is not set");
  }
  const value = String(raw).trim();
  const key = /^[0-9a-fA-F]{64}$/.test(value)
    ? Buffer.from(value, "hex")
    : Buffer.from(value, "base64");
  if (key.length !== 32) {
    throw new Error("GOOGLE_TOKEN_ENC_KEY must be 32 bytes (64 hex chars or base64)");
  }
  return key;
}

function getKey(key) {
  return key ? parseKey(key) : parseKey(process.env.GOOGLE_TOKEN_ENC_KEY);
}

function isEncrypted(value) {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/** null/undefined/"" pass through; already-encrypted values are not re-encrypted. */
function encrypt(plaintext, key) {
  if (plaintext === null || plaintext === undefined || plaintext === "") return plaintext;
  if (isEncrypted(plaintext)) return plaintext;

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(key), iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return PREFIX + [iv, tag, ciphertext].map((b) => b.toString("base64url")).join(":");
}

/**
 * Legacy plaintext is returned as is. Throws if the value was tampered
 * with or encrypted with another key (GCM auth check).
 */
function decrypt(value, key) {
  if (value === null || value === undefined || value === "") return value;
  if (!isEncrypted(value)) return value;

  const parts = value.slice(PREFIX.length).split(":");
  if (parts.length !== 3) throw new Error("Malformed encrypted token");
  const [iv, tag, ciphertext] = parts.map((p) => Buffer.from(p, "base64url"));

  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(key), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

module.exports = { encrypt, decrypt, isEncrypted, parseKey };

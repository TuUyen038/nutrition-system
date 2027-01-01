// Run: node --test tests/   (Node's built-in test runner, no extra deps)
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { encrypt, decrypt, isEncrypted, parseKey } = require("../utils/tokenCrypto");

const KEY = crypto.randomBytes(32).toString("hex");
const TOKEN = "ya29.a0AfH6SMB-example_access_token.with/odd+chars=";

test("round trip returns the original token", () => {
  const enc = encrypt(TOKEN, KEY);
  assert.ok(isEncrypted(enc));
  assert.ok(!enc.includes(TOKEN));
  assert.equal(decrypt(enc, KEY), TOKEN);
});

test("same token encrypts differently each time (random IV)", () => {
  assert.notEqual(encrypt(TOKEN, KEY), encrypt(TOKEN, KEY));
});

test("reads the key from GOOGLE_TOKEN_ENC_KEY, hex or base64", () => {
  const raw = crypto.randomBytes(32);
  for (const form of [raw.toString("hex"), raw.toString("base64")]) {
    process.env.GOOGLE_TOKEN_ENC_KEY = form;
    assert.equal(decrypt(encrypt(TOKEN)), TOKEN);
  }
  delete process.env.GOOGLE_TOKEN_ENC_KEY;
});

test("wrong key fails the GCM auth check", () => {
  const enc = encrypt(TOKEN, KEY);
  assert.throws(() => decrypt(enc, crypto.randomBytes(32).toString("hex")));
});

test("tampered ciphertext is rejected", () => {
  const enc = encrypt(TOKEN, KEY);
  const parts = enc.split(":");
  const ct = Buffer.from(parts[4], "base64url");
  ct[0] ^= 0xff;
  parts[4] = ct.toString("base64url");
  assert.throws(() => decrypt(parts.join(":"), KEY));
});

test("legacy plaintext and empty values pass through", () => {
  assert.equal(decrypt("plain-old-token", KEY), "plain-old-token");
  for (const v of [null, undefined, ""]) {
    assert.equal(encrypt(v, KEY), v);
    assert.equal(decrypt(v, KEY), v);
  }
});

test("encrypting an encrypted value is a no-op (migration is idempotent)", () => {
  const enc = encrypt(TOKEN, KEY);
  assert.equal(encrypt(enc, KEY), enc);
});

test("missing or wrong-size key is refused", () => {
  delete process.env.GOOGLE_TOKEN_ENC_KEY;
  assert.throws(() => encrypt(TOKEN), /not set/);
  assert.throws(() => parseKey("abcd"), /32 bytes/);
});

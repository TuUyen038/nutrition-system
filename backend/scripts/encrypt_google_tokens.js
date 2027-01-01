/**
 * One-off migration: encrypt the plaintext Google OAuth tokens already
 * stored in GoogleConnection (accessToken / refreshToken).
 *
 *   node scripts/encrypt_google_tokens.js           # dry run, changes nothing
 *   node scripts/encrypt_google_tokens.js --apply   # write encrypted values
 *
 * Needs MONGO_URI and GOOGLE_TOKEN_ENC_KEY in backend/.env. Safe to run
 * again: values that already start with "enc:v1:" are skipped. Each new
 * value is decrypted back and compared before it is written.
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const mongoose = require("mongoose");
const GoogleConnection = require("../models/GoogleConnection");
const { encrypt, decrypt, isEncrypted, parseKey } = require("../utils/tokenCrypto");

const FIELDS = ["accessToken", "refreshToken"];

async function main() {
  const apply = process.argv.includes("--apply");
  parseKey(process.env.GOOGLE_TOKEN_ENC_KEY); // fail before touching the DB

  await mongoose.connect(process.env.MONGO_URI);

  const docs = await GoogleConnection.find({})
    .select("+accessToken +refreshToken")
    .lean();

  let toUpdate = 0;
  let alreadyEncrypted = 0;

  for (const doc of docs) {
    const set = {};
    for (const field of FIELDS) {
      const value = doc[field];
      if (!value) continue;
      if (isEncrypted(value)) {
        alreadyEncrypted += 1;
        continue;
      }
      const enc = encrypt(value);
      if (decrypt(enc) !== value) throw new Error(`Round trip failed for ${doc._id}.${field}`);
      set[field] = enc;
    }

    if (!Object.keys(set).length) continue;
    toUpdate += 1;

    if (apply) {
      // Match on the old values so a token refreshed meanwhile is not overwritten.
      const filter = { _id: doc._id };
      for (const field of Object.keys(set)) filter[field] = doc[field];
      const result = await GoogleConnection.updateOne(filter, { $set: set });
      if (!result.modifiedCount) console.warn(`Skipped ${doc._id}: changed during migration, run again`);
    }
  }

  console.log(
    `${docs.length} connection(s), ${toUpdate} to encrypt, ${alreadyEncrypted} field(s) already encrypted.` +
      (apply ? " Applied." : " Dry run: pass --apply to write."),
  );
}

main()
  .catch((err) => {
    console.error("[encrypt_google_tokens]", err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

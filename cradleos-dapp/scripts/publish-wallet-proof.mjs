// Proves, on DGX2, that the live Sui keystore can sign for the publish wallet.
// Signs one dated, single-purpose message; submits no transaction; prints no key material.
// Usage: node cradleos-dapp/scripts/publish-wallet-proof.mjs <release-dir> <label> [publisher]
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join, resolve } from "node:path";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";

const HOST = "spark-2def"; // DGX2
const [dir, label, wallet = "0x177583b2ee07dc6ce8056e49fda83637c996b9143adf651a8de5ebe03699b91a"] = process.argv.slice(2);
assert.ok(dir && label && /^[\w .:-]{3,80}$/.test(label), "Usage: publish-wallet-proof.mjs <release-dir> <label> [publisher]");
assert.match(wallet, /^0x[0-9a-f]{64}$/);
assert.equal(hostname(), HOST, "Run on DGX2");
const keystore = join(homedir(), ".sui", "sui_config", "sui.keystore");
const mode = (statSync(keystore).mode & 0o777).toString(8).padStart(4, "0");
assert.equal(mode, "0600", "Keystore must be readable by its owner only");
let signer;
try {
  for (const entry of JSON.parse(readFileSync(keystore, "utf8"))) {
    const raw = Buffer.from(entry, "base64");
    if (raw.length !== 33 || raw[0] !== 0) continue; // ed25519 entries only
    const pair = Ed25519Keypair.fromSecretKey(raw.subarray(1));
    if (pair.toSuiAddress() === wallet) signer = pair;
  }
} catch {
  throw Error("Keystore unreadable; details suppressed");
}
assert.ok(signer, "Publish wallet key is not in the DGX2 keystore");
const checkedAt = new Date().toISOString();
const challenge = Buffer.from(
  `CradleOS publish signing proof ONLY. Not a transaction. ${label} · ${HOST} · ${checkedAt} · ${randomBytes(16).toString("hex")}`,
);
const { signature } = await signer.signPersonalMessage(challenge);
const verified = await verifyPersonalMessageSignature(challenge, signature);
assert.equal(verified.toSuiAddress(), wallet, "Signature does not verify to the publish wallet");
const proof = {
  host: HOST,
  wallet,
  label,
  source: "live keystore on DGX2",
  keystoreMode: mode,
  challengeBase64: challenge.toString("base64"),
  digestHex: createHash("sha256").update(challenge).digest("hex"),
  signature,
  signatureType: "SuiPersonalMessage",
  checkedAt,
  transactionSubmitted: false,
  sdkVerification: { valid: true, address: verified.toSuiAddress() },
};
writeFileSync(join(resolve(dir), "dgx2-signing-proof.json"), JSON.stringify(proof, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ host: HOST, wallet, digestHex: proof.digestHex, checkedAt }));

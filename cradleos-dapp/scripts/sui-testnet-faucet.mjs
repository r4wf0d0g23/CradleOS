// Requests testnet SUI through the public faucet's documented proof-of-work API (v3).
// https://faucet.sui.io/how-to-use/ · spec: https://faucet.sui.io/pow-spec/pow-spec.md
// Usage: node cradleos-dapp/scripts/sui-testnet-faucet.mjs <recipient> [requests=1]
// No key is used. Each request is saved before submission so an uncertain payout is
// re-checked with the same proof instead of being ground again.
import assert from "node:assert/strict";
import { argon2Sync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism, homedir } from "node:os";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

const FAUCET = "https://faucet.testnet.sui.io";
const TESTNET = "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD";
const SALT = Buffer.from("sui-faucet-pow-1");
const hash = (preimage) =>
  argon2Sync("argon2d", { message: Buffer.from(preimage), nonce: SALT, parallelism: 1, tagLength: 32, memory: 8192, passes: 1 });

if (!isMainThread) {
  const { prefix, threshold, start, step } = workerData;
  const limit = BigInt(threshold);
  for (let nonce = BigInt(start); ; nonce += BigInt(step)) {
    const out = hash(prefix + nonce);
    if (out.readBigUInt64BE(0) < limit) {
      parentPort.postMessage({ nonce: nonce.toString(), hashHex: out.toString("hex") });
      break;
    }
  }
} else {
  const [recipient, count = "1"] = process.argv.slice(2);
  assert.match(recipient ?? "", /^0x[0-9a-f]{64}$/, "Recipient must be 0x + 64 lowercase hex");
  assert.match(count, /^[1-5]$/, "Request between 1 and 5 payouts");
  // Published conformance vector: the join, salt and parameters must reproduce it exactly.
  assert.equal(
    hash(
      "sui-faucet-pow/1\n8wWZfv1HjQxjB5ncmC9CQqqRqUMBiEZXnc5FhS9zRe1v\n1713342\nGzBdc9tbUe3s2PK1iVJcyQBj5TvdX7bJiAHWbhBDYiYb\nmJ4ZqDXQasy17GTiGfp0/OYAGCR+7reLM5+Gb39YtoAIaPuh1wj+z5J7po+eSze3\n0x949cd75a2485cc18b8258634ffd9b849a687e2e2a0b4c2444a21f007fc79adc4\n0x1111111111111111111111111111111111111111111111111111111111111111\n201",
    ).toString("hex"),
    "0008faf113e0b071f5f9d5d6e1dc9321890ecb7e81059f07dedbd3dec5e902bb",
  );
  const state = join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "cradleos", "faucet");
  mkdirSync(state, { recursive: true, mode: 0o700 });
  const json = async (url, init) => {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  for (let request = 0; request < Number(count); request++) {
    const challenge = (await json(FAUCET + "/v3/challenge?recipient=" + recipient)).body;
    assert.ok(
      challenge?.version === 1 && challenge.domain === "sui-faucet-pow/1" && challenge.algorithm === "argon2d" &&
        challenge.argon2Version === 19 && challenge.memorySize === 8192 && challenge.iterations === 1 &&
        challenge.parallelism === 1 && challenge.hashLength === 32 && challenge.salt === "sui-faucet-pow-1" &&
        challenge.network === "testnet" && challenge.chainId === TESTNET && challenge.recipient === recipient &&
        /^[1-9]\d*$/.test(challenge.checkpointSeq) && /^[1-9]\d*$/.test(challenge.threshold) &&
        /^0x[0-9a-f]{64}$/.test(challenge.faucetAddress),
      "Unexpected challenge; not solving",
    );
    const prefix =
      ["sui-faucet-pow/1", challenge.chainId, challenge.checkpointSeq, challenge.checkpointDigest, challenge.randomBytes, challenge.faucetAddress, recipient].join("\n") + "\n";
    const threads = Math.max(1, Math.min(16, availableParallelism() - 2));
    const started = Date.now();
    const workers = [];
    const solved = await new Promise((resolve, reject) => {
      for (let start = 0; start < threads; start++) {
        const worker = new Worker(new URL(import.meta.url), { workerData: { prefix, threshold: challenge.threshold, start, step: threads } });
        worker.once("message", resolve).once("error", reject);
        workers.push(worker);
      }
    });
    await Promise.all(workers.map((worker) => worker.terminate()));
    const proof = { recipient, checkpointSeq: challenge.checkpointSeq, nonce: solved.nonce, hashHex: solved.hashHex };
    const file = join(state, new Date().toISOString().replace(/[:.]/g, "-") + ".json");
    writeFileSync(file, JSON.stringify({ challenge, proof }, null, 2), { mode: 0o600 });
    let result;
    for (let attempt = 0; attempt < 3 && !result?.body; attempt++)
      result = await json(FAUCET + "/v3/gas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(proof) }).catch(() => null);
    writeFileSync(file, JSON.stringify({ challenge, proof, result }, null, 2), { mode: 0o600 });
    console.log(JSON.stringify({ solveMs: Date.now() - started, difficulty: challenge.difficulty, http: result?.status ?? null, response: result?.body ?? "no response; resubmit the saved proof before grinding again", saved: file }));
    if (result?.body?.status !== "success") process.exit(2);
  }
}

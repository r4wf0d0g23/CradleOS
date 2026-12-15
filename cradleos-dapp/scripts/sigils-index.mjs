import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { bcs } from "@mysten/sui/bcs";
import { deriveObjectID } from "@mysten/sui/utils";
import world from "../src/lib/sigils/world.json" with { type: "json" };

const genesis = "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD",
  core = world.packages.core.originalId,
  kill = world.packages.killmail.originalId,
  first = 417847467;
const root = join(
  process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"),
  "cradleos",
  "sigils",
  core,
);
mkdirSync(root, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(join(root, "public-events.sqlite"));
db.exec(
  `PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS identity (world TEXT PRIMARY KEY, genesis TEXT NOT NULL); CREATE TABLE IF NOT EXISTS cursors (stream TEXT PRIMARY KEY, checkpoint INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS records (stream TEXT NOT NULL, digest TEXT NOT NULL, seq INTEGER NOT NULL, checkpoint INTEGER NOT NULL, item TEXT NOT NULL, object TEXT NOT NULL, system TEXT, PRIMARY KEY(stream,digest,seq));`,
);
db.prepare("INSERT OR IGNORE INTO identity VALUES(?,?)").run(core, genesis);
assert.deepEqual(
  db
    .prepare("SELECT * FROM identity")
    .all()
    .map((row) => [row.world, row.genesis]),
  [[core, genesis]],
);
async function request(query, variables = {}) {
  const response = await fetch("https://graphql.testnet.sui.io/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20000),
  });
  assert.ok(response.ok);
  const { data, errors } = await response.json();
  assert.equal(errors, undefined, JSON.stringify(errors));
  assert.equal(data?.chainIdentifier, genesis);
  return data;
}
const tip = (
  await request("{chainIdentifier checkpoint{sequenceNumber timestamp}}")
).checkpoint;
assert.ok(
  Number.isSafeInteger(tip.sequenceNumber) && tip.sequenceNumber >= first,
);
const entityKey = bcs.struct("EntityKey", {
    id: bcs.u64(),
    tenant: bcs.string(),
  }),
  killKey = bcs.struct("KillmailKey", {
    tenant: bcs.string(),
    killmail_id: bcs.u64(),
  });
function id(value) {
  assert.ok(
    typeof value === "string" &&
      /^[1-9]\d{0,19}$/.test(value) &&
      BigInt(value) < 2n ** 64n,
  );
  return value;
}
for (const [stream, type] of Object.entries({
  characters: `${world.packages.character.originalId}::identity::CharacterCreated`,
  killmails: `${kill}::record::KillmailCreated`,
})) {
  const start =
    db.prepare("SELECT checkpoint FROM cursors WHERE stream=?").get(stream)
      ?.checkpoint ?? first - 1;
  assert.ok(start <= tip.sequenceNumber);
  if (start === tip.sequenceNumber) continue;
  const pending = [],
    seen = new Set();
  let cursor = null;
  do {
    const data = await request(
      "query($type:String!,$after:UInt53!,$before:UInt53!,$cursor:String){chainIdentifier events(first:50,after:$cursor,filter:{type:$type,afterCheckpoint:$after,beforeCheckpoint:$before}){pageInfo{endCursor hasNextPage} nodes{sequenceNumber contents{type{repr} json} transaction{digest effects{checkpoint{sequenceNumber}}}}}}",
      { type, after: start, before: tip.sequenceNumber + 1, cursor },
    );
    assert.ok(
      Array.isArray(data.events?.nodes) &&
        typeof data.events.pageInfo?.hasNextPage === "boolean",
    );
    for (const event of data.events.nodes) {
      assert.equal(event.contents.type.repr, type);
      const fields = event.contents.json;
      assert.equal(typeof fields.key?.tenant, "string");
      if (fields.key.tenant !== "stillness") continue;
      const char = stream === "characters",
        item = id(char ? fields.key.id : fields.key.killmail_id),
        object = char ? fields.character_id : fields.id;
      const derived = char
        ? deriveObjectID(
            world.sharedObjects.objectRegistry.id,
            `${core}::entity_key::EntityKey`,
            entityKey.serialize({ id: item, tenant: "stillness" }).toBytes(),
          )
        : deriveObjectID(
            world.sharedObjects.killmailRegistry.id,
            `${kill}::registry::KillmailKey`,
            killKey
              .serialize({ tenant: "stillness", killmail_id: item })
              .toBytes(),
          );
      assert.equal(object, derived);
      const cp = event.transaction.effects.checkpoint.sequenceNumber;
      assert.ok(
        Number.isSafeInteger(cp) && cp > start && cp <= tip.sequenceNumber,
      );
      assert.ok(
        Number.isSafeInteger(event.sequenceNumber) && event.sequenceNumber >= 0,
      );
      if (!char) assert.equal(fields.solar_system_id.tenant, "stillness");
      pending.push([
        stream,
        event.transaction.digest,
        event.sequenceNumber,
        cp,
        item,
        object,
        char ? null : id(fields.solar_system_id.id),
      ]);
    }
    if (!data.events.pageInfo.hasNextPage) break;
    cursor = data.events.pageInfo.endCursor;
    assert.ok(cursor && !seen.has(cursor) && seen.size < 1000);
    seen.add(cursor);
  } while (true);
  db.exec("BEGIN IMMEDIATE");
  try {
    assert.equal(
      db.prepare("SELECT checkpoint FROM cursors WHERE stream=?").get(stream)
        ?.checkpoint ?? first - 1,
      start,
    );
    const insert = db.prepare("INSERT INTO records VALUES(?,?,?,?,?,?,?)");
    for (const row of pending) insert.run(...row);
    db.prepare("INSERT OR REPLACE INTO cursors VALUES(?,?)").run(
      stream,
      tip.sequenceNumber,
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
console.log(
  JSON.stringify(
    {
      cycle: 8,
      tenant: "stillness",
      genesis,
      world: core,
      firstCheckpoint: first,
      through: tip,
      streams: db
        .prepare(
          "SELECT c.stream,c.checkpoint,COUNT(r.digest) AS observed FROM cursors c LEFT JOIN records r USING(stream) GROUP BY c.stream,c.checkpoint ORDER BY c.stream",
        )
        .all(),
      observedSystems: db
        .prepare("SELECT COUNT(DISTINCT system) AS count FROM records")
        .get().count,
      gateTopology: false,
    },
    null,
    2,
  ),
);
db.close();

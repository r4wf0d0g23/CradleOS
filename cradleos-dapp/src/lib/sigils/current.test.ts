import { afterEach, expect, it, vi } from "vitest";
import {
  chain,
  core,
  decimal,
  entityAddress,
  inspectEntity,
  inspectSampleAssembly,
  projectPower,
  readCatalog,
  readIntel,
  readRiders,
  world,
} from "./current";
import { resolvePage } from "../../SigilsApp";
import { onRequest as ownedCount } from "../../../functions/api/owned-count";
import { onRequest as ownedObjects } from "../../../functions/api/owned-objects";
import { onRequest as ownedStructures } from "../../../functions/api/owned-structures";
import { onRequest as resolveCharacter } from "../../../functions/api/resolve-character";

const signal = new AbortController().signal;
function reply(body: unknown) {
  return vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body)),
  );
}
afterEach(() => vi.unstubAllGlobals());
it("pins the registry-derived ID of an observed Stillness entity", () => {
  expect(entityAddress("1000000011610")).toBe(
    "0x0fbd35424c70f4d9b50c7694619dc19de324f5da0630b1fe8d4f82d39c35bd73",
  );
  for (const bad of [
    "-1",
    "01",
    "18446744073709551616",
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])
    expect(() => decimal(bad)).toThrow();
});
it("does not reopen a historical sample when the current page has no powered candidate", async () => {
  reply({ data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418226696, query: { objects: { nodes: [] } } } } });
  await expect(inspectSampleAssembly(signal)).resolves.toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("never interprets partial or other-world reads as empty", async () => {
  for (const data of [
    {
      chainIdentifier: "other",
      checkpoint: { sequenceNumber: 418205145, query: { object: null } },
    },
    {
      chainIdentifier: chain,
      checkpoint: { sequenceNumber: 10, query: { object: null } },
    },
  ]) {
    reply({ data });
    await expect(inspectEntity("1", signal)).rejects.toThrow();
  }
  reply({
    errors: [{ message: "partial" }],
    data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418205145 } },
  });
  await expect(readIntel(signal)).rejects.toThrow();
  reply({
    data: {
      chainIdentifier: chain,
      checkpoint: {
        sequenceNumber: 418205145,
        query: { events: { nodes: null } },
      },
    },
  });
  await expect(readRiders(signal)).rejects.toThrow();
});
it("fails closed on incomplete component pages even when the exact entity exists", async () => {
  const address = entityAddress("1");
  reply({
    data: {
      chainIdentifier: chain,
      checkpoint: {
        sequenceNumber: 418205145,
        query: {
          object: {
            address,
            asMoveObject: {
              owner: { __typename: "Shared" },
              contents: {
                type: { repr: `${core}::entity::Entity` },
                json: {
                  id: address,
                  version: "1",
                  key: { id: "1", tenant: "stillness" },
                  component_ids: { contents: [] },
                },
              },
              dynamicFields: { nodes: [], pageInfo: { hasNextPage: true } },
            },
          },
        },
      },
    },
  });
  await expect(inspectEntity(address, signal)).rejects.toThrow(/Incomplete/);
});
it("requests only an unsigned projection and same-clock timestamp", async () => {
  reply({
    data: {
      chainIdentifier: chain,
      checkpoint: { sequenceNumber: 418205145 },
      simulateTransaction: { effects: { status: "FAILURE" } },
    },
  });
  await expect(projectPower(entityAddress("1"), signal)).rejects.toThrow();
  const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string);
  expect(body.query).toContain("simulateTransaction");
  expect(body.query).not.toContain("executeTransaction");
  expect(
    body.variables.tx.kind.programmableTransaction.commands.map(
      (cmd: { moveCall: { package: string; function: string } }) => [
        cmd.moveCall.package,
        cmd.moveCall.function,
      ],
    ),
  ).toEqual([
    ["0x2", "timestamp_ms"],
    [world.packages.power.publishedAt, "projected_snapshot"],
  ]);
});
it("preserves conflicting reference names without inventing an extra tribe", async () => {
  reply({
    metadata: { offset: 0, total: 2 },
    data: [
      { id: 1, name: "First" },
      { id: 1, name: "Second" },
    ],
  });
  expect(await readCatalog("tribes", signal)).toEqual([
    { id: 1, name: "Conflicting names: First / Second" },
  ]);
  reply({ metadata: { offset: 0, total: 3 }, data: [] });
  await expect(readCatalog("types", signal)).rejects.toThrow();
});
it("protects deep links and keeps non-world content independent", () => {
  for (const hash of [
    "#upgrade",
    "#/casino",
    "#/voting",
    "#/gates",
    "#constructor",
  ])
    expect(resolvePage("/origins", hash)).toBe("retired");
  for (const route of ["comic", "comics", "read", "origin", "origins", "archive"]) {
    expect(resolvePage(`/${route}`, "")).toBe("retired");
    expect(resolvePage("/", `#/${route}`)).toBe("retired");
  }
  expect(resolvePage("/arcade", "")).toBe("arcade");
  expect(resolvePage("/storage", "")).toBe("structures");
});
it("retires every ownership handler without an upstream request", async () => {
  reply({});
  for (const handler of [ownedCount, ownedObjects, ownedStructures, resolveCharacter]) {
    const res = handler();
    expect(res.status).toBe(410);
    expect(res.headers.get("cache-control")).toBe("no-store");
  }
  expect(fetch).not.toHaveBeenCalled();
});

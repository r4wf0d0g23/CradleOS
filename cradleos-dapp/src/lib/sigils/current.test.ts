import { afterEach, expect, it, vi } from "vitest";
import {
  chain,
  core,
  decimal,
  entityAddress,
  inspectEntity,
  inspectSampleAssembly,
  projectPower,
  readTribes,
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
it("keeps every API name for a tribe ID and rejects partial lists", async () => {
  reply({
    metadata: { offset: 0, total: 3 },
    data: [
      { id: 1, name: "First" },
      { id: 1, name: "Second" },
      { id: 2, name: "Only" },
    ],
  });
  expect([...(await readTribes(signal))]).toEqual([
    ["1", ["First", "Second"]],
    ["2", ["Only"]],
  ]);
  reply({ metadata: { offset: 0, total: 3 }, data: [] });
  await expect(readTribes(signal)).rejects.toThrow();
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

const riderId = "0x5c8d7db3b1c2aeef5c96450db3856954c50eeac20d7f3b0925245bdfd28bbd37";
const riderWallet = "0xecab0edad56cdf9f8c971d30f35e8a213aa11383b1d2e7ad84a233aa1d9c2b62";
const characterOrigin = world.packages.character.originalId;
const riderEvents = (nodes: unknown[], pageInfo: unknown = { hasPreviousPage: false, startCursor: null }) => ({
  data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418237807, query: { events: { pageInfo, nodes } } } },
});
const riderEvent = {
  timestamp: "2026-12-15T12:27:28.199Z",
  contents: {
    type: { repr: `${characterOrigin}::identity::CharacterCreated` },
    json: { character_id: riderId, key: { id: "2112119975", tenant: "stillness" }, tribe_id: 1000167, character_address: riderWallet },
  },
};
const component = (tag: string, inner: unknown) => ({
  value: { type: { repr: `${core}::component::Component<${tag}>` }, json: { version: "1", inner } },
});
const riderObject = (nodes: unknown[]) => ({
  data: {
    chainIdentifier: chain,
    checkpoint: {
      sequenceNumber: 418237807,
      query: {
        multiGetObjects: [{
          address: riderId,
          asMoveObject: {
            owner: { __typename: "Shared" },
            contents: { type: { repr: `${core}::entity::Entity` }, json: { id: riderId, version: "1", key: { id: "2112119975", tenant: "stillness" } } },
            dynamicFields: { pageInfo: { hasNextPage: false }, nodes },
          },
        }],
      },
    },
  },
});
const identity = component(`${characterOrigin}::identity::Identity`, { tribe_id: 1000167, owner: riderWallet });
const metadata = component(`${world.packages.metadata.originalId}::metadata::Metadata`, { name: "supermassive black hole", description: "", url: "" });
function replies(...bodies: unknown[]) {
  const mock = vi.fn();
  for (const body of bodies) mock.mockResolvedValueOnce(Response.json(body));
  vi.stubGlobal("fetch", mock);
  return mock;
}
it("reports rider name, tribe, wallet and creation time from the character object", async () => {
  expect(entityAddress("2112119975")).toBe(riderId);
  const mock = replies(riderEvents([riderEvent], { hasPreviousPage: true, startCursor: "older" }), riderObject([identity, metadata]));
  expect(await readRiders(signal)).toEqual({
    riders: [{ id: "2112119975", address: riderId, name: "supermassive black hole", tribeId: "1000167", wallet: riderWallet, created: "2026-12-15T12:27:28.199Z" }],
    removed: 0,
    older: "older",
  });
  expect(mock).toHaveBeenCalledTimes(2);
  expect(JSON.parse(mock.mock.calls[1][1].body).variables.keys).toEqual([{ address: riderId }]);
});
it("treats an empty rider page as empty and never invents rider details", async () => {
  const mock = replies(riderEvents([]));
  expect(await readRiders(signal)).toEqual({ riders: [], removed: 0, older: null });
  expect(mock).toHaveBeenCalledTimes(1);
  // Observed on Stillness: a created character whose object was later deleted.
  replies(riderEvents([riderEvent]), { data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418237807, query: { multiGetObjects: [null] } } } });
  expect(await readRiders(signal)).toEqual({ riders: [], removed: 1, older: null });
  for (const nodes of [[metadata], [identity, identity], [component(`0xbad::identity::Identity`, { tribe_id: 1, owner: riderWallet }), metadata]]) {
    replies(riderEvents([riderEvent]), riderObject(nodes));
    await expect(readRiders(signal)).rejects.toThrow(/Invalid character record/);
  }
  replies(riderEvents([{ ...riderEvent, contents: { ...riderEvent.contents, json: { ...riderEvent.contents.json, key: { id: "2112119976", tenant: "stillness" } } } }]));
  await expect(readRiders(signal)).rejects.toThrow(/Invalid character identity/);
  replies(riderEvents([riderEvent]), { data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418237807, query: { multiGetObjects: [] } } } });
  await expect(readRiders(signal)).rejects.toThrow(/Characters unavailable/);
});

it("reads a full page of riders within the service's per-request limit", async () => {
  // Observed on Stillness on launch day: one request for the components of 21+ objects is refused outright.
  const ids = Array.from({ length: 25 }, (_, i) => String(2112200000 + i));
  const object = (id: string) => ({
    address: entityAddress(id),
    asMoveObject: {
      owner: { __typename: "Shared" },
      contents: { type: { repr: `${core}::entity::Entity` }, json: { id: entityAddress(id), version: "1", key: { id, tenant: "stillness" } } },
      dynamicFields: { pageInfo: { hasNextPage: false }, nodes: [identity, component(`${world.packages.metadata.originalId}::metadata::Metadata`, { name: `Rider ${id}` })] },
    },
  });
  const sizes: number[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const { variables } = JSON.parse(String(init.body));
    if (!variables.keys)
      return Response.json(riderEvents(ids.map((id, i) => ({
        timestamp: new Date(Date.parse("2026-12-15T12:00:00Z") + i * 1000).toISOString(),
        contents: { type: { repr: `${characterOrigin}::identity::CharacterCreated` }, json: { character_id: entityAddress(id), key: { id, tenant: "stillness" } } },
      }))));
    sizes.push(variables.keys.length);
    if (variables.keys.length > 20) return Response.json({ data: null, errors: [{ message: "Exceeded the maximum number (21) of queries" }] });
    return Response.json({ data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418237807, query: { multiGetObjects: variables.keys.map((k: { address: string }) => object(ids.find((id) => entityAddress(id) === k.address)!)) } } } });
  }));
  const page = await readRiders(signal);
  expect(page.riders.length).toBe(25);
  expect(page.riders[0].name).toBe("Rider 2112200024");
  expect(sizes).toEqual([15, 10]);
});

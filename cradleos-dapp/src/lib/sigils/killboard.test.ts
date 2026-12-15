import { expect, it, vi, afterEach } from "vitest";
import { bcs } from "@mysten/sui/bcs";
import { deriveObjectID } from "@mysten/sui/utils";
import { chain, core, entityAddress, world } from "./current";
import { KILL_PAGE, KILL_PAGES, killEvent, parseKill, readKillmails, readParticipants, readTribeTags } from "./killboard";

const kill = world.packages.killmail.originalId;
const key = bcs.struct("KillmailKey", { tenant: bcs.string(), killmail_id: bcs.u64() });
const address = (id: string, tenant = "stillness") =>
  deriveObjectID(world.sharedObjects.killmailRegistry.id, `${kill}::registry::KillmailKey`, key.serialize({ tenant, killmail_id: id }).toBytes());
const T0 = Date.parse("2026-12-15T12:00:00Z") / 1000;
const digest = "7GdA8FHh6HSEKtCJBtFx1hbCmyik9a4skE5pN7S4Yc3Y";
function event(id: string, at = T0, patch: Record<string, unknown> = {}, tenant = "stillness") {
  return {
    timestamp: new Date((at + 20) * 1000).toISOString(),
    transaction: { digest },
    contents: {
      type: { repr: killEvent },
      json: {
        key: { tenant, killmail_id: id },
        id: address(id, tenant),
        killer_id: { id: "2112000101", tenant },
        victim_id: { id: "2112000202", tenant },
        reported_by_character_id: { id: "2112000202", tenant },
        loss_type: { "@variant": "SHIP" },
        kill_timestamp: String(at),
        solar_system_id: { id: "30001234", tenant },
        ...patch,
      },
    },
  };
}
afterEach(() => vi.unstubAllGlobals());
function serve(pages: (variables: Record<string, any>) => unknown) {
  const calls: Record<string, any>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const { variables } = JSON.parse(String(init.body));
    calls.push(variables);
    return { ok: true, json: async () => ({ data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418300000 + calls.length, query: pages(variables) } } }) };
  }));
  return calls;
}
const page = (nodes: unknown[], more = false, cursor: string | null = null) => ({ events: { nodes, pageInfo: { hasPreviousPage: more, startCursor: cursor } } });
const signal = new AbortController().signal;

it("reads a killmail event exactly as the contract emits it", () => {
  expect(parseKill(event("7001"))).toEqual({
    id: "7001", address: address("7001"), killer: "2112000101", victim: "2112000202", reporter: "2112000202",
    system: "30001234", loss: "SHIP", time: T0, recorded: new Date((T0 + 20) * 1000).toISOString(), digest,
  });
  expect(parseKill(event("7002", T0, { loss_type: { "@variant": "STRUCTURE" } }))?.loss).toBe("STRUCTURE");
});
it("skips another tenant and refuses anything malformed", () => {
  expect(parseKill(event("7001", T0, {}, "utopia"))).toBeNull();
  for (const patch of [
    { id: address("7002") }, { key: { tenant: "stillness", killmail_id: "0" } }, { loss_type: { "@variant": "POD" } }, { loss_type: "SHIP" },
    { kill_timestamp: "0" }, { kill_timestamp: "soon" }, { killer_id: { id: "0", tenant: "stillness" } }, { victim_id: { id: "5", tenant: "utopia" } },
    { solar_system_id: null }, { reported_by_character_id: { id: "-1", tenant: "stillness" } },
  ]) expect(() => parseKill(event("7001", T0, patch))).toThrow();
  expect(() => parseKill({ ...event("7001"), timestamp: "never" })).toThrow();
  expect(() => parseKill({ ...event("7001"), transaction: null })).toThrow();
  expect(() => parseKill({ ...event("7001"), contents: { ...event("7001").contents, type: { repr: `${kill}::record::Killmail` } } })).toThrow();
});
it("uses the chain's time when the game's time cannot be seconds", () => {
  expect(parseKill(event("7001", T0, { kill_timestamp: String(T0 * 1000) }))?.time).toBe(T0 + 20);
  expect(parseKill(event("7001", T0, { kill_timestamp: String(T0 - 3600) }))?.time).toBe(T0 - 3600);
});
it("an empty world is a complete, empty feed", async () => {
  const calls = serve(() => page([]));
  expect(await readKillmails(signal, T0 - 86400)).toEqual({ kills: [], checkpoint: 418300001, older: false, capped: false });
  expect(calls).toEqual([{ type: killEvent, before: null }]);
});
it("pages back to the window edge, newest first, and says when older kills exist", async () => {
  const calls = serve((v) => v.before === null
    ? page([event("7003", T0 - 100), event("7004", T0 - 50)], true, "c1")
    : page([event("7001", T0 - 90000), event("7002", T0 - 4000), event("9999", T0 - 3000, {}, "utopia")], true, "c2"));
  const progress = vi.fn();
  const feed = await readKillmails(signal, T0 - 86400, progress);
  expect(feed.kills.map((k) => k.id)).toEqual(["7004", "7003", "7002"]);
  expect(feed).toMatchObject({ older: true, capped: false, checkpoint: 418300002 });
  expect(calls.map((v) => v.before)).toEqual([null, "c1"]);
  expect(progress.mock.calls).toEqual([[2], [3]]);
});
it("all time reads to the first killmail; a window with nothing older says so", async () => {
  serve((v) => v.before === null ? page([event("7002", T0 - 50)], true, "c1") : page([event("7001", T0 - 9_000_000)]));
  expect((await readKillmails(signal, null)).kills.map((k) => k.id)).toEqual(["7002", "7001"]);
  serve(() => page([event("7002", T0 - 50)]));
  expect(await readKillmails(signal, T0 - 3600)).toMatchObject({ older: false, capped: false });
});
it("stops at the request limit and reports the feed as cut short; a stalled cursor is an error", async () => {
  let n = 0;
  const calls = serve(() => page([event(String(8000 + n++), T0 - n)], true, `c${n}`));
  const feed = await readKillmails(signal, null);
  expect(calls.length).toBe(KILL_PAGES);
  expect(feed).toMatchObject({ capped: true, older: true });
  expect(feed.kills.length).toBe(KILL_PAGES);
  expect(KILL_PAGE).toBe(50);
  serve(() => page([event("7001")], true, "same"));
  await expect(readKillmails(signal, null)).rejects.toThrow();
  serve(() => ({ events: { nodes: [event("7001")] } }));
  await expect(readKillmails(signal, null)).rejects.toThrow();
  serve(() => page([event("7001", T0, { id: address("7002") })]));
  await expect(readKillmails(signal, null)).rejects.toThrow();
});

const character = world.packages.character.originalId;
const component = (tag: string) => `${core}::component::Component<${tag}>`;
function entity(id: string, parts: { tribe?: string; name?: string } | null, patch: Record<string, unknown> = {}) {
  if (!parts) return null;
  const nodes = [] as unknown[];
  if (parts.tribe !== undefined) nodes.push({ value: { type: { repr: component(`${character}::identity::Identity`) }, json: { inner: { owner: "0x" + "ab".repeat(32), tribe_id: parts.tribe } } } });
  if (parts.name !== undefined) nodes.push({ value: { type: { repr: component(`${world.packages.metadata.originalId}::metadata::Metadata`) }, json: { inner: { name: parts.name } } } });
  return { address: entityAddress(id), asMoveObject: { owner: { __typename: "Shared" }, contents: { type: { repr: `${core}::entity::Entity` }, json: { id: entityAddress(id), key: { id, tenant: "stillness" } } }, dynamicFields: { pageInfo: { hasNextPage: false }, nodes }, ...patch } };
}
it("names characters and leaves out anything that is not one", async () => {
  const calls = serve((v) => ({ multiGetObjects: v.keys.map((k: { address: string }) =>
    k.address === entityAddress("101") ? entity("101", { tribe: "98000004", name: " Reaper One " })
    : k.address === entityAddress("102") ? entity("102", { tribe: "0" })
    : k.address === entityAddress("103") ? entity("103", { name: "A structure" })
    : k.address === entityAddress("104") ? entity("104", { tribe: "7", name: "Owned" }, { owner: { __typename: "AddressOwner" } })
    : k.address === entityAddress("106") ? { address: entityAddress("106"), asMoveObject: null }
    : null) }));
  const found = await readParticipants(["101", "102", "103", "104", "105", "106", "101"], signal);
  expect([...found]).toEqual([["101", { name: "Reaper One", tribeId: 98000004 }], ["102", { name: "", tribeId: 0 }]]);
  expect(calls[0].keys.length).toBe(6);
});
it("asks for characters a few at a time and fails on an incomplete answer", async () => {
  const ids = Array.from({ length: 60 }, (_, i) => String(1000 + i));
  const calls = serve((v) => ({ multiGetObjects: v.keys.map(() => null) }));
  expect((await readParticipants(ids, signal)).size).toBe(0);
  expect(calls.map((v) => v.keys.length)).toEqual([15, 15, 15, 15]);
  serve(() => ({ multiGetObjects: [] }));
  await expect(readParticipants(["101"], signal)).rejects.toThrow();
});
it("reads tribe tickers, falling back to the tribe number", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: [{ id: 98000004, name: "Reapers", nameShort: "RPR" }, { id: 98000004, name: "Reapers (old)", nameShort: "OLD" }, { id: 5, name: "Nameless", nameShort: "" }], metadata: { total: 3, limit: 1000, offset: 0 } }) })));
  expect([...(await readTribeTags(signal))]).toEqual([[98000004, { name: "Reapers", ticker: "RPR" }], [5, { name: "Nameless", ticker: "T5" }]]);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: [{ id: 1, name: "One" }], metadata: { total: 2, limit: 1000, offset: 0 } }) })));
  await expect(readTribeTags(signal)).rejects.toThrow();
});


import { bcs } from "@mysten/sui/bcs";
import { deriveObjectID } from "@mysten/sui/utils";
import { api, core, decimal, entityAddress, read, readEntities, world } from "./current";

const killOrigin = world.packages.killmail.originalId;
const killKey = bcs.struct("KillmailKey", {
  tenant: bcs.string(),
  killmail_id: bcs.u64(),
});
export const killEvent = `${killOrigin}::record::KillmailCreated`;
/** Events per request, and the most requests one load makes before it reports itself as cut short. */
export const KILL_PAGE = 50;
export const KILL_PAGES = 40;

export type Kill = {
  /** The game's killmail number. */
  id: string;
  /** The shared killmail record on chain. */
  address: string;
  /** In-game IDs. The victim of a structure loss is not a character. */
  killer: string;
  victim: string;
  reporter: string;
  system: string;
  loss: "SHIP" | "STRUCTURE";
  /** When the kill happened, in Unix seconds: the game's own time, or the chain's when the game's is not usable. */
  time: number;
  /** When the chain recorded it. */
  recorded: string;
  digest: string;
};

function member(value: unknown): string {
  const key = value as { id?: unknown; tenant?: unknown } | null;
  const id = decimal(key?.id);
  if (key?.tenant !== "stillness" || id === "0") throw Error("Invalid killmail");
  return id;
}

/** One killmail from its creation event. Returns null for another tenant's record; throws on anything malformed. */
export function parseKill(event: unknown): Kill | null {
  const row = event as {
    timestamp?: unknown;
    contents?: { type?: { repr?: unknown }; json?: Record<string, any> };
    transaction?: { digest?: unknown };
  } | null;
  const fields = row?.contents?.json,
    recorded = row?.timestamp,
    digest = row?.transaction?.digest;
  if (
    row?.contents?.type?.repr !== killEvent ||
    typeof recorded !== "string" ||
    !Number.isFinite(Date.parse(recorded)) ||
    typeof digest !== "string" ||
    !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(digest) ||
    typeof fields?.key?.tenant !== "string"
  )
    throw Error("Invalid killmail");
  if (fields.key.tenant !== "stillness") return null;
  const id = decimal(fields.key.killmail_id),
    loss = fields.loss_type?.["@variant"],
    stated = Number(decimal(fields.kill_timestamp)),
    chain = Math.floor(Date.parse(recorded) / 1000);
  if (
    id === "0" ||
    (loss !== "SHIP" && loss !== "STRUCTURE") ||
    !(stated > 0) ||
    fields.id !==
      deriveObjectID(
        world.sharedObjects.killmailRegistry.id,
        `${killOrigin}::registry::KillmailKey`,
        killKey.serialize({ tenant: "stillness", killmail_id: id }).toBytes(),
      )
  )
    throw Error("Invalid killmail");
  return {
    id,
    address: fields.id,
    killer: member(fields.killer_id),
    victim: member(fields.victim_id),
    reporter: member(fields.reported_by_character_id),
    system: member(fields.solar_system_id),
    loss,
    // The contract only requires a non-zero number. A time after the chain recorded the
    // kill cannot be a time in seconds, so the chain's own time stands in for it.
    time: stated <= chain + 300 ? stated : chain,
    recorded,
    digest,
  };
}

export type KillFeed = {
  kills: Kill[];
  checkpoint: number;
  /** Older killmails exist on Stillness than this load covers. */
  older: boolean;
  /** The load stopped at the request limit before reaching the start of the window. */
  capped: boolean;
};

/** Stillness killmails, newest first, back to `since` (Unix seconds) or to the first one recorded when `since` is null. */
export async function readKillmails(
  signal: AbortSignal,
  since: number | null,
  progress?: (loaded: number) => void,
): Promise<KillFeed> {
  const kills = new Map<string, Kill>(),
    cursors = new Set<string>();
  let before: string | null = null,
    checkpoint = 0,
    older = false,
    capped = false;
  for (let page = 0; ; page++) {
    if (page === KILL_PAGES) {
      older = capped = true;
      break;
    }
    const data = await read(
      `query($type:String!,$before:String){chainIdentifier checkpoint{sequenceNumber query{events(last:${KILL_PAGE},before:$before,filter:{type:$type}){pageInfo{hasPreviousPage startCursor} nodes{timestamp contents{type{repr} json} transaction{digest}}}}}}`,
      { type: killEvent, before },
      signal,
    );
    const events = data.checkpoint.query?.events;
    if (
      !Array.isArray(events?.nodes) ||
      typeof events.pageInfo?.hasPreviousPage !== "boolean"
    )
      throw Error("Incomplete kill feed");
    checkpoint = Math.max(checkpoint, data.checkpoint.sequenceNumber);
    let passed = false;
    for (const event of events.nodes) {
      const kill = parseKill(event);
      if (since !== null && Date.parse(event.timestamp) < since * 1000) passed = true;
      if (!kill) continue;
      if (since !== null && kill.time < since) older = true;
      else kills.set(kill.id, kill);
    }
    progress?.(kills.size);
    if (passed) {
      older = true;
      break;
    }
    if (!events.pageInfo.hasPreviousPage) break;
    before = events.pageInfo.startCursor;
    if (!events.nodes.length || typeof before !== "string" || !before || cursors.has(before))
      throw Error("Incomplete kill feed");
    cursors.add(before);
  }
  return {
    kills: [...kills.values()].sort(
      (a, b) => b.time - a.time || (BigInt(b.id) > BigInt(a.id) ? 1 : -1),
    ),
    checkpoint,
    older,
    capped,
  };
}

export type Participant = { name: string; tribeId: number };

/**
 * Names and tribes for the in-game IDs that are Stillness characters. An ID that is not a
 * character on chain (a structure, or a character since removed) is simply absent.
 */
export async function readParticipants(ids: string[], signal: AbortSignal) {
  const found = new Map<string, Participant>(),
    unique = [...new Set(ids)],
    character = world.packages.character.originalId,
    component = (tag: string) => `${core}::component::Component<${tag}>`,
    identityType = component(`${character}::identity::Identity`),
    metadataType = component(
      `${world.packages.metadata.originalId}::metadata::Metadata`,
    );
  {
    const batch = unique,
      keys = batch.map((id) => ({ address: entityAddress(id) })),
      objects = await readEntities(keys.map((key) => key.address), signal);
    for (const [index, obj] of objects.entries()) {
      const move = obj?.asMoveObject,
        fields = move?.contents?.json,
        nodes = move?.dynamicFields?.nodes;
      if (
        obj?.address !== keys[index].address ||
        move?.contents?.type?.repr !== `${core}::entity::Entity` ||
        move.owner?.__typename !== "Shared" ||
        fields?.key?.tenant !== "stillness" ||
        String(fields.key.id) !== batch[index] ||
        !Array.isArray(nodes)
      )
        continue;
      const find = (tag: string) =>
        nodes.filter(
          (node: { value?: { type?: { repr?: string } } }) =>
            node?.value?.type?.repr === tag,
        );
      const identity = find(identityType),
        who = identity[0]?.value.json?.inner,
        name = find(metadataType)[0]?.value.json?.inner?.name;
      if (identity.length !== 1 || !/^(0|[1-9]\d{0,9})$/.test(String(who?.tribe_id)))
        continue;
      found.set(batch[index], {
        name: typeof name === "string" ? name.trim() : "",
        tribeId: Number(who.tribe_id),
      });
    }
  }
  return found;
}

/** Tribe name and ticker by tribe ID, as the World API lists them. The first listing of an ID wins. */
export async function readTribeTags(signal: AbortSignal) {
  const result = await fetch(`${api}/v2/tribes?limit=1000`, {
    signal,
    cache: "no-store",
  });
  if (!result.ok) throw Error("Tribes unavailable");
  const { data, metadata } = await result.json();
  if (
    !Array.isArray(data) ||
    metadata?.offset !== 0 ||
    data.length !== metadata.total ||
    data.some(
      (row) => !Number.isSafeInteger(row?.id) || typeof row.name !== "string",
    )
  )
    throw Error("Incomplete tribes");
  const tags = new Map<number, { name: string; ticker: string }>();
  for (const row of data)
    if (!tags.has(row.id))
      tags.set(row.id, {
        name: row.name,
        ticker:
          typeof row.nameShort === "string" && row.nameShort.trim()
            ? row.nameShort.trim()
            : `T${row.id}`,
      });
  return tags;
}


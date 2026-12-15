import { bcs } from "@mysten/sui/bcs";
import { deriveObjectID } from "@mysten/sui/utils";
import { parseProjectedPower } from "../worldV1/power";
import world from "./world.json";

export { world };
export const upstream =
  "https://github.com/evefrontier/world-contracts/blob/10a77a50d85fb1d431e4df808741034997c1a160/deployments/live/world.json";
export const chain = "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD";
export const graphql = "https://graphql.testnet.sui.io/graphql";
export const api = "https://world-api-stillness.live.pub.evefrontier.com";
export const core = world.packages.core.originalId;
const entityKey = bcs.struct("EntityKey", {
  id: bcs.u64(),
  tenant: bcs.string(),
});
const killKey = bcs.struct("KillmailKey", {
  tenant: bcs.string(),
  killmail_id: bcs.u64(),
});
const killOrigin = world.packages.killmail.originalId;
export function decimal(value: unknown): string {
  if (
    (typeof value !== "string" &&
      !(typeof value === "number" && Number.isSafeInteger(value))) ||
    !/^(0|[1-9]\d{0,19})$/.test(String(value)) ||
    BigInt(String(value)) >= 2n ** 64n
  )
    throw Error("Invalid world record");
  return String(value);
}
export function entityAddress(id: string) {
  if (decimal(id) === "0") throw Error("Invalid entity ID");
  return deriveObjectID(
    world.sharedObjects.objectRegistry.id,
    `${core}::entity_key::EntityKey`,
    entityKey.serialize({ id, tenant: "stillness" }).toBytes(),
  );
}
export async function read(
  query: string,
  variables: Record<string, unknown>,
  signal: AbortSignal,
) {
  const response = await fetch(graphql, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw Error("World unavailable");
  const { data, errors } = await response.json();
  if (
    errors?.length ||
    data?.chainIdentifier !== chain ||
    !Number.isSafeInteger(data.checkpoint?.sequenceNumber) ||
    data.checkpoint.sequenceNumber < 417847467
  )
    throw Error("World unavailable");
  return data;
}
const move =
  "address asMoveObject{owner{__typename} contents{type{repr} json}}";
export async function inspectEntity(input: string, signal: AbortSignal) {
  const address = /^0x[0-9a-f]{64}$/i.test(input)
    ? input.toLowerCase()
    : entityAddress(input);
  const data = await read(
    `query($id:SuiAddress!){chainIdentifier checkpoint{sequenceNumber query{object(address:$id){${move} asMoveObject{dynamicFields(first:50){pageInfo{hasNextPage} nodes{name{type{repr} json} value{... on MoveValue{type{repr} json}}}}}}}}}`,
    { id: address },
    signal,
  );
  const obj = data.checkpoint.query?.object;
  if (obj === null) return null;
  const content = obj?.asMoveObject?.contents,
    fields = content?.json;
  if (
    obj?.address !== address ||
    content?.type.repr !== `${core}::entity::Entity` ||
    obj.asMoveObject.owner.__typename !== "Shared" ||
    fields?.id !== address ||
    decimal(fields.version) !== "1" ||
    fields.key?.tenant !== "stillness" ||
    entityAddress(decimal(fields.key.id)) !== address
  )
    throw Error("Not a verified Stillness entity");
  const members = fields.component_ids?.contents;
  if (!Array.isArray(members)) throw Error("Incomplete components");
  const ids: string[] = members.map(decimal),
    dynamic = obj.asMoveObject.dynamicFields;
  if (
    new Set(ids).size !== ids.length ||
    dynamic?.pageInfo?.hasNextPage !== false ||
    !Array.isArray(dynamic.nodes)
  )
    throw Error("Incomplete components");
  const entries = new Map<string, string>();
  const origins = new Set(
    Object.values(world.packages).map((pkg) => pkg.originalId),
  );
  let policy:
    | { status: string; open: boolean; rules: number; manifest: string | null }
    | undefined;
  for (const row of dynamic.nodes) {
    const key = row?.name?.type?.repr,
      type = row?.value?.type?.repr,
      value = row?.value?.json;
    if (key === `${core}::entity::PolicyKey`) {
      const status = value?.status?.["@variant"];
      if (
        policy ||
        type !== `${core}::policy::Policy` ||
        decimal(value?.version) !== "1" ||
        !["Owned", "Released", "Abandoned"].includes(status) ||
        typeof value.open !== "boolean" ||
        !Array.isArray(value.rules?.contents) ||
        !(value.manifest === null || /^0x[\da-f]{64}$/.test(value.manifest))
      )
        throw Error("Incomplete policy");
      policy = {
        status,
        open: value.open,
        rules: value.rules.contents.length,
        manifest: value.manifest,
      };
    } else if (key === `${core}::entity::ComponentKey`) {
      const id = decimal(row.name.json?.pos0),
        prefix = `${core}::component::Component<`;
      if (
        entries.has(id) ||
        !ids.includes(id) ||
        typeof type !== "string" ||
        !type.startsWith(prefix) ||
        !type.endsWith(">") ||
        decimal(value?.version) !== "1"
      )
        throw Error("Incomplete component");
      const tag = type.slice(prefix.length, -1).split("::");
      entries.set(
        id,
        tag.length === 3 && origins.has(tag[0])
          ? tag[2]
          : "Extension component",
      );
    }
  }
  if (!policy || entries.size !== ids.length) throw Error("Incomplete entity");
  return {
    address,
    id: decimal(fields.key.id),
    components: ids.map((id) => ({ id, kind: entries.get(id)! })),
    policy,
    checkpoint: data.checkpoint.sequenceNumber as number,
  };
}
export async function inspectSampleAssembly(signal: AbortSignal) {
  const type = `${core}::entity::Entity`;
  const data = await read(
    `query($type:String!){chainIdentifier checkpoint{sequenceNumber query{objects(first:25,filter:{type:$type}){nodes{${move}}}}}}`,
    { type }, signal,
  );
  const nodes = data.checkpoint.query?.objects?.nodes;
  if (!Array.isArray(nodes)) throw Error("Incomplete entity sample");
  const candidates = nodes.filter((node) => {
    const object = node?.asMoveObject, fields = object?.contents?.json;
    return object?.contents?.type?.repr === type && object.owner?.__typename === "Shared" &&
      fields?.key?.tenant === "stillness" && fields.id === node.address &&
      Array.isArray(fields.component_ids?.contents) && fields.component_ids.contents.length > 2;
  });
  for (const node of candidates.slice(0, 5)) {
    const entity = await inspectEntity(node.address, signal);
    if (entity?.components.some(component => component.kind === "PowerGrid")) return entity;
  }
  return null;
}
export async function readIntel(signal: AbortSignal) {
  const tag = `${killOrigin}::record::Killmail`;
  const data = await read(
    `query($type:String!){chainIdentifier checkpoint{sequenceNumber query{objects(first:25,filter:{type:$type}){nodes{${move}} pageInfo{hasNextPage}}}}}`,
    { type: tag },
    signal,
  );
  const objects = data.checkpoint.query?.objects;
  if (
    !Array.isArray(objects?.nodes) ||
    typeof objects.pageInfo?.hasNextPage !== "boolean"
  )
    throw Error("Incomplete intel");
  const rows: { id: string; system: string; address: string }[] = [];
  for (const obj of objects.nodes) {
    const content = obj?.asMoveObject?.contents,
      fields = content?.json;
    if (
      content?.type.repr !== tag ||
      obj.asMoveObject.owner.__typename !== "Shared" ||
      fields?.id !== obj.address ||
      decimal(fields.version) !== "1"
    )
      throw Error("Invalid killmail");
    if (fields.key?.tenant !== "stillness") continue;
    const id = decimal(fields.key.killmail_id),
      system = decimal(fields.solar_system_id?.id);
    if (
      id === "0" ||
      system === "0" ||
      fields.solar_system_id.tenant !== "stillness" ||
      obj.address !==
        deriveObjectID(
          world.sharedObjects.killmailRegistry.id,
          `${killOrigin}::registry::KillmailKey`,
          killKey.serialize({ tenant: "stillness", killmail_id: id }).toBytes(),
        )
    )
      throw Error("Invalid killmail identity");
    rows.push({ id, system, address: obj.address });
  }
  return { rows, checkpoint: data.checkpoint.sequenceNumber as number };
}
export async function projectPower(address: string, signal: AbortSignal) {
  if (!/^0x[\da-f]{64}$/.test(address)) throw Error("Invalid entity address");
  const call = (pkg: string, mod: string, fn: string, inputs: number[]) => ({
    moveCall: {
      package: pkg,
      module: mod,
      function: fn,
      arguments: inputs.map((input) => ({ kind: "INPUT", input })),
    },
  });
  const tx = {
    version: 1,
    sender: "0x0",
    kind: {
      programmableTransaction: {
        inputs: [{ objectId: address }, { objectId: "0x6" }],
        commands: [
          call("0x2", "clock", "timestamp_ms", [1]),
          call(
            world.packages.power.publishedAt,
            "power_grid",
            "projected_snapshot",
            [0, 1],
          ),
        ],
      },
    },
  };
  const data = await read(
    "query($tx:JSON!){chainIdentifier checkpoint{sequenceNumber} simulateTransaction(transaction:$tx,checksEnabled:false,doGasSelection:false){effects{status} outputs{returnValues{value{type{repr} json}}}}}",
    { tx },
    signal,
  );
  const result = data.simulateTransaction,
    clock = result?.outputs?.[0]?.returnValues?.[0]?.value,
    grid = result?.outputs?.[1]?.returnValues?.[0]?.value;
  if (
    result?.effects?.status !== "SUCCESS" ||
    result.outputs?.length !== 2 ||
    clock?.type?.repr !== "u64" ||
    grid?.type?.repr !==
      `${world.packages.power.originalId}::power_grid::GridSnapshot`
  )
    throw Error("Power unavailable");
  return parseProjectedPower(grid.json, decimal(clock.json));
}
export type Rider = {
  id: string;
  address: string;
  name: string;
  tribeId: string;
  wallet: string;
  created: string;
};
/** One page of Stillness riders, newest first, with the name and tribe read from each character object. */
/**
 * The public GraphQL service allows about twenty sub-reads per request, and each object's
 * components are one of them, so entities are read a few at a time. The answer keeps the
 * order of `addresses`; an object that no longer exists is null.
 */
export const ENTITY_BATCH = 15;
export async function readEntities(addresses: string[], signal: AbortSignal) {
  const objects: any[] = [];
  for (let at = 0; at < addresses.length; at += ENTITY_BATCH) {
    const keys = addresses
      .slice(at, at + ENTITY_BATCH)
      .map((address) => ({ address }));
    const detail = await read(
      "query($keys:[ObjectKey!]!){chainIdentifier checkpoint{sequenceNumber query{multiGetObjects(keys:$keys){address asMoveObject{owner{__typename} contents{type{repr} json} dynamicFields(first:20){pageInfo{hasNextPage} nodes{value{... on MoveValue{type{repr} json}}}}}}}}}",
      { keys },
      signal,
    );
    const batch = detail.checkpoint.query?.multiGetObjects;
    if (!Array.isArray(batch) || batch.length !== keys.length)
      throw Error("Characters unavailable");
    objects.push(...batch);
  }
  return objects;
}

export async function readRiders(
  signal: AbortSignal,
  before: string | null = null,
) {
  const character = world.packages.character.originalId;
  const type = `${character}::identity::CharacterCreated`;
  const data = await read(
    "query($type:String!,$before:String){chainIdentifier checkpoint{sequenceNumber query{events(last:25,before:$before,filter:{type:$type}){pageInfo{hasPreviousPage startCursor} nodes{timestamp contents{type{repr} json}}}}}}",
    { type, before },
    signal,
  );
  const events = data.checkpoint.query?.events;
  if (
    !Array.isArray(events?.nodes) ||
    typeof events.pageInfo?.hasPreviousPage !== "boolean" ||
    (events.pageInfo.hasPreviousPage &&
      typeof events.pageInfo.startCursor !== "string")
  )
    throw Error("Characters unavailable");
  const created = new Map<string, { id: string; created: string }>();
  for (const event of events.nodes) {
    const fields = event?.contents?.json;
    if (
      event?.contents?.type?.repr !== type ||
      typeof event.timestamp !== "string" ||
      Number.isNaN(Date.parse(event.timestamp))
    )
      throw Error("Invalid character event");
    if (fields?.key?.tenant !== "stillness") continue;
    const id = decimal(fields.key.id);
    if (entityAddress(id) !== fields.character_id)
      throw Error("Invalid character identity");
    created.set(fields.character_id, { id, created: event.timestamp });
  }
  const riders: Rider[] = [];
  let removed = 0;
  if (created.size) {
    const keys = [...created.keys()].map((address) => ({ address }));
    const objects = await readEntities([...created.keys()], signal);
    const component = (tag: string) => `${core}::component::Component<${tag}>`;
    const identityType = component(`${character}::identity::Identity`);
    const metadataType = component(
      `${world.packages.metadata.originalId}::metadata::Metadata`,
    );
    for (const [index, obj] of objects.entries()) {
      // A character that was created and later deleted has an event but no current object.
      if (obj === null) {
        removed++;
        continue;
      }
      const base = obj?.address === keys[index].address ? created.get(obj.address) : undefined,
        move = obj?.asMoveObject,
        fields = move?.contents?.json,
        dynamic = move?.dynamicFields;
      if (
        !base ||
        move.contents?.type?.repr !== `${core}::entity::Entity` ||
        move.owner?.__typename !== "Shared" ||
        fields?.id !== obj.address ||
        fields.key?.tenant !== "stillness" ||
        decimal(fields.key.id) !== base.id ||
        dynamic?.pageInfo?.hasNextPage !== false ||
        !Array.isArray(dynamic.nodes)
      )
        throw Error("Invalid character record");
      const find = (tag: string) =>
        dynamic.nodes.filter(
          (node: { value?: { type?: { repr?: string } } }) =>
            node?.value?.type?.repr === tag,
        );
      const identity = find(identityType),
        metadata = find(metadataType);
      const who = identity[0]?.value.json?.inner,
        meta = metadata[0]?.value.json?.inner;
      if (
        identity.length !== 1 ||
        metadata.length > 1 ||
        typeof who?.owner !== "string" ||
        !/^0x[\da-f]{64}$/.test(who.owner) ||
        (metadata.length === 1 && typeof meta?.name !== "string")
      )
        throw Error("Invalid character record");
      riders.push({
        ...base,
        address: obj.address,
        name: meta?.name ?? "",
        tribeId: decimal(who.tribe_id),
        wallet: who.owner,
      });
    }
  }
  riders.sort((x, y) => Date.parse(y.created) - Date.parse(x.created));
  return {
    riders,
    removed,
    older: events.pageInfo.hasPreviousPage
      ? (events.pageInfo.startCursor as string)
      : null,
  };
}
/** Tribe names as the World API lists them. One tribe ID can carry more than one name. */
export async function readTribes(signal: AbortSignal) {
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
  const names = new Map<string, string[]>();
  for (const row of data) {
    const list = names.get(String(row.id)) ?? [];
    if (!list.includes(row.name)) list.push(row.name);
    names.set(String(row.id), list);
  }
  return names;
}

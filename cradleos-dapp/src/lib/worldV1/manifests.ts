import { storageObject, storageFields, storageRecord, storageId, assertStorageType } from '../storageRead';
import { STILLNESS_V1, requireV1, uint } from './deployment';

/** Membership is not permission: callers must separately evaluate the entity's action policy. */
export async function readManifest(id: string, deployment = STILLNESS_V1) {
  const d = requireV1(deployment), before = await storageObject(id);
  assertStorageType(before, `${d.coreOrigin}::manifest::Manifest`);
  if (before.owner.kind !== 3 || uint(before.fields.version) !== 1n) throw Error('Manifest unavailable.');
  const table = storageRecord(before.fields.characters), size = uint(table.size);
  if (size > 1000n) throw Error('Manifest size unsupported.');
  const rows = await storageFields(storageId(table.id), 'bool');
  if (BigInt(rows.length) !== size || rows.some(r => r.fields.value !== true)) throw Error('Manifest roster incomplete.');
  const characters = rows.map(r => storageId(r.fields.name));
  if (new Set(characters).size !== characters.length) throw Error('Duplicate manifest member.');
  const after = await storageObject(id);
  if (before.version !== after.version) throw Error('Manifest changed. Refresh.');
  return { id: before.id, name: String(before.fields.name), capId: storageId(before.fields.cap_id),
    rosterVersion: uint(before.fields.roster_version), characters, permission: 'Unverified' as const };
}
export function validateRosterEdit(current: string[], add: string[], remove: string[]) {
  const members = new Set(current.map(storageId)), additions = add.map(storageId), removals = remove.map(storageId);
  if (members.size !== current.length || new Set(additions).size !== add.length || new Set(removals).size !== remove.length ||
    additions.some(id => members.has(id) || removals.includes(id)) || removals.some(id => !members.has(id))) throw Error('Invalid manifest edit.');
  if (members.size - removals.length + additions.length > 1000) throw Error('Manifest limit: 1000 characters.');
  return { add: additions, remove: removals };
}

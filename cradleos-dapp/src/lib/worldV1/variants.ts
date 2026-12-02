import { bcs } from '@mysten/sui/bcs';
import { deriveObjectID } from '@mysten/sui/utils';
import { storageObject, storageId, assertStorageType, storageRecord, type StorageObject } from '../storageRead';
import { STILLNESS_V1, requireV1, uint, type V1Deployment } from './deployment';
export type VariantKey = { tenant: string; type_id: string; variant_id: string };
const Key = bcs.struct('VariantKey', { tenant: bcs.string(), type_id: bcs.u64(), variant_id: bcs.u64() });
export function variantIdentity(key: VariantKey): string {
  if (!key.tenant || new TextEncoder().encode(key.tenant).length > 64 || uint(key.type_id) === 0n) throw Error('Invalid variant key.');
  uint(key.variant_id); return JSON.stringify([key.tenant, key.type_id, key.variant_id]);
}
export function variantAddress(key: VariantKey, d: V1Deployment): string {
  variantIdentity(key);
  return deriveObjectID(storageId(d.variantRegistry), `${d.variantOrigin}::variant::VariantKey`, Key.serialize(key).toBytes());
}
export function parseVariant(o: StorageObject, key: VariantKey, d: V1Deployment) {
  const expected = variantAddress(key, d);
  assertStorageType(o, `${d.variantOrigin}::variant::Variant`);
  const f = o.fields;
  if (o.id !== expected || o.owner.kind !== 4 || key.tenant !== d.tenant || variantIdentity(f.key) !== variantIdentity(key)) throw Error('Variant identity unverified.');
  const decimals = Number(uint(f.decimals, 8)); if (![0, 9].includes(decimals)) throw Error('Unknown quantity units.');
  const unitVolume = uint(f.unit_volume); if (!unitVolume) throw Error('Invalid variant volume.');
  const entries = storageRecord(f.values).contents;
  if (!Array.isArray(entries) || (key.variant_id === '0' && entries.length)) throw Error('Variant properties unavailable.');
  let previous = -1n;
  const properties = entries.map(entry => {
    const id = uint(entry.key, 32), v = storageRecord(entry.value), magnitude = uint(v.magnitude, 128);
    if (id <= previous || typeof v.negative !== 'boolean' || (v.negative && !magnitude)) throw Error('Invalid variant property.');
    previous = id; return { id: id.toString(), nanos: v.negative ? -magnitude : magnitude };
  });
  return { id: o.id, key, decimals, unitVolume, properties };
}
export async function readVariant(key: VariantKey, deployment = STILLNESS_V1) {
  const d = requireV1(deployment);
  const registry = await storageObject(d.variantRegistry);
  assertStorageType(registry, `${d.variantOrigin}::variant::VariantRegistry`);
  if (uint(registry.fields.version) !== 1n || registry.owner.kind !== 3) throw Error('Variant registry unavailable.');
  return parseVariant(await storageObject(variantAddress(key, d)), key, d);
}
export function stackVolume(quantity: bigint, unitVolume: bigint, decimals: number): bigint {
  uint(quantity.toString()); uint(unitVolume.toString());
  if (![0, 9].includes(decimals) || unitVolume === 0n) throw Error('Invalid quantity units.');
  const scale = 10n ** BigInt(decimals), result = (quantity * unitVolume + scale - 1n) / scale;
  return uint(result.toString());
}
export function validateMovedMass(quantity: bigint, total: bigint) {
  uint(quantity.toString()); uint(total.toString());
  if (quantity > total || quantity < 10000000n || quantity % 100000n || (total !== quantity && total - quantity < 10000000n)) throw Error('Invalid mass transfer.');
}

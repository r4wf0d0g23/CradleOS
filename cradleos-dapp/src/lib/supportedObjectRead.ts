import { fromBase64 } from '@mysten/sui/utils';
import { storageObjects, storageOwned, type StorageObject } from './storageRead';

/** Compatibility view for the assembly-era consumers. New readers use flat JSON directly. */
export function legacyFields(json: Record<string, unknown>): Record<string, unknown> {
  function value(v: unknown, key = ''): unknown {
    if (key === 'location_hash' && typeof v === 'string') return Array.from(fromBase64(v));
    if (key === 'id' && typeof v === 'string' && /^0x[0-9a-f]+$/i.test(v)) return { id: v };
    if (Array.isArray(v)) return v.map(x => value(x));
    if (!v || typeof v !== 'object') return v;
    const source = v as Record<string, unknown>;
    const fields = Object.fromEntries(Object.entries(source).filter(([k]) => k !== '@variant').map(([k, x]) => [k, value(x, k)]));
    // Flat aliases preserve consumers which already accept both representations.
    return { ...fields, fields, ...(typeof source['@variant'] === 'string' ? { variant: source['@variant'] } : {}) };
  }
  return Object.fromEntries(Object.entries(json).map(([k, v]) => [k, value(v, k)]));
}
export function legacyObject(o: StorageObject): Record<string, unknown> {
  const owner = o.owner;
  const _owner = owner.kind === 1 ? { AddressOwner: owner.address }
    : owner.kind === 2 ? { ObjectOwner: owner.address }
    : owner.kind === 3 ? { Shared: { initial_shared_version: owner.version?.toString() } }
    : owner.kind === 4 ? 'Immutable' : undefined;
  if (_owner === undefined) throw Error('Object owner unavailable. Retry.');
  return { ...legacyFields(o.fields), _type: o.type, _owner };
}
export async function readLegacyObjects(ids: string[]): Promise<Map<string, Record<string, unknown>>> {
  const objects = await storageObjects(ids);
  return new Map(ids.map((id, i) => [id, objects[i] ? legacyObject(objects[i]!) : { _deleted: true }]));
}
export async function readLegacyObject(id: string): Promise<Record<string, unknown>> {
  return (await readLegacyObjects([id])).get(id)!;
}
export async function readLegacyOwned(owner: string, type: string, maxTotal: number) {
  const rows = await storageOwned(owner, type);
  if (rows.length > maxTotal) throw Error('Owned object display limit exceeded; list incomplete');
  return rows.map(o => ({ objectId: o.id, fields: legacyFields(o.fields) }));
}

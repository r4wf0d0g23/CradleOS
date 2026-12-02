import { TRIBE_VAULT_TYPE } from '../constants';
import { bcs } from '@mysten/sui/bcs';
import { deriveDynamicFieldID } from '@mysten/sui/utils';
import { storageClient, storageId, storageObject, storageObjects, storageOwned, storageUint, assertStorageType, assertStorageOwner } from './storageRead';
async function readVaultTable(vaultId: string, tableId: string, field: 'balances' | 'registered_infra') {
  const vault = await storageObject(vaultId); assertStorageType(vault, TRIBE_VAULT_TYPE);
  const value = vault.fields[field];
  if (!value || storageId(value.id) !== storageId(tableId)) throw Error('Vault table unavailable.');
  return { id:storageId(tableId), size:storageUint(value.size), vault };
}
export async function readAddressBalance(tableId: string, member: string, vaultId: string): Promise<number> {
  const table = await readVaultTable(vaultId,tableId,'balances');
  const name = storageId(member), id = deriveDynamicFieldID(table.id,'address',bcs.Address.serialize(name).toBytes());
  const [field] = await storageObjects([id]);
  const after = await storageObject(vaultId);
  if (after.version !== table.vault.version) throw Error('Balance changed. Refresh.');
  if (!field) return 0; // Proven containing vault/table, typed NOT_FOUND for this exact key.
  assertStorageOwner(field, table.id, true); assertStorageType(field,'0x2::dynamic_field::Field<address,u64>');
  if (storageId(field.fields.name) !== name) throw Error('Balance unavailable.');
  return storageUint(field.fields.value);
}
export async function readRegisteredAddresses(tableId: string, vaultId: string): Promise<Set<string>> {
  const table = await readVaultTable(vaultId,tableId,'registered_infra');
  const size = table.size, ids = new Set<string>(), cursors = new Set<string>();
  let pageToken: Uint8Array | undefined;
  for (let page = 0; page < 100; page++) {
    const r = await storageClient.stateService.listDynamicFields({ parent: table.id, pageSize:100, pageToken,
      readMask:{paths:['field_id','parent']} },{timeout:15000}).response;
    if (!Array.isArray(r.dynamicFields)) throw Error('Infrastructure unavailable.');
    const fields = await storageObjects(r.dynamicFields.map(f => storageId(f.fieldId)));
    for (const field of fields) {
      if (!field) throw Error('Infrastructure changed. Refresh.');
      assertStorageOwner(field,table.id,true); assertStorageType(field,'0x2::dynamic_field::Field<address,u64>');
      const name = storageId(field.fields.name);
      if (field.id !== deriveDynamicFieldID(table.id,'address',bcs.Address.serialize(name).toBytes()) || ids.has(name)) throw Error('Infrastructure response invalid.');
      storageUint(field.fields.value); ids.add(name);
    }
    if (!r.nextPageToken?.length) {
      const after = await storageObject(vaultId);
      if (after.version !== table.vault.version || ids.size !== size) throw Error('Infrastructure changed. Refresh.');
      return ids;
    }
    const cursor = Array.from(r.nextPageToken).join(','); if (cursors.has(cursor)) throw Error('Infrastructure list incomplete.');
    cursors.add(cursor); pageToken = r.nextPageToken;
  }
  throw Error('Infrastructure list incomplete.');
}
export async function readCoinHoldings(owner: string, coinType: string) {
  const coins = await storageOwned(owner,`0x2::coin::Coin<${coinType}>`);
  const rows = coins.map(c => ({ id:c.id, balance:BigInt(String(c.fields.balance)) }));
  if (rows.some(c => c.balance < 0n || c.balance >= 1n<<64n)) throw Error('Balance unavailable.');
  rows.sort((a,b) => a.balance === b.balance ? a.id.localeCompare(b.id) : a.balance > b.balance ? -1 : 1);
  const raw = rows.reduce((sum,c) => sum+c.balance,0n);
  if (raw > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('Balance exceeds supported display precision.');
  return { balance:Number(raw), balanceRaw:raw.toString(), coinId:rows[0]?.id ?? null, allCoinIds:rows.map(c=>c.id) };
}

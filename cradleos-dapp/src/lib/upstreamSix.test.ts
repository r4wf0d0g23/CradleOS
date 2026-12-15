import { expect, it, vi } from 'vitest';
import { Transaction } from '@mysten/sui/transactions';
import { legacyFields, legacyObject } from './supportedObjectRead';
import { vaultCapabilities, assertAssemblySponsorship } from './walletCapabilities';
import { reviewedTransaction, confirmedDigest } from './transactionOutcome';
import { rpcResponseFailure, isLegacyRpcTarget } from './rpcCircuitBreaker';
import { requireV1, uint, fixed } from './worldV1/deployment';
import { variantIdentity, parseVariant, variantAddress, stackVolume, validateMovedMass, readVariant } from './worldV1/variants';
import { validateRosterEdit, readManifest } from './worldV1/manifests';
import { parseProjectedPower } from './worldV1/power';
const id = (n: number) => `0x${n.toString(16).padStart(64,'0')}`;
const digest = '11111111111111111111111111111111';
const features = (version = '1.0.0', build?: string) => ({ 'evefrontier:sponsoredTransaction': { version, signSponsoredTransaction: vi.fn() }, ...(build ? { 'evefrontier:vaultVersion': { vaultVersion: build } } : {}) });
it('preserves nested assembly fields, table UID, enums and flat aliases', () => {
 const f = legacyFields({ id:id(1), status:{status:{'@variant':'ONLINE'}}, balances:{id:id(2),size:'9'}, fuel:{quantity:'9007199254740993'} }) as any;
 expect(f.status.fields.status.variant).toBe('ONLINE'); expect(f.balances.fields.id.id).toBe(id(2));
 expect(f.fuel.fields.quantity).toBe('9007199254740993'); expect(f.fuel.quantity).toBe('9007199254740993');
});
it.each([[1,{AddressOwner:id(2)}],[2,{ObjectOwner:id(2)}],[3,{Shared:{initial_shared_version:'123'}}],[4,'Immutable']])('preserves owner kind %s', (kind, owner) => {
 const o = legacyObject({id:id(1),type:'0x2::x::X',version:'4',owner:{kind:kind as number,address:id(2),version:123n},fields:{id:id(1)}});
 expect(o._owner).toEqual(owner);
});
it('reports semantic RPC errors on HTTP200; cannot redirect unrelated hosts', async () => {
 for (const value of [{error:{code:-32601}}, {}, [], [{result:1},{error:{code:1}}]]) expect(await rpcResponseFailure(new Response(JSON.stringify(value)))).not.toBeNull();
 expect(await rpcResponseFailure(new Response('{'))).not.toBeNull();
 expect(await rpcResponseFailure(new Response(JSON.stringify({result:[]})))).toBeNull();
 expect(isLegacyRpcTarget('https://keeper.reapers.shop/sui?nocache=1')).toBe(true);
 expect(isLegacyRpcTarget('https://keeper.reapers.shop/sui-other')).toBe(false);
});
it('classifies sponsorship from callable protocol and build, never feature presence alone', () => {
 expect(vaultCapabilities(features()).protocol).toBe('assembly');
 for (const f of [features('1.0.1'), features('1.0.0','0.1.1'), features('1.0.2'), features('1.0.0','unknown'), {}]) expect(()=>assertAssemblySponsorship(f,'testnet','stillness')).toThrow();
 expect(()=>assertAssemblySponsorship(features(),'mainnet','stillness')).toThrow();
 expect(()=>assertAssemblySponsorship(features(),'testnet','test')).toThrow();
 expect(()=>assertAssemblySponsorship(features(),'testnet','stillness')).not.toThrow();
});
it('normalizes a separate transaction, checks sender and rejects noncurrent packages', () => {
 const tx = new Transaction(); tx.transferObjects([tx.object(id(3))],tx.pure.address(id(4)));
 const cloned = reviewedTransaction(tx,id(1)); expect(cloned.getData().sender).toBe(id(1)); expect(tx.getData().sender).toBeNull();
 tx.setSender(id(2)); expect(()=>reviewedTransaction(tx,id(1))).toThrow(/sender/);
 const wrong = new Transaction(); wrong.moveCall({target:`${id(99)}::x::x`}); expect(()=>reviewedTransaction(wrong,id(1))).toThrow();
});
it('requires an authentic digest plus explicit successful outcome', () => {
 for (const r of [null,{},{$kind:'FailedTransaction'},{$kind:'Transaction',Transaction:{digest}},{$kind:'Transaction',Transaction:{digest:'success',status:{success:true}}}]) expect(()=>confirmedDigest(r)).toThrow();
 expect(confirmedDigest({$kind:'Transaction',Transaction:{digest,status:{success:true}}})).toBe(digest);
});
it('rejects modular reads when a deployment is explicitly unavailable', async () => {
 expect(()=>requireV1(null)).toThrow();
 await expect(readVariant({tenant:'stillness',type_id:'1',variant_id:'2'},null)).rejects.toThrow(/unavailable/);
 await expect(readManifest(id(1),null)).rejects.toThrow(/unavailable/);
});
it('retains exact integers and rejects floats and overflow', () => {
 expect(uint('18446744073709551615')).toBe(18446744073709551615n);
 for (const x of ['18446744073709551616',-1,1.1,Number.MAX_SAFE_INTEGER+1,'1e9']) expect(()=>uint(x)).toThrow();
 expect(fixed(-17940000000n)).toBe('-17.94'); expect(fixed(0n)).toBe('0');
});
it('separates variants and checks immutable derived identity and signed values', () => {
 const d = {tenant:'stillness',chain:'sui:testnet' as const,coreOrigin:id(2),variantOrigin:id(3),variantRegistry:id(4),powerOrigin:id(5),powerTarget:id(5)};
 const key = {tenant:'stillness',type_id:'7',variant_id:'8'};
 expect(variantIdentity(key)).not.toBe(variantIdentity({...key,variant_id:'9'}));
 const o = {id:variantAddress(key,d),type:`${d.variantOrigin}::variant::Variant`,version:'1',owner:{kind:4},fields:{key,decimals:9,unit_volume:'123',values:{contents:[{key:1,value:{magnitude:'17940000000',negative:true}}]}}};
 expect(parseVariant(o,key,d).properties[0].nanos).toBe(-17940000000n);
 expect(()=>parseVariant({...o,owner:{kind:3}},key,d)).toThrow();
 expect(()=>parseVariant(o,{...key,tenant:'test'},d)).toThrow();
 o.fields.values.contents[0].value.magnitude='0'; expect(()=>parseVariant(o,key,d)).toThrow();
});
it('uses upward rounded volume and exact mass rules without merging grades', () => {
 expect(stackVolume(10000001n,123n,9)).toBe(2n);
 expect(stackVolume(2n,123n,0)).toBe(246n);
 expect(()=>stackVolume(18446744073709551615n,2n,0)).toThrow();
 expect(()=>validateMovedMass(10000000n,20000000n)).not.toThrow();
 for (const [q,t] of [[1n,20000000n],[10000001n,30000000n],[10000000n,10000001n],[30000000n,20000000n]]) expect(()=>validateMovedMass(q,t)).toThrow();
});
it('validates shared roster edit capacity, duplicates and exact membership', () => {
 expect(validateRosterEdit([id(1)],[id(2)],[id(1)])).toEqual({add:[id(2)],remove:[id(1)]});
 expect(()=>validateRosterEdit([id(1)],[id(1)],[])).toThrow();
 expect(()=>validateRosterEdit([id(1)],[],[id(2)])).toThrow();
 expect(()=>validateRosterEdit(Array.from({length:1000},(_,i)=>id(i+1)),[id(1001)],[])).toThrow();
});
it('projects fuel at one clock; stashed reserves never feed active pools', () => {
 const map = (contents: unknown[] = []) => ({contents});
 const s = {on:true,capacity_mw:'100',used_mw:'50',pools:map([{key:'1',value:{fuel:{quantity:'25'},burn_rate:'2',run_out_ms:'2000'}}]),stashed:map([{key:'7',value:{quantity:'1000'}}]),modules:map([{key:'3',value:{status:{'@variant':'NoFuel'}}}]),generators:map(),bays:map()};
 const p=parseProjectedPower(s,'1000'); expect(p.pools[0].quantity).toBe(25n); expect(p.pools[0].remainingMs).toBe(1000n); expect(p.stashed[0].quantity).toBe(1000n);
 expect(()=>parseProjectedPower({...s,capacity_mw:'49'},'1000')).toThrow();
 expect(()=>parseProjectedPower({...s,pools:null},'1000')).toThrow();
});

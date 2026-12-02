import { expect, it, vi } from 'vitest';
import { Transaction } from '@mysten/sui/transactions';
import { CurrentAccountSigner } from './cycleSigner';
import { fromBase64, toBase64 } from '@mysten/sui/utils';
const id = (n:number) => '0x'+n.toString(16).padStart(64,'0');
const digest='11111111111111111111111111111111';
function tx() { const t=new Transaction();t.setSender(id(1));t.setGasBudget(1000000);t.setGasPrice(1000);t.setGasPayment([{objectId:id(2),version:'1',digest}]); t.transferObjects([t.objectRef({objectId:id(3),version:'1',digest})],t.pure.address(id(4))); return t; }
function kit() {
 const state={account:{address:id(1)},network:'testnet'};
 const k={stores:{$connection:{get:()=>({account:state.account})},$currentNetwork:{get:()=>state.network},$currentClient:{get:()=>({})}},
 signTransaction:vi.fn(async ({transaction}:{transaction:string})=>({bytes:transaction,signature:'test'})),
 signAndExecuteTransaction:vi.fn(async ({transaction}:{transaction:Transaction})=>({$kind:'Transaction',Transaction:{digest:await transaction.getDigest(),status:{success:true},bcs:await transaction.build()}}))};
 return {k,state,signer:new CurrentAccountSigner(k as any)};
}
it('signs a frozen byte snapshot despite caller mutation, checks returned bytes',async()=>{
 const {k,signer}=kit(), bytes=await tx().build(), expected=bytes.slice();
 k.signTransaction.mockImplementationOnce(async ({transaction})=>{bytes.fill(0);return {bytes:transaction,signature:'test'};});
 expect(fromBase64((await signer.signTransaction(bytes)).bytes)).toEqual(expected);
 k.signTransaction.mockResolvedValueOnce({bytes:toBase64(new Uint8Array([1])),signature:'test'});
 await expect(signer.signTransaction(expected)).rejects.toThrow(/differs/);
});
it('binds execution result to exact reviewed bytes and digest',async()=>{
 const {k,signer}=kit(); expect((await signer.signAndExecuteTransaction({transaction:tx()})).$kind).toBe('Transaction');
 k.signAndExecuteTransaction.mockResolvedValueOnce({$kind:'Transaction',Transaction:{digest,status:{success:true},bcs:new Uint8Array([1])}});
 await expect(signer.signAndExecuteTransaction({transaction:tx()})).rejects.toThrow(/differs/);
 expect(k.signAndExecuteTransaction).toHaveBeenCalledTimes(2);
});
it('rejects account/network change after submission without retry',async()=>{
 const {k,state,signer}=kit(); k.signAndExecuteTransaction.mockImplementationOnce(async({transaction})=>{state.account={address:id(8)};return {$kind:'Transaction',Transaction:{digest:await transaction.getDigest(),status:{success:true},bcs:await transaction.build()}};});
 await expect(signer.signAndExecuteTransaction({transaction:tx()})).rejects.toThrow(/Wallet changed/);expect(k.signAndExecuteTransaction).toHaveBeenCalledTimes(1);
 state.network='mainnet'; await expect(signer.signAndExecuteTransaction({transaction:tx()})).rejects.toThrow(/testnet/);expect(k.signAndExecuteTransaction).toHaveBeenCalledTimes(1);
});
it('does not submit rejected package or mismatched sender',async()=>{
 const {k,signer}=kit();const t=tx();t.setSender(id(8));await expect(signer.signAndExecuteTransaction({transaction:t})).rejects.toThrow(/sender/);expect(k.signAndExecuteTransaction).not.toHaveBeenCalled();
});

import { TRIBE_VAULT_TYPE } from '../constants';
import { normalizeStructTag } from '@mysten/sui/utils';
import { beforeEach, expect, it, vi } from 'vitest';
import { readCoinHoldings, readAddressBalance } from './accountRead';
import { storageOwned, storageObject, storageObjects } from './storageRead';
vi.mock('./storageRead',async original=>({...await original<object>(),storageOwned:vi.fn(),storageObject:vi.fn(),storageObjects:vi.fn()}));
const id=(n:number)=>'0x'+n.toString(16).padStart(64,'0');
beforeEach(()=>vi.resetAllMocks());
it('totals every validated coin, selects largest, and preserves empty versus failure',async()=>{
 vi.mocked(storageOwned).mockResolvedValue(Array.from({length:120},(_,i)=>({id:id(i+1),fields:{balance:String(i+1)}})) as any);
 const r=await readCoinHoldings(id(999),'0x2::sui::SUI');expect(r.allCoinIds).toHaveLength(120);expect(r.balance).toBe(7260);expect(r.coinId).toBe(id(120));
 vi.mocked(storageOwned).mockResolvedValue([]);expect((await readCoinHoldings(id(999),'0x2::sui::SUI')).balance).toBe(0);
 vi.mocked(storageOwned).mockRejectedValue(Error('unavailable'));await expect(readCoinHoldings(id(999),'0x2::sui::SUI')).rejects.toThrow();
});
it('never rounds an unsafe balance into a spendable display value',async()=>{
 vi.mocked(storageOwned).mockResolvedValue([{id:id(1),fields:{balance:'9007199254740993'}}] as any);
 await expect(readCoinHoldings(id(999),'0x2::sui::SUI')).rejects.toThrow(/precision/);
});
it('only absent membership in an existing validated balance table becomes zero',async()=>{
 vi.mocked(storageObject).mockResolvedValue({id:id(1),type:normalizeStructTag(TRIBE_VAULT_TYPE),version:'1',fields:{balances:{id:id(1),size:'0'}}} as any);
 vi.mocked(storageObjects).mockResolvedValue([null]);expect(await readAddressBalance(id(1),id(2),id(3))).toBe(0);
 vi.mocked(storageObjects).mockRejectedValue(Error('unavailable'));await expect(readAddressBalance(id(1),id(2),id(3))).rejects.toThrow();
 vi.mocked(storageObject).mockRejectedValue(Error('missing table'));await expect(readAddressBalance(id(1),id(2),id(3))).rejects.toThrow();
});

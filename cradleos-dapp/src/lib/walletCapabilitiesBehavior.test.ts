import {beforeEach,expect,it,vi} from 'vitest';
import {Assemblies, SponsoredTransactionActions} from '@evefrontier/dapp-kit';
import { useCompatibleSponsoredTransaction } from './walletCapabilities';
const mocks=vi.hoisted(()=>({kit:null as any,features:{} as Record<string,unknown>}));
vi.mock('@mysten/dapp-kit-react',async original=>({...await original<object>(),useDAppKit:()=>mocks.kit}));
vi.mock('@tanstack/react-query',async original=>({...await original<object>(),useMutation:(options:any)=>options}));
vi.mock('@wallet-standard/ui',async original=>({...await original<object>(),getWalletFeature:(_wallet:any,name:string)=>mocks.features[name]}));
const input={txAction:SponsoredTransactionActions.LINK_SMART_GATE,assembly:{item_id:10000001,type:Assemblies.SmartGate} as any,tenant:'stillness'};
const digest='11111111111111111111111111111111';
let account:any,wallet:any,send:ReturnType<typeof vi.fn>;
beforeEach(()=>{
 account={address:'0x1'};wallet={features:['evefrontier:sponsoredTransaction']};send=vi.fn().mockResolvedValue({digest});
 mocks.features={'evefrontier:sponsoredTransaction':{version:'1.0.0',signSponsoredTransaction:send}};
 mocks.kit={stores:{$connection:{get:()=>({account,wallet})},$currentNetwork:{get:()=> 'testnet'}}};
});
it('invokes exact selected feature once with bounded legacy payload',async()=>{
 const mutation=useCompatibleSponsoredTransaction() as any;expect(mutation.retry).toBe(false);
 await mutation.mutationFn(input);expect(send).toHaveBeenCalledExactlyOnceWith({txAction:'link-smart-gate',assembly:10000001,assemblyType:'gates',tenant:'stillness'});
});
it('never repeats rejection or 502/timeout submissions',async()=>{
 send.mockRejectedValue(Error('502 Bad Gateway'));await expect((useCompatibleSponsoredTransaction() as any).mutationFn(input)).rejects.toThrow('502');expect(send).toHaveBeenCalledTimes(1);
});
it('rejects modern entity wallets before opening signing',async()=>{
 (mocks.features['evefrontier:sponsoredTransaction'] as any).version='1.0.1';await expect((useCompatibleSponsoredTransaction() as any).mutationFn(input)).rejects.toThrow(/unavailable/);expect(send).not.toHaveBeenCalled();
});
it('never accepts missing digest or applies a result to a changed wallet',async()=>{
 send.mockResolvedValueOnce({});await expect((useCompatibleSponsoredTransaction() as any).mutationFn(input)).rejects.toThrow(/unverified/);
 send.mockImplementationOnce(async()=>{account={address:'0x2'};return{digest};});await expect((useCompatibleSponsoredTransaction() as any).mutationFn(input)).rejects.toThrow(/Wallet changed/);expect(send).toHaveBeenCalledTimes(2);
});

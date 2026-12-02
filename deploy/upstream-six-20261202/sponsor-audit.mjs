// Independent execution of the hook mutation body. React/runtime plumbing mocked;
// source is bundled unchanged. This is not a real wallet/browser test.
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
const require=createRequire(new URL('../../cradleos-dapp/package.json',import.meta.url));
const {build}=require('esbuild');
const stub={
'@wallet-standard/ui':'export const getWalletFeature=(wallet,name)=>globalThis.__audit.features[name];',
'@evefrontier/dapp-kit':`export const Assemblies={SmartGate:'SmartGate'}; export const SponsoredTransactionActions={LINK_SMART_GATE:'link-smart-gate',UNLINK_SMART_GATE:'unlink-smart-gate'};`,
'@tanstack/react-query':'export const useMutation=(options)=>options;',
'@mysten/dapp-kit-react':'export const useDAppKit=()=>globalThis.__audit.kit;',
};
const out=await build({entryPoints:[new URL('../../cradleos-dapp/src/lib/walletCapabilities.ts',import.meta.url).pathname],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'audit-runtime',setup(b){b.onResolve({filter:/.*/},a=>{if(a.path in stub)return {path:a.path,namespace:'stub'}; if(a.path==='../constants')return {path:'constants',namespace:'stub'};});b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:a.path==='constants'?`export const SERVER_ENV='stillness';`:stub[a.path]}));}}]});
const code=out.outputFiles[0].text;
const {useCompatibleSponsoredTransaction}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const digest='11111111111111111111111111111111';
const results=[];
for(const scenario of ['success','502','changedAccount','entityProtocol','wrongTenant']){
 let calls=0;
 const account={address:'0x1'},wallet={features:['evefrontier:sponsoredTransaction']},state={account,wallet};
 globalThis.__audit={features:{'evefrontier:sponsoredTransaction':{version:scenario==='entityProtocol'?'1.0.1':'1.0.0',signSponsoredTransaction:async payload=>{calls++; if(scenario==='502')throw Error('502 Bad Gateway'); if(scenario==='changedAccount')state.account={address:'0x2'}; return {digest};}}},kit:{stores:{$connection:{get:()=>state},$currentNetwork:{get:()=>'testnet'}}}};
 const mutation=useCompatibleSponsoredTransaction(); let outcome='success';
 try {await mutation.mutationFn({txAction:'link-smart-gate',assembly:{item_id:123,type:'SmartGate'},account:'0x1',tenant:scenario==='wrongTenant'?'utopia':'stillness'});} catch(e){outcome=e.message;}
 const expectedCalls=['entityProtocol','wrongTenant'].includes(scenario)?0:1;
 const pass=mutation.retry===false&&calls===expectedCalls&&(scenario==='success'?outcome==='success':outcome!=='success');
 results.push({scenario,calls,retry:mutation.retry,outcome,pass});
}
const receipt={at:new Date().toISOString(),scope:'source hook mutation body; UI plumbing mocks, no real wallet or transaction',results};
await fs.writeFile(new URL('./sponsor-audit.json',import.meta.url),JSON.stringify(receipt,null,2));
console.log(JSON.stringify(receipt,null,2));if(results.some(r=>!r.pass))process.exitCode=1;

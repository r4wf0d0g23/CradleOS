import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
const app = '/home/rawdata/.openclaw-captain/workspace/worktrees/cradleos-cycle7-20261002/cradleos-dapp/';
const require = createRequire(app + 'package.json');
const { SuiGrpcClient, GrpcTypes } = require('@mysten/sui/grpc');
const client = new SuiGrpcClient({network:'testnet',baseUrl:'https://fullnode.testnet.sui.io:443'});
const read = async (url, body) => { try { const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)}); return {http:r.status,body:await r.json()}; } catch(e) { return {error:String(e)}; } };
const names=['core','variant','inventory','power','creation'].map(p=>'@evefrontier/world-'+p);
const result = {at:new Date().toISOString(), scope:'public read-only, no simulation/signing',mvr:await read('https://testnet.mvr.mystenlabs.com/v1/resolution/bulk',{names:[...names,...names.map(n=>n+'-test')]})};
try { const info=await client.ledgerService.getServiceInfo({}, {timeout:15000}).response; result.serviceInfo=GrpcTypes.GetServiceInfoResponse.toJson(info); } catch(e) {result.serviceInfo={error:String(e)}}
const world='0x7be18d6294e533bedd9a5d70a96ce8d9d4b87a7c74188ba65d3fe966bbed9d92';
result.currentPackage=await read('https://graphql.testnet.sui.io/graphql',{query:'query($id:SuiAddress!){object(address:$id){address version asMovePackage{typeOrigins{module struct definingId}}}}',variables:{id:world}});
result.currentSamples=await read('https://graphql.testnet.sui.io/graphql',{query:'query($storage:String!,$node:String!){storage:objects(filter:{type:$storage},first:1){nodes{address version asMoveObject{contents{type{repr} json}}}} power:objects(filter:{type:$node},first:1){nodes{address version asMoveObject{contents{type{repr} json}}}}}',variables:{storage:world+'::storage_unit::StorageUnit',node:world+'::network_node::NetworkNode'}});
try { const res=await client.ledgerService.batchGetObjects({requests:[{objectId:'0x6'},{objectId:'0x1ac7751ee708fe2a0e42917e8d9a18b032170c946d4b7882c74eed2533d8a7c5'}],readMask:{paths:['object_id','object_type','version','json']}},{timeout:20000}).response;result.grpcControl=GrpcTypes.BatchGetObjectsResponse.toJson(res);} catch(e){result.grpcControl={error:String(e)}}
await fs.writeFile(new URL('./capability-audit-probe.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({at:result.at,mvr:result.mvr,serviceInfo:result.serviceInfo,readResultsSaved:true},null,2));

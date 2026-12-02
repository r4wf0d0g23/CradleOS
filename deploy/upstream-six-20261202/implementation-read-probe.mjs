import fs from 'node:fs/promises';
const query='query($vault:String!,$treasury:String!,$corp:String!){vault:objects(filter:{type:$vault},first:1){nodes{address version asMoveObject{contents{type{repr} json}}}} treasury:objects(filter:{type:$treasury},first:1){nodes{address version asMoveObject{contents{type{repr} json}}}} corp:objects(filter:{type:$corp},first:1){nodes{address version asMoveObject{contents{type{repr} json}}}}}';
const pkg='0x2581b5d820e604306efa2604970387055e20830f9e3b424b7fed3f78e68361a6';
const r=await fetch('https://graphql.testnet.sui.io/graphql',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query,variables:{vault:pkg+'::tribe_vault::TribeVault',treasury:pkg+'::treasury::Treasury',corp:pkg+'::corp::Corp'}}),signal:AbortSignal.timeout(15000)});
const result={at:new Date().toISOString(),http:r.status,body:await r.json()};
await fs.writeFile(new URL('./implementation-read-probe.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));

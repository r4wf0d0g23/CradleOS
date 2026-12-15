import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const sha = '10a77a50d85fb1d431e4df808741034997c1a160';
const url = `https://raw.githubusercontent.com/evefrontier/world-contracts/${sha}/deployments/live/world.json`;
async function request(url, body) {
  const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  assert.ok(response.ok, `${url}: ${response.status}`);
  return response;
}
const local = await readFile(new URL('../../cradleos-dapp/src/lib/sigils/world.json', import.meta.url));
assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()), local);
const world = JSON.parse(local), packages = Object.entries(world.packages), shared = Object.entries(world.sharedObjects);
assert.equal(packages.length, 10);
assert.equal(world.chainId, '4c78adac');
const { resolution } = await (await request('https://testnet.mvr.mystenlabs.com/v1/resolution/bulk', { names: Object.values(world.mvr).map(entry => entry.name) })).json();
const objects = shared.map(([name, obj]) => `${name}:object(address:"${obj.id}"){address asMoveObject{owner{__typename ... on Shared {initialSharedVersion}} contents{type{repr}}}}`);
const published = packages.map(([name, pkg]) => `${name}:object(address:"${pkg.publishedAt}"){address asMovePackage{address} previousTransaction{digest effects{checkpoint{sequenceNumber timestamp}}}}`);
const graphql = 'https://graphql.testnet.sui.io/graphql';
const { data, errors } = await (await request(graphql, { query: `{ chainIdentifier checkpoint{sequenceNumber timestamp} ${[...objects,...published].join(' ')} }` })).json();
assert.equal(errors, undefined, JSON.stringify(errors));
assert.equal(data.chainIdentifier, '69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD');
for (const [name, pkg] of packages) {
  assert.equal(resolution[world.mvr[name].name]?.package_id, pkg.publishedAt, name);
  assert.equal(data[name]?.asMovePackage?.address, pkg.publishedAt, name);
}
const normalize = type => type.replace(/0x0+([a-f\d])/g,'0x$1');
for (const [name, obj] of shared) {
  assert.equal(data[name]?.address, obj.id);
  assert.equal(normalize(data[name].asMoveObject.contents.type.repr),normalize(obj.type));
  if (obj.initialSharedVersion) assert.equal(String(data[name].asMoveObject.owner.initialSharedVersion), obj.initialSharedVersion);
}
assert.equal(data.core.previousTransaction.effects.checkpoint.sequenceNumber, 417847467);
console.log(JSON.stringify({ observedAt:new Date().toISOString(), url, sha256:createHash('sha256').update(local).digest('hex'), graphql, resolution, data }, null, 2));

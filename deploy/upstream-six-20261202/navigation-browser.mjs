import {chromium} from '/home/rawdata/.npm-global/lib/node_modules/openclaw/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=process.argv[2]||'http://127.0.0.1:5383',tag=base.startsWith('https:')?'live':'preview',dir=new URL('.',import.meta.url).pathname;
const b=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:'/home/rawdata/.cache/ms-playwright/chromium-1228/chrome-linux/chrome',env:{...process.env,CHROME_DEVEL_SANDBOX:'/opt/nvidia/dgx-oobe-desktop/chrome-sandbox'}});
const checks=[],errors=[];
try {
 for(const width of [1440,390]){
  const ct=await b.newContext({viewport:{width,height:900}});
  await ct.route('https://**/*',async route=>{try{const q=route.request(),r=await fetch(q.url(),{method:q.method(),headers:q.headers(),body:['GET','HEAD'].includes(q.method())?undefined:q.postDataBuffer(),signal:AbortSignal.timeout(30000)}),headers=Object.fromEntries(r.headers);delete headers['content-length'];delete headers['content-encoding'];await route.fulfill({status:r.status,headers,body:Buffer.from(await r.arrayBuffer())})}catch{await route.abort()}});
  const p=await ct.newPage(),requests=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>requests.push(r.url()));
  for(const path of ['/','/#/recipes','/#/industry','/recipes','/industry','/#/gamedata']){
   await p.goto(base+path);if(path==='/')await p.getByRole('button',{name:/Arcade/}).first().waitFor();else await p.getByRole('heading',{name:'Game Data',exact:true}).waitFor();
   assert.equal(await p.getByRole('button',{name:/Recipes|\bRCP\b|^Industry$/i}).count(),0);
   assert.equal(await p.locator('a[href*="#/industry"],a[href*="#/recipes"]').count(),0);
   assert(!/Recipes & Materials|Loading verified Cycle 7 recipes/.test(await p.locator('body').innerText()));
   checks.push({width,path,recipesAbsent:true,gameData:path!=='/'});
   if(path==='/')await p.screenshot({path:dir+tag+'-nav-'+width+'.png',fullPage:true});
  }
  await p.getByRole('button',{name:'Schemas',exact:true}).click();await p.locator('.game-data-current .gd-card').first().waitFor();
  assert(!requests.some(u=>u.includes('/game-data-cycle7-3573151/native-v1.json')),'Historical recipe data fetched');
  checks.push({width,schemasAvailable:true,historicalRecipesNotFetched:true});await ct.close();
 }
 assert.equal(errors.length,0,JSON.stringify(errors));fs.writeFileSync(dir+tag+'-browser.json',JSON.stringify({base,checks,errors},null,2));console.log(JSON.stringify({base,checks:checks.length,errors}));
}finally{await b.close()}

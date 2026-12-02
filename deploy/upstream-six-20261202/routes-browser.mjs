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
  for(const path of ['/#/query','/#/intel','/#/gates','/#/gamedata']){
   await p.goto(base+path);await p.locator('button').first().waitFor();await p.waitForTimeout(1800);
   const body=await p.locator('body').innerText();assert(body.length>30, `${path}: ${body}`);assert(!/Unexpected Application Error|Something went wrong/.test(body));
   checks.push({width,path,text:body.slice(0,500),headings:await p.locator('h1,h2').allTextContents(),rendered:true});
   await p.screenshot({path:dir+tag+'-'+path.slice(3)+'-'+width+'.png',fullPage:true});
  }
  await ct.close();
 }
 assert.equal(errors.length,0,JSON.stringify(errors));fs.writeFileSync(dir+tag+'-routes.json',JSON.stringify({base,checks,errors},null,2));console.log(JSON.stringify({base,checks:checks.length,errors}));
}finally{await b.close()}

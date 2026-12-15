import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const base = process.argv[2];
assert.ok(/^https?:\/\//.test(base));
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-proxy-server']});
const checks=[],errors=[];
try {
  for (const path of ['/comic','/origins','/archive','/casino','/gates','/tribe','/data/comics.json','/comics/echoes-of-stillness/film/ch1/transcript.txt','/comics/echoes-of-stillness/film/ch2/poster.jpg','/data/game-data-cycle7-3573151/items.json','/data/icons-cycle7-3573151/cradleos-icons-cycle7-3573151.zip','/partners/metrics','/assets/app-DPA7CoBC.js','/casino/cards/dice.webp','/casino/cards/plinko.webp','/assets/casino/xeroti/xeroti-hero.webp']) {
    const response=await fetch(base+path);const text=await response.text();if(response.status!==404 || !/Page unavailable/.test(text)) errors.push({path,expected:404,actual:response.status});checks.push({path,status:response.status});
  }
  for(const path of ['/api/origins/chapter-1/video','/api/origins/chapter-2/video','/api/icons','/api/icons/v1','/api/owned-count','/api/owned-objects','/api/owned-structures','/api/resolve-character']) {
    const response=await fetch(base+path);assert.equal(response.status,410,path);assert.match(response.headers.get('cache-control')??'',/no-store/,path);checks.push({path,status:410});
  }
  for (const width of [390,1440]) {
    const context=await browser.newContext({viewport:{width,height:900}});
    const page=await context.newPage();
    const requests=[];page.on('request',r=>requests.push(r.url()));page.on('pageerror',err=>errors.push(String(err)));
    await page.addInitScript(()=>{localStorage.setItem('cradleos.comics.progress.v1','{"saved":{"chapter":2,"page":1}}');window.walletProbes=0;window.addEventListener('wallet-standard:app-ready',()=>window.walletProbes++);});
    const visit=async(path,text)=>{await page.goto(base+path,{waitUntil:'domcontentloaded'});await page.getByText(text,{exact:true}).first().waitFor({timeout:20000});checks.push({width,path,text});};
    await visit('/','World addresses');
    await visit('/#/gamedata','Game Data');await page.getByText(/\d+ types ·/).waitFor();await page.getByLabel('Catalog').selectOption('ships');await page.getByText(/\d+ ships ·/).waitFor();
    await page.getByLabel('Catalog').selectOption('tribes');await page.getByText(/\d+ tribes ·/).waitFor();
    await visit('/storage?storefront=old','Assembly Status');await page.getByText('Inspect sample entity',{exact:true}).click();
    await page.getByRole('heading',{name:'Access policy'}).waitFor({timeout:20000});await page.getByRole('heading',{name:'Projected power'}).waitFor({timeout:20000});
    const grid=await page.locator('section').filter({has:page.getByRole('heading',{name:'Projected power'})}).innerText();assert.match(grid,/Chain clock: 20/);assert.match(grid,/ MW/);const entity=await page.getByText(/^Entity \d+ · Checkpoint \d+$/).innerText();checks.push({width,entity,grid:grid.split('\n').slice(0,3)});
    await page.getByLabel('Entity object or item ID').fill('0x7be18d6294e533bedd9a5d70a96ce8d9d4b87a7c74188ba65d3fe966bbed9d92');await page.getByRole('button',{name:'Inspect',exact:true}).click();await page.getByText('Unavailable',{exact:true}).waitFor();
    await visit('/#/query','Recent character creation records · Stillness');await page.getByText(/\d+ · Checkpoint \d+/).first().waitFor();
    await visit('/#/intel','Killmail sample');await page.getByText(/Checkpoint \d+ · First object page/).waitFor();
    await visit('/known-space','Gate routes: unverified');await page.getByText(/Checkpoint \d+ · First object page/).waitFor();
    for (const path of ['/#upgrade','/#vote','/#/archive','/#/origins','/#/comic','/#/gates']) await visit(path,'Not deployed for Sigils');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('cradleos.comics.progress.v1')).saved.page),1);
    await visit('/guide/','Cycle 8 · Sigils guide');assert.doesNotMatch(await page.locator('main').innerText(),/Vestiges|Origins|Cycle 7/);
    await visit('/arcade','No wallet required');assert.equal(await page.locator('a.arcade-play[target="_blank"][rel~="noopener"]').count(),10);
    assert.doesNotMatch(await page.locator('nav').innerText(),/Origins|Archive/);
    for (const url of await page.locator('img[src*="arcade/"]').evaluateAll(images=>images.map(img=>img.src))) {const response=await context.request.get(url);assert.equal(response.status(),200,url);assert.match(response.headers()['content-type'],/image\/webp/,url);}
    assert.equal(await page.evaluate(()=>window.walletProbes),0);assert.equal(requests.some(url=>url.includes('keeper.reapers.shop/index') || url.includes('keeper.reapers.shop/known-space')),false);await context.close();
  }
  console.log(JSON.stringify({base,checks,errors},null,2));assert.deepEqual(errors,[]);
} finally {await browser.close();}

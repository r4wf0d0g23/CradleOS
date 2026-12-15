import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, shots] = process.argv.slice(2);
assert.ok(/^https?:\/\//.test(base));
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ headless: true, chromiumSandbox: true, executablePath: process.env.CHROMIUM_PATH, args: ["--no-proxy-server"] });
try {
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const errors = [], requests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => requests.push(request.url()));
    await page.addInitScript(() => {
      window.walletProbes = 0;
      window.addEventListener("wallet-standard:app-ready", () => window.walletProbes++);
    });
    const heading = name => page.getByRole("heading", { name, exact: true });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    await page.goto(base);
    await heading("World addresses").waitFor();
    await page.locator("header img").evaluate(image => image.decode());
    const appearance = await page.evaluate(() => ({
      type: getComputedStyle(document.querySelector(".app-shell")).fontFamily,
      brand: getComputedStyle(document.querySelector(".sigils-masthead h1")).color,
      edge: getComputedStyle(document.querySelector('.sigils-tabs [aria-current="page"]')).borderBottomColor,
      backdrop: getComputedStyle(document.documentElement).backgroundImage
    }));
    assert.match(appearance.type, /Mono/);
    assert.equal(appearance.brand, "rgb(255, 71, 0)");
    assert.equal(appearance.edge, appearance.brand);
    assert.match(appearance.backdrop, /eve-frontier-bg.gif/);
    assert.ok(await fits(), "dashboard overflows at " + width);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").textContent(), "Skip to content");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(":focus").getAttribute("id"), "sigils-content");
    const mute = page.getByRole("button", {name:"Mute UI sounds",exact:true});
    await mute.click(); await page.getByRole("button", {name:"Reload",exact:true}).click();
    await page.getByRole("button", {name:"Unmute UI sounds",exact:true}).waitFor();
    if (shots) await page.screenshot({path:`${shots}/dashboard-${width}.png`});
    const nav = page.getByRole("navigation", {name:"Main"});
    await nav.getByRole("link", {name:"Game Data",exact:true}).click();
    await heading("Game Data").waitFor();
    assert.ok(await page.locator(".sigils-masthead").isVisible());
    await page.goBack(); await heading("World addresses").waitFor();
    await page.goto(base + "/known-space");
    await heading("Known Space").waitFor();
    assert.equal(await page.locator(".sigils-masthead").count(), 0);
    assert.equal(await nav.evaluate(element => getComputedStyle(element).position), "sticky");
    assert.ok(await fits(), "deep link overflows at " + width);
    if (shots) await page.screenshot({path:`${shots}/kiosk-${width}.png`});
    await nav.getByRole("link", {name:"← Home",exact:true}).click();
    await heading("CradleOS").waitFor();
    await page.getByRole("link", {name:"Guide ↗",exact:true}).click();
    await heading("Cycle 8 · Sigils guide").waitFor();
    await page.waitForLoadState("load");
    assert.equal(await page.locator("header").evaluate(element => getComputedStyle(element).display), "flex");
    assert.ok(await fits());
    await page.getByRole("link", {name:"Return to CradleOS"}).click();
    await heading("World addresses").waitFor();
    assert.equal(await page.evaluate(() => window.walletProbes), 0);
    // The activity bubble's one aggregate read is the only request the shell makes to the keeper host.
    assert.ok(!requests.some(url => url !== "https://keeper.reapers.shop/telemetry/combined" && /keeper\.reapers\.shop|\/api\/origins/.test(url)));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({width,appearance,shell:"full, in-app tabs, compact link, Home, guide",overflow:false}));
    await context.close();
  }
} finally { await browser.close(); }

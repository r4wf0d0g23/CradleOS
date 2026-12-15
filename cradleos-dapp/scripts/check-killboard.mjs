// Browser checks for the Cycle 8 kill feed and the activity bubble. Chain and activity answers are
// replaced with fixtures where a state cannot be observed live (Stillness has no killmails yet).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { bcs } from "@mysten/sui/bcs";
import { deriveObjectID } from "@mysten/sui/utils";
import { readFileSync } from "node:fs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const [base, shots] = process.argv.slice(2);
assert.ok(/^https?:\/\//.test(base));
if (shots) await mkdir(shots, { recursive: true });
const world = JSON.parse(readFileSync(new URL("../src/lib/sigils/world.json", import.meta.url)));
const apps = JSON.parse(readFileSync(new URL("../src/lib/sigils/apps.json", import.meta.url)));
const kill = world.packages.killmail.originalId, core = world.packages.core.originalId;
const chain = "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD";
const killKey = bcs.struct("KillmailKey", { tenant: bcs.string(), killmail_id: bcs.u64() });
const entityKey = bcs.struct("EntityKey", { id: bcs.u64(), tenant: bcs.string() });
const killAddress = id => deriveObjectID(world.sharedObjects.killmailRegistry.id, `${kill}::registry::KillmailKey`, killKey.serialize({ tenant: "stillness", killmail_id: id }).toBytes());
const entityAddress = id => deriveObjectID(world.sharedObjects.objectRegistry.id, `${core}::entity_key::EntityKey`, entityKey.serialize({ id, tenant: "stillness" }).toBytes());
const key = id => ({ id, tenant: "stillness" });
const event = (id, ago, loss, killer, victim) => {
  const at = Math.floor(Date.now() / 1000) - ago;
  return { timestamp: new Date((at + 15) * 1000).toISOString(), transaction: { digest: "7GdA8FHh6HSEKtCJBtFx1hbCmyik9a4skE5pN7S4Yc3Y" },
    contents: { type: { repr: `${kill}::record::KillmailCreated` }, json: { key: { tenant: "stillness", killmail_id: id }, id: killAddress(id),
      killer_id: key(killer), victim_id: key(victim), reported_by_character_id: key(victim), loss_type: { "@variant": loss }, kill_timestamp: String(at), solar_system_id: key("30001234") } } };
};
const names = { "2112000101": ["Reaper One", "98000004"], "2112000202": ["Lost Pilot", "98000009"] };
const component = tag => `${core}::component::Component<${tag}>`;
const person = id => names[id] ? { address: entityAddress(id), asMoveObject: { owner: { __typename: "Shared" },
  contents: { type: { repr: `${core}::entity::Entity` }, json: { id: entityAddress(id), key: key(id) } },
  dynamicFields: { pageInfo: { hasNextPage: false }, nodes: [
    { value: { type: { repr: component(`${world.packages.character.originalId}::identity::Identity`) }, json: { inner: { owner: "0x" + "ab".repeat(32), tribe_id: names[id][1] } } } },
    { value: { type: { repr: component(`${world.packages.metadata.originalId}::metadata::Metadata`) }, json: { inner: { name: names[id][0] } } } }] } } } : null;
const byAddress = Object.fromEntries(["2112000101", "2112000202", "900000001"].map(id => [entityAddress(id), id]));
const activity = (patch = {}) => { const now = Date.now(); return { schema_version: 3, metric: "verified_wallets", cycle: apps.cycle, cycle_started_at: apps.cycleStartedAt, chain_id: apps.chainId, window_days: 30,
  since: new Date(Math.max(now - 30 * 864e5, Date.parse(apps.cycleStartedAt))).toISOString(), generated_at: new Date(now).toISOString(), wallet_mau: 0, wallet_dau: 0, onchain_mau: 3, combined_mau: 3,
  wallet_coverage_since: apps.cycleStartedAt, onchain_status: "current", onchain_indexed_at: new Date(now - 5000).toISOString(), ...patch }; };
const browser = await chromium.launch({ headless: true, chromiumSandbox: true, executablePath: process.env.CHROMIUM_PATH, args: ["--no-proxy-server"] });
const results = [];
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    let mode = "live", telemetry = activity();
    await page.route("https://keeper.reapers.shop/telemetry/combined", route => telemetry === null ? route.fulfill({ status: 503, body: "" })
      : route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(telemetry) }));
    await page.route("https://graphql.testnet.sui.io/graphql", async route => {
      const body = route.request().postDataJSON();
      const answer = query => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ data: { chainIdentifier: chain, checkpoint: { sequenceNumber: 418300000, query } } }) });
      if (mode === "live") return route.continue();
      if (mode === "down") return route.fulfill({ status: 502, body: "" });
      if (body.variables.keys) return answer({ multiGetObjects: body.variables.keys.map(k => person(byAddress[k.address])) });
      if (body.variables.type?.endsWith("::record::KillmailCreated")) return answer({ events: { pageInfo: { hasPreviousPage: false, startCursor: null }, nodes: [
        event("7001", 90000, "SHIP", "2112000202", "2112000101"), event("7002", 4000, "STRUCTURE", "2112000101", "900000001"), event("7003", 120, "SHIP", "2112000101", "2112000202")] } });
      return route.continue();
    });
    const board = page.locator("[data-killboard]"), pill = page.locator("[data-activity-counter]");
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const shot = name => shots ? page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: false }) : null;

    // 1. The live chain: Stillness has recorded no killmails, and the page says exactly that.
    await page.goto(base + "/#/intel");
    await page.getByRole("heading", { name: "Intel", exact: true }).waitFor();
    await board.getByText("KILL FEED", { exact: true }).waitFor();
    await board.getByText(/^\d+ kills? covering last 24 hours$/).waitFor({ timeout: 30000 });
    const live = await board.innerText();
    if (/^0 kills covering/m.test(live)) assert.match(live, /No kills recorded on Stillness yet|No kills in the last 24 hours/);
    assert.match(live, /CHECKPOINT \d{9}/);
    assert.ok(await fits(), "intel fits the viewport");
    await shot("intel-live");

    // 2. The activity bubble, with a current Cycle 8 answer.
    await pill.getByText("3 verified wallets · Cycle 8").waitFor({ timeout: 20000 });
    await pill.getByRole("button").click();
    const details = await pill.innerText();
    assert.match(details, /On-chain · Cycle 8\s*3/); assert.match(details, /Sign-ins · Cycle 8\s*0/); assert.match(details, /Counted since/);
    await shot("activity-open");
    await pill.getByRole("button").click();

    // 3. Kills, with names, tribes, filters and the kill card.
    mode = "fixture";
    await board.getByRole("button", { name: "ALL", exact: true }).first().click();
    await board.getByText("3 kills covering all time").waitFor({ timeout: 20000 });
    const rows = board.locator(".sigils-kill-row");
    await board.getByText("Reaper One").first().waitFor({ timeout: 20000 });
    assert.equal(await rows.count(), 3);
    const first = await rows.nth(0).innerText(), second = await rows.nth(1).innerText();
    assert.match(first, /SHP[\s\S]*Reaper One[\s\S]*killed[\s\S]*Lost Pilot[\s\S]*sys-30001234/);
    assert.match(second, /STR[\s\S]*Reaper One[\s\S]*killed[\s\S]*char#900000001/);
    assert.match(await board.innerText(), /2 ship\s+1 structure/);
    await shot("intel-kills");
    await board.getByRole("button", { name: "STRUCTURE", exact: true }).click();
    assert.equal(await rows.count(), 1);
    await board.getByRole("button", { name: "ALL", exact: true }).nth(1).click();
    await board.getByLabel("Filter kills").fill("lost pilot");
    assert.equal(await rows.count(), 2);
    await board.getByLabel("Filter kills").fill("nobody here");
    await board.getByText("No kills match the current filter (3 loaded)").waitFor();
    await board.getByLabel("Filter kills").fill("");
    await rows.nth(0).click();
    const cardText = await page.getByText("KILLMAIL", { exact: true }).locator("xpath=ancestor::div[4]").innerText();
    assert.match(cardText, /#7003/); assert.match(cardText, /SHIP LOSS/); assert.match(cardText, /STILLNESS/); assert.match(cardText, /Reaper One/); assert.match(cardText, /Lost Pilot/);
    assert.equal(await page.locator('a[href="https://suiscan.xyz/testnet/tx/7GdA8FHh6HSEKtCJBtFx1hbCmyik9a4skE5pN7S4Yc3Y"]').count(), 1);
    assert.equal(await page.locator(`a[href="https://suiscan.xyz/testnet/object/${killAddress("7003")}"]`).count(), 1);
    await shot("kill-card");
    await page.keyboard.press("Escape");
    await page.getByText("KILLMAIL", { exact: true }).waitFor({ state: "detached" });
    assert.ok(await fits(), "kill feed fits the viewport");

    // 4. A window with older kills only says so; an unreadable chain shows no partial feed.
    await board.getByRole("button", { name: "1H", exact: true }).click();
    await board.getByText("1 kill covering last hour").waitFor({ timeout: 20000 });
    mode = "down";
    await board.getByRole("button", { name: /REFRESH/ }).click();
    await board.getByRole("alert").waitFor({ timeout: 20000 });
    assert.equal(await rows.count(), 0);

    // 5. The bubble refuses an answer from another cycle and an unavailable service.
    for (const bad of [activity({ cycle: 7 }), activity({ schema_version: 2 }), null]) {
      telemetry = bad;
      await page.reload();
      await pill.getByText("Activity unavailable").waitFor({ timeout: 20000 });
    }
    telemetry = activity({ onchain_status: "stale", onchain_mau: null, combined_mau: null });
    await page.reload();
    await pill.getByText("Activity incomplete").waitFor({ timeout: 20000 });
    // The bubble is on every page and never covers the footer link.
    await page.goto(base + "/#/gamedata");
    await pill.waitFor();
    await page.getByText(/Stillness · Cycle 8 · Build/).first().waitFor({ timeout: 20000 });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const guide = await page.locator(".sigils-footer a", { hasText: "Guide" }).boundingBox(), bubble = await pill.boundingBox();
    assert.ok(guide && bubble && (guide.y + guide.height <= bubble.y || guide.x + guide.width <= bubble.x), "bubble does not cover the Guide link");
    assert.deepEqual(errors, []);
    results.push({ width, ok: true });
    await context.close();
  }
  console.log(JSON.stringify({ base, results }));
} finally { await browser.close(); }


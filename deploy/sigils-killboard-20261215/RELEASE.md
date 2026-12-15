# Cycle 8 kill feed, activity bubble, Riders fix — released 2026-12-15

**Live:** https://cradleos.io and https://www.cradleos.io — Pages deployment `64d6a0d7`, source `23320f1`. Previous deployment (rollback): `ce69a90d`.

## What changed for a visitor

- **Intel** is the kill feed for the Cycle 8 world: time window (1H/24H/7D/30D/ALL), ship/structure and tribe filters, search, and the kill card. It reads `KillmailCreated` events from the chain. Stillness has recorded no killmails yet, so it currently says so.
- **Activity bubble** (bottom right) is back and counts Cycle 8 only: verified wallets over the last 30 days or since the cycle started (2026-12-14T13:02:55.046Z), whichever is shorter. It reads 0 until wallet features are live.
- **Riders** works again. It had been failing on the live site since the world passed about 20 characters: the public Sui GraphQL service refuses a request that reads the components of more than about 20 objects. Entities are now read 15 per request.
- Game data is labelled client build 3849587. The 08:01 CST patch changed client code only; all 50,470 resources and 34 decoded tables were identical, so the dataset is unchanged (268 items, 195 schemas, 265 icons).

## Backend

`services/agent-proxy/{activity.mjs,telemetry-config.json}` deployed to `~/cradleos-agent-proxy` and `cradleos-agent.service` restarted 08:39 CST. `https://keeper.reapers.shop/telemetry/combined` returns `schema_version 3, cycle 8, since = cycle start, onchain_status current, 0 wallets`. Previous files: `~/cradleos-agent-proxy/backup-20261215-cycle8/`.

`cradleos-partner-metrics.timer` was disabled first. That collector reads the same database and labels everything after Cycle 6 as Cycle 7; left running it would have filed Cycle 8 wallets under Cycle 7. Its archive (last run 07:34 CST: Cycle 7 = 29 verified wallets) is intact. It needs a Cycle 8 entry before it is re-enabled.

## Evidence

- 942 site tests and 25 backend tests pass; `tsc` clean.
- Preview and live: `cradleos-dapp/scripts/check-killboard.mjs`, `deploy/sigils-20261215/check-shell.mjs` pass at 390 and 1440 px. `deploy/sigils-20261215/browser.mjs` passes on preview; on live its 56 checks pass except four old Cycle 7 asset URLs that Cloudflare still serves from cache (known; needs a zone purge).
- Populated kill-feed states were checked against fixtures only, because the world has no killmails. The reviewer confirmed on chain that killmail addresses derive the way the reader expects, and that the event shape matches the contract source.
- Independent review: `anthropic/claude-opus-5-5`, GO WITH CONDITIONS. Conditions met: backend deployed and verified before the site; the bubble does not cover the footer's Guide link (space reserved below the footer, asserted in the browser check).

## Not done

- System names show as `sys-<id>`: there is no Cycle 8 name source yet.
- Names are looked up for the newest 100 kills per load.
- The old board's Infrastructure and Security tabs and player cards are not ported.
- The first real killmail should be compared with the fixtures, in particular what a structure loss carries as its victim.
- `/telemetry/verify` does not yet bind a sign-in to the current site or cycle (no wallet connect on the site today, so nothing can post one).
- The old `keeper.reapers.shop/index` kill feed still serves Cycle 7 data; nothing on the site reads it.

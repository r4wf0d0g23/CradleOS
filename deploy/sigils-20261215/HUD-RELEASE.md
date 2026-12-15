# Cycle 8 HUD release · 2026-12-15

[Production](https://cradleos.io/) serves [source f912fe3](https://github.com/r4wf0d0g23/CradleOS/commit/f912fe3a24be6c18194bb0009acb762a4c2c4a8e) from Pages deployment [8caeff5a-37a3-43a0-92b4-b86fb247dc53](https://8caeff5a.cradleos-d75.pages.dev/). Read-only rollback: [fa207320](https://fa207320.cradleos-d75.pages.dev/). No change to contracts or balances.

- Opus 5.5 approved the exact 28-file manifest, SHA-256 `9ba161773560198e1b40995123ce1de0f8d23ad71db3bc354cfe5e2c6f9658aa`. Rebuild was byte-identical. 925 unit tests passed; canon and IOC guards passed.
- All 23 compared public app resources, including the entry HTML, stylesheet, JavaScript, data snapshot and guide, matched dist on both hosts after alias propagation. Live entry: `assets/index-C8EZfoCY.js` (SHA-256 `c423f4709add21020ef1f49af444503f84f8ea922668c3953b136eb1fc75924a`).
- Browser verified desktop/mobile masthead, tabs, keyboard navigation, deep-link layout, Home, guide styling and no horizontal overflow at 320, 390 and 1440 pixels on both hosts.
- Origins is not in the website: no navigation, player or video assets. On both hosts the page returned 404; each chapter video returned 410 and zero bytes. Old ownership endpoints remained retired.
- All 54 release-flow checks passed on the immutable deployment. The apex ran the same flows with four failures: an old JavaScript URL and three casino images still served cached bytes at their exact URLs. The current app does not link to them. The old JavaScript also remained cached on www. The existing Pages credential cannot purge the zone cache. Use a zone-authorized custom purge on the affected URLs, then verify plain GETs without query strings.

Affected apex paths: `/assets/app-DPA7CoBC.js`, `/casino/cards/dice.webp`, `/casino/cards/plinko.webp`, `/assets/casino/xeroti/xeroti-hero.webp`.

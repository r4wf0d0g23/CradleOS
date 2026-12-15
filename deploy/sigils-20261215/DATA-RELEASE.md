# Riders and Game Data release · 15 December 2026

[Production](https://cradleos.io/) serves [source f1d692e](https://github.com/r4wf0d0g23/CradleOS/commit/f1d692e5af46f6b39a7715eec608439c26e24dde) from Pages deployment [ce69a90d](https://ce69a90d.cradleos-d75.pages.dev/). Read-only rollback: [8caeff5a](https://8caeff5a.cradleos-d75.pages.dev/) (source 87967b7). No wallet, contract or balance change.

## What changed
- **Riders** reads each character object instead of listing creation events: name, tribe, rider ID, creation time and wallet, with search and paging. A character that was created and later deleted is omitted and counted. A tribe is shown by name only when the World API gives exactly one name for its ID.
- **Game Data** is the full panel again on client build 3847335, limited to content this build uses: 268 items, 195 schemas, 193 traits, 240 properties, 265 item icons. See `datamine/sigils/README.md` for the rule. The World API supplies official values for included items and never adds one.
- Excluded and counted in `meta.json`: 23 World API types the client does not publish, 231 published API types with no current use, 44 materials no current schema accepts, 67 schemas no facility lists, 169 types no longer published.

## Verification
- Opus 5.5 reviewed three candidates. The first passed with one condition (tribe labelling). The second was refused because 43 retired Cycle 7 items were admitted through material rows. The third, manifest SHA-256 `b33d6fbfb61e6fa528a43019195c391a97798092e630973f13af4cef9692abbf` (262 files), was approved after the reviewer recomputed the same 268 items independently.
- 928 unit tests passed. Rebuild was byte-identical. Canon and IOC guards passed.
- On both hosts, 25 of 25 compared files matched the build: entry HTML, guide, `assets/index-DfKKFadN.js`, `assets/index-C-czdrcV.css`, all seven data files, the icon index and notice, and 12 sampled icons.
- Browser flows: 56 of 56 passed on the deployment URL. The primary domain passed the same flows except four previously cached Cycle 7 URLs that Cloudflare still serves; nothing links to them and clearing them needs zone cache-purge permission. The HUD shell check passed at 320, 390 and 1440 px on both hosts.

## Limits
- The item rule reads client files only. It cannot see server loot, drop, spawn or reward tables, so an excluded item may still be obtainable and an included one is not proven obtainable.
- 32 items are included only because they are newly published in this build.
- Materials are matched to trait inputs by range overlap, and one matching explicit trait is enough.
- Yield rules, entitlements and multipliers are shown as stored, not evaluated.
- Three items have no icon because the client ships only placeholder art for them.

# Remove Recipes — December 2, 2026

Requested by Raw: remove the Recipes tab because digital chemistry supersedes the unverified legacy recipes.

## Scope

- Remove Recipes/Industry from normal and kiosk navigation, tab type/public sets, reverse mapping, and rendered panel import.
- Remove the old Industry card in the dormant LinksPanel.
- Legacy hash/path `recipes` and `industry` links resolve to Game Data, never the historical planner.
- Historical source files/data remain for provenance and existing non-planner consumers. No new chemistry planner or manufacturing accuracy claim.
- No contracts, wallets, inventory, backend, partner metrics or casino changes.

## Source and rollback

- Source: cbba9c6 (branch cycle7-vestiges-20261002), pushed before production.
- Prior deployment/rollback: 5ac85279-7fc7-4e7c-99bd-d4763a9e5db7.
- Production receipt and live verification recorded alongside after completion.

## Checks

- TypeScript/Vite production build, exact-dApp IOC scanner, Origins 7 tests and canon 8-check guard passed.
- Independent source review passed (inherited native reviewer; Opus unavailable).
- Preview browser: 14 checks at desktop1440/mobile390; root navigation, hash/path legacy aliases, current Game Data/Schemas; no legacy planner fetch, no Recipes controls, no page errors.
- Live browser and exact live/immutable bundle/data hashes recorded separately; upload alone is not verification.

Reproduce browser checks with `node deploy/remove-recipes-20261202/browser.mjs <origin>` and content checks with `node deploy/remove-recipes-20261202/verify-assets.mjs <origin>` from repository root.

## Live verification complete

Production deployment `18f86692-1f51-465c-a6ca-917588ac32a8` at https://18f86692.cradleos-d75.pages.dev, source `cbba9c61e8cc55c022eedebaf0237c9cbb76ad0a`. Live14browserchecks passed at1440/390px, zero page errors. All15public and15immutable JS/CSS/data hashes match reviewed dist. Mobile screenshot inspected; Recipes absent, Game Data retained.

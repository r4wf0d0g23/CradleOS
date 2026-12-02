# Upstream six-track execution — December 2, 2026

Authorization and execution paths: PLAN.md. Baseline 964cafa, prior live Pages18f86692/sourcecbba9c6. Scope is website reliability plus isolated modular-world adapters. No contracts published, no player signatures, no inventory/policy changes, no wallet extension installation.

## Actual implementation status

1. **Read transport — implemented active slice, not a total repository migration.** Common object/multi-object/owned reads use supported gRPC with validated IDs, owner/type and explicit absence. Assembly-era nested field/owner compatibility retained. Member balances verify the containing current vault and table key (nested Table UID is not a standalone object); failures remain unavailable. EVE coins are completely paginated, exact-summed and safe-display checked. Registered infrastructure paginates and checks parent version/size. Shared versions and connected assembly type reads migrated. Query vault events, PlayerCard combat and Intel event fallback/exposed-object reads use supported GraphQL/gRPC. History remains window/page bounded. RPC health tracking counts semantic HTTP200 failures and no longer claims a same-process URL is an independent fallback. Remaining direct RPC readers are inventoried separately; no whole-app migration claim.
2. **Wallet compatibility — implemented.** Inspect actual selected wallet feature through Wallet Standard UI identity (not name matching), feature protocol and optional Vault build. Only compatible assembly-era gate sponsorship accepted on Stillness/testnet; entity-generation and unknown versions fail before signing. Exactly one feature call, no library retry loop. Metadata URL uses ordinary explicitly paid wallet signing; removed wrong type-ID-as-item-ID sponsorship and automatic paid retry. Existing dApp-kit silent reconnect unchanged; no proof/signature bypass.
3. **Variant materials — adapter tested, live product blocked.** Exact key/derived address, registry/version, immutable owner, 0/9 decimals, signed scaled values, integer volume rounding and mass transfer constraints. No current Stillness modular registry proof; no inspector UI or inferred chemistry grades/yields. Reader defaults fail closed. Activation requires verified tenant package/type origins and real variant records.
4. **Shared role manifests — adapter tested, live product blocked.** Complete Table<ID,bool> membership read with version/size checks, roster edit validation and 1000-member cap. Membership explicitly is not permission. No policy editor, writes, storage-policy migration or live role propagation enabled. Activation requires verified Stillness core/Manifest/Entity deployment, action-rule resolver and reviewed owner/cap transaction workflow.
5. **Projected power — decoder tested, live product blocked.** One projection/one clock; exact capacity, granted load, pool burn/run-out, reason codes and separate non-burning stash. No enabled runtime projector or dashboard replacement; stored last-settled state is not accepted as a projected snapshot. Requires verified Stillness power package/call target and same-clock read-only simulation return decoding.
6. **Transaction integrity — implemented guard/outcome hardening.** Clone/normalize current-package transactions, validate sender and network, freeze resolved bytes, bind successful digest and returned BCS to the reviewed transaction, reject missing/failed/ambiguous results, detect context changes without retry. Covers central signer and three direct dApp-kit execution consumers. Existing action/wallet review preserved; no new simulation preview or wallet-core upgrade is claimed. No actual player transaction was sent during verification.

## Audit and evidence

- Independent architecture/deployment audit: capability-audit.md, public MVR/chain evidence JSON. Reviewer is inherited native model, not unavailable Opus.
- Implementation review and remediation: implementation-audit.md, sponsor-audit.json.
- Unit/regression results: tests.log. Browser and release records follow.
- Six fresh supported read probes: live-read-probe.json. Read-only probes include real Stillness NetworkNode, current TribeVault tables, Clock and kill events; empty test address coins are not a player-balance proof.
- Tests of future modular adapters use source-derived synthetic fixtures; they do not prove live deployment or gameplay behavior.

## Game/server inspection

Launcher already running at inspection; launcher window displays Stillness, Ready to play / Client is running. Game initially black, then rendering at Hold to confirm caution screen. Raw retains login/character control. No character-session gameplay inspection yet.

Public World API health and docs fetched: nine published paths (config/health, pod verification, ships, tribes, types). No published runtime material-variant composition or character inventory endpoint in that schema. Existing supported chain reads provide public wallet/structure/ownership/events.

Normal client cache metadata shows fresh GetOldStationData and GetAverageMarketPrices responses. Only method names/metadata/hashes inspected; payloads remain undecoded and may be inherited/internal data. Do not label them usable Frontier market prices. Game log currently contains session header only. No credentials or session tokens used in probes or saved in release artifacts. No interception, memory injection or game automation used for integration.

Next game checks after Raw reaches the character: view inventory/material detail/fitting/industry panels; compare observed variant IDs/properties, stack quantities and location with authorized public chain/API records; record source time and unknowns. Candidate CradleOS uses are a user-reviewed material inspector, cargo/fitting snapshot and discrepancy indicators. Do not publish private location/inventory or build automatic input/control loops from screen observations.

## Pre-release gates

Full suite920/920 (76files); final scoped23tests; TypeScript/Vite build; Origins3tests; canon8checks; exact-app IOC CLEAN. Preview navigation14 + affected public-route8 checks at1440/390px, zero page errors; mobile Query screenshot inspected. Wallet-required Gates shows existing connection gate; no connected-wallet browser/signing claim. Independent final source review PASS. Native game still waiting at Hold to confirm; login/character gameplay remains pending Raw.

## Live release

Production **a0c58e64-bd56-41ba-88f1-02a656367188**, source **299553c**. Previous rollback **18f86692**. All15apex and15immutable asset hashes match dist. Live navigation14 and affected-route8 browser checks pass at1440/390px, zero page errors; live mobile Query screenshot inspected. Wallet-dependent views verified only at connection gate; synthetic signing tests are not a real wallet transaction. Release.json retains exact IDs and limits.

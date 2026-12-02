# Implementation re-audit — December 2 2026

Reviewer: inherited native Codex, **not Opus**. Re-reviewed current source around21:24–21:27UTC; earlier findings are preserved in `implementation-audit-first-pass.md`. No app implementation edits by reviewer.

## Current verdict

**Implementation source review PASS. Signing/sponsorship, supported-read and consumer error-state corrections pass. Release acceptance still requires final build/Origins/IOC and preview/production browser/byte gates.** Tracks3/4/5 remain tested adapters with live activation closed; no claim of usable new Stillness variant/role/power UI is justified.

### Independent checks actually executed

- 79/79 tests across upstreamSix, objectReadFailure, cycleCompatibility, ssuSafety, cycleSignerBehavior and accountRead passed.
- Expanded event-read run:82/82 across7test files passed.
- TypeScript `npx tsc --noEmit` passed after the Intel counter check was moved to the correct function.
- `git diff --check` passed.
- Independent `sponsor-audit.mjs` bundled the unchanged hook and ran its mutation body with mocked UI plumbing: **5/5 scenarios passed**. Success invokes exactly once;502 invokes exactly once with no retry; changed account rejects after exactly one invocation; entity protocol and wrong tenant invoke zero times. Evidence `sponsor-audit.json`. This is not a real EVE Vault/browser-signing test.
- Read parent-generated `live-read-probe.json`: fresh Clock, Stillness NetworkNode, supported kill-event pagination, proven empty member balance/registered-infra table, and empty EVE coins all succeeded. Independent earlier `implementation-read-probe.json` confirms current TribeVault text/table shape.

## Resolved first-pass findings

1. **Sponsorship replay removed.** Hook no longer imports/calls upstream useSponsoredTransaction. It retrieves exact selected wallet feature through getWalletFeature, invokes it once, sets React Query retry:false, restricts action to gate link/unlink and validated positive safe game item ID, enforces Stillness/testnet/protocol1.0.0, requires a valid digest and checks account/wallet/network after return. No name/version raw registry lookup, retry loop, or paid-gas fallback remains in this wrapper.
2. **Exact transaction binding implemented.** Shared signer snapshots incoming byte arrays, normalizes a separate Transaction, rejects foreign sender/retired packages, builds complete bytes, revalidates account/network, computes expected digest, sends frozen bytes, and checks returned BCS plus digest and explicit success. Changed execution bytes/digest and changed account tests reject without retry. Retired/unsafe guards now run before wallet context, restoring prior regressions.
3. **Direct execution paths covered.** BettingBook, SportsBook and HouseDonate use prepareReviewedTransaction and confirmReviewedResult around explicit captured account/testnet submissions. Existing pending markers/consent remain. They do not add new simulation previews, and no wallet-core0.2-installed enforcement is claimed.
4. **Common object representation verified.** Legacy fields reconstruct nested structs/UIDs/enums/owner metadata; base64 location_hash now becomes byte array. Real node/vault probes corroborate actual shapes. New code fails closed on incomplete object/batch/owner/type reads rather than returning deleted/empty.
5. **High-risk account reads migrated.** EVE holdings use all validated coin pages, exact bigint accumulation and refuse unsafe numeric display precision. Member balances derive exact address-key field and verify containing current vault/table before treating NOT_FOUND as0. Registered infrastructure uses complete typed dynamic-field pages and checks table size plus stable parent version. Connected assembly reads/shared version use supported reads.
6. **Selected event readers migrated.** Query vault list, Player kill list and Intel events use supported GraphQL opaque cursors bound to filter/direction; errors are rejected instead of silently truncating at transport failure. Live event result and targeted malformed/stalled cursor tests passed.
7. **Balance/infrastructure UI corrected during re-audit.** Treasury/TribeVault/DEX now show Unavailable or — rather than false0 and disable dependent spends on error/undefined. Collateral coin actions explicitly reject unavailable data. Registered infra renders Unavailable instead of Register when its read failed or has not completed.

## Final consumer correction verified

At21:27UTC `PlayerCardModal` now resets lazy data when the character changes, retains null plus an error flag on read failure, and replaces the complete combat statistics section with Combat record unavailable. It no longer presents failed loading as verified zero kills/losses. TypeScript re-run passed. The earlier Treasury/TribeVault/DEX balance and infrastructure unknown states also remain correct.

## Remaining scope/activation boundaries (not new release blockers)

- This is a substantial **active-slice migration**, not removal of every JSON-RPC call. Other lib policy/registry/event paths remain; do not claim complete legacy transport retirement.
- Event-history views retain existing page/window bounds and may not be full history. Event block order is not proof of chronological game kill_timestamp order for late-reported events; do not claim completeness from the bounded scan.
- Exact reviewed bytes/outcomes do not establish that a malicious wallet cannot sign something else; the dApp rejects mismatches and does not report them as verified success. Existing wallet confirmation is preserved; no new app simulation preview implemented.
- Real installed EVE Vault interoperability, silent reconnect, user-approved signing and gameplay observation remain unverified by mocks/unit tests.
- Variant/Manifest/Power adapters remain unreferenced by live UI and STILLNESS_V1 is null. Variant identity/math, dynamic manifest roster reading/edit validation, and projected power parsing are meaningful tested foundations. Role policy/cap transaction management and runtime projected-snapshot simulation are not implemented/live. Activation still requires actual Stillness modular deployment, real records and separate unsigned/live validation.
- No user inventory, policy, contract or wallet state was modified by reviewer probes.

## Final gate

Parent final full-suite receipt observed in tests.log: **920/920 tests,76/76 files passed** at21:26:18UTC. Earlier912/916pass runs with collection/fixture failures are superseded, not discarded. Reviewer independently verified82focused/safety/event tests and TypeScript; no independent full-suite rerun needed. Complete build/Origins/IOC and preview/production route+byte checks, recording actual deployment receipt separately. Source review is PASS; no live deployment verification is claimed here.

## Final delta review — ~21:29 UTC

Source PASS for the compatible release scope. Three direct consumers now check captured account and testnet again after exact result confirmation and before success-state/pending-marker cleanup. GatePolicyPanel now uses existing sponsoredGateLink owner validation, transaction wait and reciprocal gate-state confirmation rather than digest-only success. Top-level useDAppKit declaration is in the correct component scope. No new source blocker found.

README actual-status claims reviewed and accurate: tracks1/2/6 are implemented scoped maintenance;3/4/5 are tested foundations with live product activation blocked; no real player signing or character-session gameplay inspection claimed.

Receipts observed at this review: final targeted23/23 PASS, Origins3/3 PASS, canon8checks PASS, IOC clean, preview navigation14checks/0errors. Final build and8route preview were still running at review time; compatible release approval is contingent on those completing successfully and the normal post-publish byte/browser checks. No modular activation or production-verification PASS is inferred.

Final build subsequently completed successfully (`tsc && vite build`, Vite2.89s). Only standard bundle-size advisory remains. Preview affected-route completion and later production verification remain parent-owned gates.

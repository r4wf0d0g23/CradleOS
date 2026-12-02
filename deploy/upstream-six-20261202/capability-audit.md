# Independent architecture and deployment audit — six execution paths

**Reviewer:** inherited native Codex reviewer, not Opus (unavailable in native model catalog). **Scope:** plan, existing code, pinned upstream source, bounded public read-only MVR/GraphQL/gRPC probes. No implementation acceptance or deployment PASS is implied. No player transaction, signature, simulation, or game account access performed.

## Verdict

**Plan PASS with required implementation checks below. Tracks 3, 4 and 5 must NOT be enabled as live Stillness v1 features.** They can proceed as isolated, tested adapters/prototypes and verified activation criteria. This is a concrete deployment blocker, not a request for user permission: enabling a UI cannot create upstream game deployments or make existing CradleOS contracts compatible.

## Fresh runtime evidence

Reproducible probe: `capability-audit-probe.mjs`; complete public responses: `capability-audit-probe.json`.

- MVR testnet endpoint returned HTTP200. All five test-tier controls resolve: core, variant, inventory, power, creation. None of the matching **live unsuffixed names** resolved. This establishes absence from the observed MVR response; it does not prove that no undiscovered private deployment exists.
- Upstream `deployments/live/world.json` has only MVR AppCaps, not package IDs/shared-object IDs. Test manifest has explicit modular packages and VariantRegistry.
- Fresh public GraphQL read of current CradleOS world `0x7be18d6294e533bedd9a5d70a96ce8d9d4b87a7c74188ba65d3fe966bbed9d92` returns the v0 assembly type-origin table, including StorageUnit, NetworkNode, inventory, fuel and OwnerCap, not modular Entity/Manifest/Variant/PowerGrid.
- One current StorageUnit and one current NetworkNode read successfully; both key tenants are `stillness` and use the existing assembly schema. NetworkNode fuel has quantity/burn_start_time/burn_rate_in_ms; energy_source has max/current production and reserved energy. It is not a v1 projected grid snapshot.
- gRPC Clock read succeeds. Test-tier VariantRegistry `0x1ac7751ee708fe2a0e42917e8d9a18b032170c946d4b7882c74eed2533d8a7c5` read succeeds with the expected test package/type. **A Sui testnet object is not evidence of the Stillness tenant:** test and live tiers share that chain.
- Pinned wallet-core source explicitly states live/uat/ptu world names are not in its MVR cache. Fresh MVR response corroborates that boundary.

## Track-by-track audit and required checks

### 1. Supported read transport

Proceed now. The plan correctly prioritizes active common object/owned reads and distinguishes errors from absence. Existing `storageRead.ts` already validates object IDs, type, owner and complete batches. Reuse it where appropriate.

**Required checks:**
- Preserve or explicitly migrate caller shapes: JSON-RPC content has nested Move `fields`, enum wrappers and legacy owner representations; gRPC JSON uses flat structs, `@variant` and a typed Owner. A blind spread into the old API is insufficient.
- Decode gRPC owner kinds into AddressOwner/ObjectOwner/Shared/Immutable where legacy consumers still require those.
- Only explicit successful absent/not-found results produce `_deleted`; timeouts, malformed fields, partial batches and schema mismatches must throw.
- Paginated owned lists must reject missing/repeated cursors and limit exhaustion, not return apparent complete empty or truncated holdings.
- `QueryPanel` still directly calls `suix_queryEvents`; inventory active non-lib paths and report migration scope accurately. A common-object adapter is not proof every JSON-RPC consumer was removed.
- The circuit breaker must not call the same proxy an independent fallback, treat HTTP200 RPC error as health, or alter non-proxy requests. Retry only bounded transient errors; `-32601` removed-method response is not transient.

### 2. Wallet capabilities and versions

Proceed now with fail-closed, concise action gating. Installed dapp-kit legacy sponsorship advertises protocol1.0.0; current upstream EVE Vault advertises1.0.1 and exposes vaultVersion metadata. Treat unknown/missing/malformed future versions as unverified, not as legacy by default. Preserve normal Wallet Standard signing independently.

**Required checks:**
- Inspect actual wallet features/method availability, declared chain/account and active tenant/generation immediately before invoking the feature. Prefer exact known protocol/version families; do not infer supported actions from wallet name alone.
- Entity v1 actions are `set-power-grid` and full-string `update-metadata`. They are not substitutes for legacy gate link/unlink or old online/offline semantics.
- Current Stillness is v0; block entity-only sponsor path rather than passing an assembly ID as `entityId`.
- Account/wallet disconnect/change during asynchronous reads invalidates the action. Existing dapp-kit silent reconnect remains; it must never sign identity proofs or transactions silently.
- Unit tests with fake features validate adapter behavior, not real extension interoperability. A real connected EVE Vault session is a separate acceptance item.

### 3. Variant materials

**Live gate closed.** Implement isolated read-only decoder and exact display arithmetic against pinned fields; do not present fixture results as player data.

**Required checks:**
- Actual Variant storage fields: `id`, `key{tenant,type_id,variant_id}`, **`decimals` (0 or9)**, `unit_volume`, `values` VecMap. There is no stored QuantityKind enum; compiler constraints cause kind to be derived from decimals.
- VariantKey type_id/variant_id are u64; property magnitudes are signed u128 via magnitude+negative, scaled1e9. Use bigint/string, validate u64/u128 bounds, forbid negative zero, ascending unique property IDs, correct tenant and nonzero type_id. Variant_id0 has no values.
- Keep registry parent, type-origin package and latest call target distinct; verify immutable ownership and derived address from key before accepting a real record. Input type/property definitions are not registered variant values.
- Whole units vs nano-kg and exact volume rounding must match upstream functions; no float-based arithmetic or merging stacks by type_id alone.
- Activation requires verified live package map, registry, a real selected-tenant VariantKey and corresponding immutable record plus UI tests. Test registry is insufficient.

### 4. Shared role manifests

**Live gate closed.** Isolated schema/permission inspection is appropriate; no migration of current tribal storage/extension policies.

**Required checks:**
- Manifest fields are `id,version,cap_id,name,characters:Table<ID,bool>,roster_version`. Membership is paginated **dynamic fields**, not an inline character vector. A table ID and size alone do not prove the roster.
- Verify cap type and matching `manifest_id`/`cap_id`, current cap ownership, 1000-member maximum, complete roster reads, duplicate behavior and removal epoch semantics. Shared membership is public.
- Policy has open/status/main manifest and per-permission/per-action rule VecMap (100 rules max). An inspector cannot simplify a pilot to globally Allowed based only on main-manifest membership; action-specific requirements and owner exceptions matter.
- Permission type names use original package IDs. Entities and manifest records need same verified tenant/generation context. Cap possession is not automatic permission to rebind another owner's entity.
- Activation requires actual live Entity/Policy/Manifest/ManifestCap types, roster and owner-signed changes on opted-in entities.

### 5. Power/fuel operations

**Live gate closed.** Preserve working v0 NetworkNode dashboard. Tests of a v1 projected snapshot adapter are useful, but must not relabel stored v0 fuel as projected v1 status.

**Required checks:**
- `GridSnapshot` is the return of **`power_grid::projected_snapshot(entity, clock)`**, not an object stored at an ID. It includes on/capacity/used, pools,bays,modules,generators,stashed, all derived at one chain clock.
- Do not project independently from multiple unrelated reads or treat last_settled state as current. A proper unsigned simulation/read-only call must return the expected BCS/type and effects success. Execution is not needed for read-only forecasting.
- `run_out_ms` is Option<u64>; None means no current burn, not zero/infinite stock. It can change when other fuel pools exhaust. Preserve conditional forecast semantics.
- Stashed fuel never supplies active generators/burns; retain type-specific units, integer scales and reason enums. Empty, unavailable and off are distinct.
- Activation requires a real live entity with the PowerGrid component, verified projected function and same-clock result. No such Stillness target was observed.

### 6. Exact transaction reviews/outcomes

Proceed now. Central `cycleSigner.ts` currently checks package/type allowlists only; it does not freeze reviewed bytes, enforce sender/account continuity or independently confirm successful execution.

**Required checks:**
- Clone/normalize transaction before validating and signing; caller mutation after review must not replace the reviewed request. Sender must match connected account (set only when absent); chain/generation and account checked before signing and after awaits.
- Audit direct `kit.signAndExecuteTransaction` calls in addition to the signer subclass. Missing digest or failed effects must never yield success. An ambiguous submission/confirmation timeout should say unverified/pending and must not auto-resubmit.
- Simulation absent/no-effects/error is unavailable/failure, never success. If app previews a simulation, bind it to the exact reviewed transaction; reject unreviewed fallbacks.
- Preserve existing specialized storage/gate consent and exact amounts; avoid introducing a generic modal that weakens those checks. Wallet validation is still authoritative for its signing context.
- Standard-signing improvements do not retrofit wallet-core0.2 security fixes into users' installed EVE Vault; do not claim that they do.

## Release acceptance

The plan's Origins, IOC, TypeScript/build, reviewed source, canonical deployment and browser/byte verification gates are appropriate. Required delivery labels: each track **live**, **implemented/tested but activation-gated**, or **blocked** with exact dependency. The six-item request is not satisfied by reporting six live features when three only have adapter fixtures. Game-visible observations and server-side data must be recorded separately with build/time/source; no launcher token, refresh token or private account fields in release receipts.

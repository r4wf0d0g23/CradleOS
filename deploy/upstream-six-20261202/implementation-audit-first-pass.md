# Implementation audit — first milestone, December 2 2026

Reviewer: inherited native Codex, not Opus. Read-only audit of working-tree diff plus new supportedObjectRead, walletCapabilities, transactionOutcome, worldV1 and tests. Review timestamp ~21:20 UTC. Parent continues modifying source, so findings refer to snapshot observed, not final release.

## Verdict: HOLD pending signing/sponsorship corrections and expanded regressions

Independent run: `npm test -- --run src/lib/upstreamSix.test.ts src/lib/objectReadFailure.test.ts src/lib/cycleCompatibility.test.ts src/lib/ssuSafety.test.ts` — **70 passed, 2 failed, 72 total**. Existing retired/unsafe serialized signer tests fail because the new signer accesses missing mock stores before the package safety guard. This alone is not demonstrated production bypass, but existing required gates are no longer green. Prefer maintaining compatibility rejection before wallet context access and update representative context mocks where appropriate.

### Blocking / required before claimed guarantees

1. **Sponsor retries remain underneath checked wrapper.** `useCompatibleSponsoredTransaction` validates features but then calls installed `useSponsoredTransaction().mutateAsync`. That mutation function has DEFAULT_MAX_RETRIES=2 and retries the feature after 502/Bad Gateway. An ambiguous sponsor response can therefore invoke signing/submission again. It also chooses a raw wallet by name/version, not necessarily the exact feature object just checked. Invoke the checked feature once through an owned mutation with retry:false; build exact legacy payload, preserve tenant/account context, validate returned digest and reject unknown protocol. An outer retry:false does not remove the inner loop.
2. **Executed payload not bound to reviewed payload.** `signAndExecuteTransaction` copies and validates input, but `confirmedDigest` only validates wallet-reported digest/status. It never compares returned `Transaction.bcs`/sender to reviewed bytes or independently binds digest to those bytes. Do not claim exact reviewed-versus-executed validation yet. `signTransaction` compares bytes, but should snapshot the caller's mutable Uint8Array before awaiting and revalidate active context. Explicit account/network overrides are a good improvement.
3. **Context changes are not tested/enforced after async signing.** New wrapper captures account and explicit network, preventing later defaults from silently selecting a new one. It does not detect account/network changes while wallet interaction is in flight; callers can report/refetch success into new-account UI. Recheck before applying outcome, preserve any submitted digest, and never auto-resubmit an ambiguous outcome. Add tests for disconnect, network change, account change and returned-byte mismatch.
4. **Direct kit signing paths need the same boundary.** Parent is addressing these. Audit all direct `kit`/`dAppKit` signAndExecute calls, not just class imports. No simulation preview or wallet-core0.2 enforcement has been implemented; claims must remain limited accordingly.

### Read migration: active slice passes architectural review, not full migration

Real chain evidence `implementation-read-probe.json` shows a current TribeVault: flat text coin_name/coin_symbol, table IDs and sizes. The compatibility adapter reconstructs its `.fields.id.id` table paths correctly. Existing fresh Stillness storage/node samples have nested structs and @variant enums; adapter reconstructs `.fields`/`.variant` and legacy owner shapes correctly in tested cases. gRPC storageObjects enforces full batch identity and not-found-only absence. Owned helper uses complete validated gRPC pages with maxTotal overflow rejection.

Remaining shape caveat: gRPC location_hash is base64, while legacy `synthesizeSharedSsuStructure` expects byte array and calls `.map`. That synthesizer currently has no src callers; current fetchPlayerStructures bypasses its own dormant legacy branch via supported snapshot. Thus **not a demonstrated current production blocker**, but the wrapper is not a universal JSON-RPC shape replacement. Decode known byte-vector fields or migrate consumers before reusing these paths. No observed current Treasury/Corp objects returned from bounded sample query; balance special forms remain unverified.

Highest-risk remaining active direct JSON-RPC routes, in priority order:

- `fetchEveBalance`: suix_getBalance/suix_getCoins, error returns false zero and null coins; only first50 coins. Active in TribeVaultPanel and TribeDexPanel. Replace with complete supported coin/owner reads, exact integer balance, unavailable on error.
- `fetchMemberBalance`: suix_getDynamicFieldObject, errors become0. Active Treasury/TribeVault/DEX balances. Derive/validate address dynamic field using supported object read; explicit absent entry is0, transport failure is unavailable.
- `fetchRegisteredInfraIds`: GraphQL first200 without pagination, then broken RPC fallback; errors become empty set. Active TribeVault registration flow. Complete validated dynamic-field pagination; distinguish empty from failed.
- Network-node offline builders (lib.ts connected assembly type reads): common parent read migrated but child sui_getObject calls remain. Replace child reads with supported batch, preserve type validation, reject partial/missing children before constructing transaction.
- `fetchInitialSharedVersion`: direct getObject owner request remains; migrate to validated owner metadata.
- QueryPanel vault enumeration, TribeVault event/transaction history, policy discovery and member/registry event readers still call JSON-RPC. These can display apparent empty results from errors; classify stale/unavailable and migrate progressively. Do not describe this common-helper slice as a complete read migration.

### Wallet compatibility good portions

Callable feature + protocol/version checks, explicit Stillness/testnet guard, unknown-version rejection and removed generic automatic paid-gas fallback in StructurePanel are improvements. Structure URL now directly uses wallet-paid transaction with normal confirmation; ensure product does not still label that action gasless. Actual extension interoperability and silent reconnect have not been exercised by pure capability tests.

### Tracks 3/4/5 — tested scaffolding, live gate remains closed

`STILLNESS_V1=null` keeps all enabled read entry points unavailable. No test-tier IDs were substituted into current deployment. These files are not imported into product UI; they are adapters, not shipped new usable features.

- Variant adapter matches decimals0/9, immutable derived identity, tenant, u64/u128 values, signed fixed-point properties, volume rounding and mass limits. `requireV1` is only configuration checking, not runtime deployment attestation; any later non-null activation still needs verified package/registry/type provenance.
- Manifest reader validates shared type/version, ID-keyed roster dynamic fields, size<=1000, duplicate/cursor behavior inherited from storageFields, and checks version again. Returns permission Unverified. Does not implement actual policy rules, cap authorization or role-management transaction UI. Do not call shared-role management complete/live.
- Power parser correctly separates stashed fuel and pools; status enum matches upstream. It consumes a supplied snapshot + clock, but no actual projected_snapshot client/BCS simulation decoder or UI exists. Tests use deliberately small handcrafted fixture portions, not native projected return bytes. Say parser tested, projection runtime blocked—not live operational dashboard.

## Required follow-up acceptance

Re-run existing signer safety regressions with new behavioral tests, current supported read tests and TypeScript/build after fixes. Add live read-shape smoke for affected current vault/account paths. Perform browser verification on available non-signing routes; actual extension signing/real gameplay observations remain separate evidence. Update six-item delivery ledger honestly, retaining blocked activation owners and resume conditions.

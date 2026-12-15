# Sports book on the Cycle 8 world · contract port, 15 December 2026

Status: **package published on Sui testnet for the Cycle 8 world on 15 December 2026 (15:19Z). No Book exists yet and no funds have moved.** Do not publish it again.

## Published
- Package `0xe52265f5cf110367237e7d00aaf126afdc46f0c73ff66836cc6fb2439ea8b707` (module `sports`), digest `H5wiBBkPciKnANg3JLzMMFPdTVDkE38tpgcgx373qieG`, source commit `4dda85a`.
- UpgradeCap `0x96bfff1a9c128c27ecb4d42cb0904eedde8df951b989f19f928ea7774a8bf6b2` and BootstrapCap `0x94bfe6cb8ccbd3eca23f1495ee6e43d0a770f05098cc627e9160dae0dfc77eca`, both owned by the publish wallet `0x177583b2ee07dc6ce8056e49fda83637c996b9143adf651a8de5ebe03699b91a`.
- Links only the Sui framework and the Cycle 8 `core` and `character` packages. Checked on chain independently of the CLI output: `onchain.json`.
- Signed on DGX2 under section 8: `dgx2-signing-proof.json`, `custody.json`, `publish-dry-run.txt`, `publish-output.txt`. DGX2 holds the only verified copy of the key; the Jetson2 backup could not be reached today.
- **Next step is an operator decision:** `create_book` consumes the BootstrapCap and fixes the coin and the reporter permanently (conditions 1 and 2 below). It has not been run.

## What changed
The Cycle 7 package (`0x7b705d0e74b7b8c5e8874db91e0cf717a89f8413d6e0a146398a7d4b1ceeb2c6`) required a `world::character::Character` owned by the sender in the market's tenant. In Cycle 8 a character is a `core::entity::Entity` carrying the `character::identity` component.

- `place_bet` takes `player: &Entity` and requires `character::identity::owner(player) == sender` and `player.key().tenant() == market.tenant`.
- Settlement, payout, reporter, finalize and claim logic are unchanged.
- `Move.toml` depends on `core` and `character` from world-contracts v1.1.31 (commit `10a77a50d85fb1d431e4df808741034997c1a160`), environment `live`.
- Tests use the new world's admin request flow. Two were added: a character from another tenant, and an entity with no identity. The test clock helper was adapted to Sui 1.86, where tests share one clock that cannot go back.

## Evidence
- `sui move test -e live` with Sui 1.86.0: 38 of 38 passed (author and reviewer).
- Unsigned publish dry run on Sui testnet: success, one module, about 1.11 SUI.
- Independent review (Opus 5.5): GO with conditions, no blockers. No time-boundary test was weakened by the clock change.

## Publish (not run)
Follow section 8 of `cradleos-dapp/FRESH_DEPLOY_PROTOCOL.md` (signed on DGX2), then:
```sh
cd cradleos_sports
~/.local/sui-1.86.0/sui client --client.env live publish --gas-budget 2000000000 .
```
This must be a **new package**. The Cycle 7 package cannot be upgraded to this code: the `place_bet` signature changed.

## Conditions
1. **`create_book<T>` is one-time and permanent.** `T` is the coin for the whole Book. The reporter must be neither the sender nor `0x0` and can never be rotated. If the reporter key is lost, every market refunds after the 48-hour proof deadline: money stays safe but settlement ends for that Book. The tenant is fixed to `stillness` in the contract.
2. Cycle 7 used reporter `0xd20ca4b642b3d4502fd6cb8aa9a5a6e92526457e247803edabb1bce6e1aa93c3` and the old EVE coin. Reusing that reporter and choosing the new EVE coin (`0x6650288590f434ffcd4d12b00486980cfd686d70da31c72e115847b199dea363::EVE::EVE`) are operator decisions.
3. Keep the UpgradeCap and AdminCap with the publish wallet and record their IDs. The AdminCap can only create markets and pause; there is no administrator withdrawal. Pausing does not block settlement, finalize or claims.
4. The frontend must use the new package ID and pass the player's shared character entity ID before betting opens.

## Notes
- The Cycle 7 Book's claim and finalize paths do not touch the world package, so money still held in Cycle 7 markets remains payable.
- The creator and reporter exclusion applies to the sending wallet, as in Cycle 7.
- If the world later migrates characters to a new version, `place_bet` stops until this package is upgraded against the new world. Settlement and claims are unaffected.

## Not verified
A full bytecode match of the world packages; the frontend; whether every Cycle 7 market is settled.

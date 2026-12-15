# Casino on the Cycle 8 world · contract port, 15 December 2026

Status: **contracts published on Sui testnet on 15 December 2026.** No House exists for the new world yet and no funds have moved. The site cannot place bets until its wallet release ships.

| | |
| --- | --- |
| Package | `0xadd24b4f07dc8fe9f6e03e6128bc1507d7bc13256dab83a4c3cc5399f8d38500` |
| UpgradeCap | `0xd187f4e16802dc19ab911d387de2c30b9219c1f46227b0dcd702fc7511a2a379`, held by the publish wallet |
| Publish digest | `7GdA8FHh6HSEKtCJBtFx1hbCmyik9a4skE5pN7S4Yc3Y` |
| Publish wallet | `0x177583b2ee07dc6ce8056e49fda83637c996b9143adf651a8de5ebe03699b91a`, signed on DGX2 |
| Cost | 1.82 SUI |

Verified on chain after publishing (`onchain.json`): the transaction succeeded from the publish wallet, the package has 31 modules and links only `0x1`, `0x2`, core and character, and the UpgradeCap belongs to the publish wallet. `cradleos_casino/Published.toml` carries the `[published.live]` entry; the Cycle 7 entry is kept.

## What changed
The Cycle 7 package (`0x9628fb3b5c589d627d2127581e0c3eb46c3af1f0c1171ce78d0992aebaedbec3`) required a `world::character::Character` whose address was the sender. That type does not exist in Cycle 8. A character is now a `core::entity::Entity` carrying the `character::identity` component.

- `Move.toml` depends on `core` and `character` from world-contracts v1.1.31 (commit `10a77a50d85fb1d431e4df808741034997c1a160`), environment `live` (Stillness, chain `4c78adac`).
- All 30 game modules take `character: &Entity`. No odds, payout, randomness or house accounting changed.
- `house::assert_character` requires `character::identity::owner(entity) == sender`, plus the existing ban check. An entity with no identity aborts inside the world package.
- `test_fixture.move` creates and deletes a real character through the world's admin request flow. Two gate tests were added in `coinflip.move`: another player's character, and an entity with no identity.

## Evidence
- `sui move test -e live` with Sui 1.86.0: 179 of 179 passed (run by the author and again by the reviewer).
- Unsigned publish dry run on Sui testnet: success, 31 modules, about 1.82 SUI. Linked packages are only `0x1`, `0x2`, core `0x69391a9f…3c68` and character `0xb7e1d000…9c12`.
- Independent review (Opus 5.5): GO with conditions, no blockers. The gate was checked against both the source and the on-chain bytecode; no path forges a character without the world admin.

## Publish (run once on 15 December; do not run again)
```sh
cd cradleos_casino
~/.local/sui-1.86.0/sui client --client.env live publish --gas-budget 2500000000 .
```
The client environment alias must be named `live` and point at Sui testnet; the publish environment is taken from that alias. Publisher: `0x177583b2ee07dc6ce8056e49fda83637c996b9143adf651a8de5ebe03699b91a`. After publishing, record the package ID, UpgradeCap and `[published.live]` entry, and verify the linked packages on chain.

## Conditions before a House is funded
1. `house::create` is live immediately. Create it with a small seed and deliberate bet limits, or pause it in the same transaction. Unpause only after a test wager from a real Stillness character.
2. Amounts are in 9-decimal units: 25 EVE is `25_000_000_000`. Coin type: `0x6650288590f434ffcd4d12b00486980cfd686d70da31c72e115847b199dea363::EVE::EVE`.
3. Decide who holds the `HouseAdminCap` (it can withdraw the whole bank, with no timelock) and keep the UpgradeCap. If the world later migrates the entity or identity version, new wagers stop until the casino is upgraded against the new world; funds are not at risk.
4. Pin the canonical House ID in the frontend. `house::create` is public, so anyone can create a look-alike House.
5. The frontend must pass the character's shared entity ID and handle a wallet that owns more than one character.

## Custody
- Signed on DGX2 under section 8 of `cradleos-dapp/FRESH_DEPLOY_PROTOCOL.md`, as the operator directed on 15 December. Evidence: `dgx2-signing-proof.json`, `custody.json`, `publish-dryrun.txt`, `publish.txt`.
- **DGX2's keystore is the only verified copy of the publish wallet's key.** The Jetson2 backup last produced a signature on 30 October and was unreachable on 15 December. That wallet holds every CradleOS UpgradeCap and admin capability. Re-verify the backup when Jetson2 returns, and arrange a second copy or a multisig.

## Still open
- **House.** None exists. No CradleOS wallet holds new-world EVE; the operator wants the donation path kept, so the House can be funded by donation once the site can reach it.
- **Site.** Wallet connect, the casino screens and the donation panel must be wired to the new package and a pinned House ID.

## Not verified
Live admin list membership; a full bytecode match of every core module; the frontend transaction path; a real wager on chain. Multi-step games gate only the opening wager, as in Cycle 7.

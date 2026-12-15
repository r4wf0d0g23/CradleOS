# Sigils client reference checks

This pipeline qualifies **Stillness build 3849587** (the 15 December patch; the launch build was 3847335), not any installation labelled Cycle 8. After a client patch, update the build, launcher-manifest hash and start-file hash together in `stage.py`, `decode.py` and `telemetry.py`, the data directory names in the site, and re-run everything below into a new run directory. It pins the launcher manifest; it cross-checks the start file and resource indexes against it, then checks individual app readers and data bytes against their matching rows. The unused creation hardpoint reader has no corresponding table in the resource manifest. Do not substitute another build's table.

Run on the prepared DGX host from the canonical checkout. Set `RUN` to a **new, private** directory. The launcher and game do not need to run. The private Wine/Python harness must be available, display 96 free, and the current client cache complete. Host Python needs Pillow. Do not run two decoders concurrently. No game profile, wallet nor signing key is needed.

```sh
umask 077
python3 -B datamine/sigils/stage.py "$RUN/native-qualified"
python3 -B "$RUN/native-qualified/run.py" decode.py
python3 -B datamine/sigils/scrub.py "$RUN/native-qualified" "$RUN/verified-data"
python3 -B datamine/sigils/reference_pack.py "$RUN" "$RUN/reference-pack"
python3 -B datamine/sigils/validate.py "$RUN"
```

Only current-reader native joins or verified official API URLs may supply an item's art. A blank art field means no proven mapping. The general UI and Frontier library are reference artwork, not items. Keep original CCP artwork private pending any publication review. Native values and recipe definitions are base data; neither their presence nor their quantities establish game availability, fitted stats or actual production.

For local telemetry, run `python3 -B datamine/sigils/telemetry.py "$RUN/telemetry/aggregate.jsonl" --samples 288`. Each five-minute sample contains **cumulative** local post-install Gamelog categories and separate world/genesis-checked index counts. Do not sum across samples. This does not consume chat, launcher logs, F5 clipboard data, session IDs, wallets or event payloads. A missing fresh gameplay sample is not proof that no one played. The bounded user service is `cradleos-sigils-telemetry-window`; stop it with `systemctl --user stop cradleos-sigils-telemetry-window`. New builds require requalification.

## Published reference data

`export_game_data.py` writes the site's Cycle 8 dataset and icon index from the same verified run:

```sh
python3 -B datamine/sigils/export_game_data.py --run "$RUN" \
  --baseline-types "$BASELINE/native-3693609/decoded/types.json" \
  --out cradleos-dapp/public/data/game-data-cycle8-3849587 \
  --icons-out cradleos-dapp/public/data/icons-cycle8-3849587
```

**Only current content is exported.** An item is included only if the build 3849587 client flags its type as published **and** this build uses it: a current schema, creation template, module or part references it; it can fill a trait input of a current schema (by an explicit trait, or because its property ranges meet every trait on that input); a current module accepts its group as a charge; or it is newly published in this build and is not an NPC. Neither the published flag nor a material row is enough: 231 published World API types (old structure build sites, retired ores and ammunition, placeholder commodities) have no such use. The exporter fails if a current trait input has no current material or if an excluded type could fill one. Recipe-keyed rule tables are limited to exported schemas.

This is a static reading of client files. It cannot see server loot, drop, spawn or reward tables, so an excluded item may still be obtainable in play and an included one is not proven obtainable. A schema is included only if a published facility lists it and every typed input and output is published. The World API supplies official values for included items; it never adds an item (on 15 December it still listed 23 types the client no longer publishes, and no ships). Full client catalogs, client text and legacy definitions are not published. `meta.json` records the excluded counts.

Both output directories must not exist. The exporter re-verifies the launcher manifest, decoder receipt and every decoded table hash, captures the raw official type list once as `$RUN/api-types.raw` with its hash, and refuses unconstrained or unknown schema references. Cycle 8 schemas may take an input by volume instead of quantity and may carry a yield rule or entitlement; these are passed through unevaluated. The published-type delta is counted against the Cycle 7 build 3693609 decoded types and is the only use of prior-cycle data.

Item icons are joined by type ID only: explicit icon ID, then the exact graphic thumbnail. The client's `uniqueitemplaceholder.png` and `ph_` stand-in graphics are reported as no icon. No external or library art is published. `vite.config.mts` publishes exactly these two directories; the app validates build, cycle and world before rendering either. Re-run `npm test` after an export: the contract tests read the exported files.

Other private outputs of this pipeline are not published or loaded by CradleOS. F5/client parity and signed flows have separate verification gates.

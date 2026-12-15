"""Publish derived build 3849587 reference JSON and an ID-joined icon index.

Only content with a use in the Cycle 8 client is exported: schemas that a published
facility can run with published inputs and outputs, and published types that such a
schema or creation table references, that can fill a trait input of such a schema,
that a current module accepts as a charge, or that are newly published (NPCs excepted).
The World API list is used for official values of those items, never to add items.
Reads only the launcher-verified private run. Never copies a Cycle 7 output and
never joins artwork by item name. Placeholder client art is reported as missing.
"""
import argparse
import hashlib
import json
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from stage import APP_HASH, BUILD, CLIENT, cache_read, manifest, sha

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cycle7"))
from extract_game_data import build_strings, decode_events, loads, official_types
from export_icons import resolve_icon, verify_png

WORLD = "0x69391a9f041505d76bca1377f013a71c3330512925a2ba8b66585cd459a63c68"
HEAD = {"schemaVersion": 2, "cycle": 8, "server": "Stillness", "world": WORLD, "build": BUILD}
API = "https://world-api-stillness.live.pub.evefrontier.com/v2/types?limit=1000"
PATCH = {"version": "0.8.0.0", "date": "2026-12-15", "changes": [],
         "url": "https://evefrontier.com/en/news/patch-notes-founder-access-0-8-0-0-sigils"}
BASELINE = "3693609"
PLACEHOLDER = "res:/ui/texture/icons/miscitems/uniqueitemplaceholder.png"
NPC_CATEGORY = 11
CHARGE_GROUP_ATTRIBUTES = {604, 605, 606, 609, 610}  # chargeGroup1..5
RECIPE_RULE_TABLES = ("recipederivationwiring", "recipeoutputtransform", "recipeoutputtransformbreakpoint",
                      "recipeoutputtransformsource", "recipeoutputyieldbreakpoint", "recipeoutputyieldsource")
NOTICE = """EVE Frontier client artwork © Fenris Creations All rights reserved.
Extracted from Stillness / Cycle 8 / client build 3849587 for CradleOS companion UI use.
These original game assets are not covered by CradleOS's MIT code license.
This pack does not grant a license to third-party artwork or imply Fenris Creations endorsement.
No raw executables, credentials, or client databases are distributed here.
"""


def need(ok, label):
    if not ok:
        raise ValueError(label)


def digest(path):
    return sha(path.read_bytes())


def evidence(root):
    proof = json.loads((root / "inputs.json").read_text())
    receipt = json.loads((root / "last-run.json").read_text())
    info = json.loads((root / "decode-summary.json").read_text())
    need(proof["build"] == info["build"] == BUILD and proof["namespace"] == "Stillness/Cycle8"
         and proof["manifests"]["index_stillness.txt"] == APP_HASH and receipt["exit"] == 0
         and receipt["cleaned"] and receipt["inputsUnchanged"]
         and receipt["inputsSha256"] == info["inputsSha256"] == digest(root / "inputs.json")
         and receipt["scriptSha256"] == digest(Path(__file__).with_name("decode.py"))
         and set(info["tables"]) == set(proof["pairs"].values()), "Native evidence mismatch")
    for name, expected in proof["manifests"].items():
        need(digest(CLIENT / name) == expected == digest(root / "manifests" / name), "Client or staged manifest changed")
    for entry in proof["files"]:
        need(digest(root / entry["file"]) == entry["sha256"], "Changed staged input")
    tables = {}
    for name, meta in info["tables"].items():
        raw = (root / "decoded" / (name + ".json")).read_bytes()
        need(sha(raw) == meta["sha256"], "Wrong decoded table " + name)
        tables[name] = json.loads(raw)
        need(len(tables[name]) == meta["records"], "Wrong row count " + name)
    return proof, info, tables


def fetch(url, limit):
    with urllib.request.urlopen(url, timeout=30) as response:
        need(response.status == 200 and response.url == url, "Unexpected response " + url)
        raw = response.read(limit + 1)
    need(len(raw) <= limit, "Oversize response")
    return raw


def api_types(run):
    raw_path, proof_path = run / "api-types.raw", run / "api-types.proof.json"
    if not raw_path.exists():
        raw = fetch(API, 8_000_000)
        raw_path.write_bytes(raw)
        proof_path.write_text(json.dumps({"url": API, "fetchedAt": datetime.now(timezone.utc).isoformat(),
                                          "bytes": len(raw), "sha256": sha(raw)}, indent=2))
    proof = json.loads(proof_path.read_text())
    raw = raw_path.read_bytes()
    need(sha(raw) == proof["sha256"] and proof["url"] == API, "Changed API capture")
    return {str(row["id"]): row for row in official_types(json.loads(raw))}, proof


def creation_types(value, found):
    if isinstance(value, dict):
        for key, child in value.items():
            if key in ("type_id", "exterior_type_id") and type(child) is int:
                found.add(str(child))
            else:
                creation_types(child, found)
    elif isinstance(value, list):
        for child in value:
            creation_types(child, found)


def clean(text):
    return re.sub(r"<[^>]*>", "", re.sub(r"<br\s*/?>", "\n", text or "", flags=re.I))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--baseline-types", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--icons-out", type=Path, required=True)
    args = parser.parse_args()
    need(not args.out.exists() and not args.icons_out.exists(), "Use fresh output directories")
    root = args.run / "native-qualified"
    proof, info, tables = evidence(root)
    strings, _, _ = build_strings(loads((root / "data/localization_fsd_en-us.pickle").read_bytes()))
    events = decode_events((root / "data/eventtypes.static").read_bytes())
    api, api_proof = api_types(args.run)
    types, groups = tables["types"], tables["groups"]
    published = {key for key, row in types.items() if row.get("published")}

    def text(message):
        return strings.get(str(message))

    # A schema is current only if a published facility lists it and every typed input and output is published.
    sites = {}
    for facility, value in tables["recipefacilities"].items():
        for x in value["recipes"]:
            sites.setdefault(str(x["recipeID"]), []).append({"typeID": int(facility), "maxMultiplier": x["maxMultiplier"]})
    recipes, schema_types, unplaced, unpublished = [], set(), 0, 0
    for key in sorted(tables["recipe"], key=int):
        linked = {str(x["typeID"]) for x in tables["recipeinput"][key]["inputs"] if "typeID" in x}
        linked |= {str(x["typeID"]) for x in tables["recipeoutput"][key]["outputs"]}
        linked |= {str(x["typeID"]) for x in sites.get(key, [])}
        if key not in sites:
            unplaced += 1
        elif not linked <= published:
            unpublished += 1
        else:
            recipes.append(key)
            schema_types |= linked

    baseline = json.loads(args.baseline_types.read_text())
    was = {key for key, row in baseline.items() if row.get("published")}
    added, removed = published - was, was - published
    changed = [key for key in published & was if types[key] != baseline[key]]
    # Being published is not enough: Cycle 7 carry-overs stay flagged after their facilities and recipes are gone.
    # An item needs a use in this build: a current schema, a creation table, or first publication (NPCs excepted).
    npc = {key for key in added if groups[str(types[key]["groupID"])].get("categoryID") == NPC_CATEGORY}
    reference = schema_types | (added - npc)
    reference |= set(tables["creation_modules"]) | set(tables["creation_parts"])
    creation_types(tables["creation_templates"], reference)

    # Materials: a type counts only if it can fill a trait input of a current schema, either by an explicit
    # trait or because its property ranges meet every trait on that input. A material row alone is not a use.
    slots = set()
    for key in recipes:
        traits = tables["recipeinputtrait"].get(key, {}).get("traits", [])
        for x in tables["recipeinput"][key]["inputs"]:
            wanted = tuple(sorted(y["traitID"] for y in traits if y["inputIndex"] == x["inputIndex"]))
            if "typeID" not in x and wanted:
                slots.add(wanted)
    wanted_traits = {trait for slot in slots for trait in slot}

    def meets(key, trait):
        ranges = {p["propertyID"]: p for p in tables["neotypeproperty"].get(key, {}).get("properties", [])}
        limits = tables["traitproperty"].get(str(trait), {}).get("properties", [])
        for limit in limits:
            have = ranges.get(limit["propertyID"])
            if have is None:
                return False
            if "minValue" in limit and have.get("maxValue", have["minValue"]) < limit["minValue"]:
                return False
            if "maxValue" in limit and have["minValue"] > limit["maxValue"]:
                return False
        return bool(limits)

    def fills(key, slot):
        explicit = {x["traitID"] for x in tables["neotypetrait"].get(key, {}).get("traits", [])}
        return bool(explicit & set(slot)) or all(meets(key, trait) for trait in slot)

    materials = {key for key in set(tables["neotypeproperty"]) | set(tables["neotypetrait"])
                 if any(fills(key, slot) for slot in slots)}
    current = (reference | materials) & published
    # Charges: a published type whose group a current module names as an accepted charge group.
    charge_groups = {int(x["value"]) for key in current for x in tables["typedogma"].get(key, {}).get("dogmaAttributes", [])
                     if x["attributeID"] in CHARGE_GROUP_ATTRIBUTES}
    current |= {key for key in published if types[key].get("groupID") in charge_groups}
    for slot in slots:
        need(any(fills(key, slot) for key in current), "Trait input has no current material")
    need(not any(fills(key, slot) for key in published - current for slot in slots), "Excluded type fills a current input")

    categories = {str(row["categoryId"]): row["categoryName"] for row in api.values()}
    items = []
    for key in sorted(current, key=int):
        native, official = types[key], api.get(key)
        group = groups[str(native["groupID"])]
        items.append({
            "id": int(key),
            "name": text(native.get("typeNameID")) or f"Unnamed type #{key}",
            "description": clean(text(native.get("descriptionID"))),
            "group": text(group.get("groupNameID")),
            "category": categories.get(str(group.get("categoryID")), f"Category {group['categoryID']}"),
            "mass": native.get("mass"),
            "volume": native.get("volume"),
            "quantityKind": native.get("quantityKind"),
            "published": native["published"],
            "reference": True,
            "clientRecord": True,
            "api": {field: official[field] for field in ("name", "mass", "volume", "categoryName", "groupName")} if official else None,
        })

    units = {key: {"name": row["name"], "label": text(row.get("displayNameID")), "description": text(row.get("descriptionID"))}
             for key, row in tables["dogmaunits"].items()}
    definitions = {key: {"name": row["name"], "label": text(row.get("displayNameID")), "unitID": row.get("unitID")}
                   for key, row in tables["dogmaattributes"].items()}
    for row in definitions.values():
        need(row["unitID"] is None or str(row["unitID"]) in units, "Attribute unit missing")
    attributes = {key: [{"id": x["attributeID"], "value": x["value"]} for x in row.get("dogmaAttributes", [])]
                  for key, row in tables["typedogma"].items() if key in current}
    for values in attributes.values():
        need(len({x["id"] for x in values}) == len(values) and all(str(x["id"]) in definitions for x in values), "Attribute link")

    schemas = []
    for key in recipes:
        row = tables["recipe"][key]
        traits = tables["recipeinputtrait"].get(key, {}).get("traits", [])
        inputs = [{"index": x["inputIndex"], "typeID": x.get("typeID"), "quantity": x.get("quantity"), "volume": x.get("volume"),
                   "traits": [y["traitID"] for y in traits if y["inputIndex"] == x["inputIndex"]]}
                  for x in tables["recipeinput"][key]["inputs"]]
        outputs = [{"index": x["outputIndex"], "typeID": x["typeID"], "quantity": x["quantity"], "yieldRule": x.get("yieldOp")}
                   for x in tables["recipeoutput"][key]["outputs"]]
        for x in inputs:
            need(x["typeID"] is not None or x["traits"], "Unconstrained input")
            need((x["quantity"] is None) != (x["volume"] is None), "Input needs exactly one amount")
        schemas.append({"id": int(key), "name": text(row.get("nameID")) or row["name"], "kind": row["recipeType"],
                        "duration": row["duration"], "entitlement": row.get("access", {}).get("entitlement"),
                        "inputs": inputs, "outputs": outputs, "facilities": sites[key]})
    need(schema_types <= current, "Schema type outside the catalog")
    properties = {key: {**row, "label": text(row.get("nameID")) or row["name"]} for key, row in tables["property"].items()}
    for row in properties.values():
        need(row.get("unitID") is None or str(row["unitID"]) in units, "Property unit missing")
    chemistry = {
        "schemas": schemas,
        "traits": {key: {"name": text(row.get("nameID")) or row["name"], "internalName": row["name"],
                         "properties": tables["traitproperty"].get(key, {}).get("properties", [])}
                   for key, row in tables["trait"].items()},
        "properties": properties, "units": units,
        "neotypes": {key: row for key, row in tables["neotypeproperty"].items() if key in current},
    }

    # Icons: ID joins against the manifest-bound cache only. No names, no prior-cycle or external art.
    index = [manifest((root / "manifests/stillness" / name).read_bytes()) for name in ("resfileindex.txt", "resfileindex_Windows.txt")]
    rows = dict(index[0])
    for key, row in index[1].items():
        need(key not in rows or rows[key][1:4] == row[1:4], "Ambiguous cross-manifest resource")
        rows[key] = row
    assets, sources = {}, {}

    def client_asset(source):
        if source not in sources:
            row = rows[source]
            payload = cache_read(row)
            width, height = verify_png(payload, row)
            file = f"assets/{sha(payload)}.png"
            assets[file] = payload
            sources[source] = {"asset": file, "bytes": len(payload), "sha256": sha(payload), "md5": row[2], "width": width, "height": height}
        return sources[source]["asset"]

    type_icons, placeholders = {}, 0
    for item in items:
        key = str(item["id"])
        entry = {"name": item["name"], "apiPublished": key in api, "asset": None, "source": None}
        source, resolution = resolve_icon(types[key], tables["iconids"], tables["graphicids"], rows)
        # The shared placeholder icon and "ph_" stand-in graphics are not item art.
        if source and (source == PLACEHOLDER or "/ph_" in source):
            placeholders += 1
            source, resolution = None, {"reason": "Client ships placeholder artwork only"}
        if source:
            entry.update(asset=client_asset(source), source=source, **resolution)
        else:
            entry.update(resolution)
        type_icons[key] = entry
    icon_manifest = {"schemaVersion": 1, "build": BUILD, "cycle": 8, "world": WORLD, "server": "Stillness", "name": "Sigils",
                     "types": type_icons, "ui": {}, "library": {},
                     "counts": {"types": len(type_icons), "resolved": sum(x["asset"] is not None for x in type_icons.values()),
                                "ui": 0, "library": 0, "assets": len(assets), "assetBytes": sum(map(len, assets.values()))}}

    files = {}

    def encode(data):
        return json.dumps({**HEAD, **data}, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()

    outputs = {
        "catalog": {"items": items},
        "chemistry": chemistry,
        "attributes": {"types": attributes, "definitions": definitions, "units": units},
        "events": {"events": events},
        "chemistry-rules": {"tables": {
            name: {key: row for key, row in table.items() if key in recipes} if name in RECIPE_RULE_TABLES else table
            for name, table in tables.items() if name.startswith(
                ("propertyderivation", "recipederivation", "recipeoutputtransform", "recipeoutputyield", "propertycube"))}},
        "changes": {"latestPatch": PATCH["version"], "baselineBuild": BASELINE,
                    "typeDelta": {"added": len(added), "removed": len(removed), "changed": len(changed)}, "patches": [PATCH]},
    }
    encoded = {name: encode(data) for name, data in outputs.items()}
    for name, raw in encoded.items():
        need(len(raw) < 25_000_000, "Oversize " + name)
        files[name] = {"bytes": len(raw), "sha256": sha(raw)}
    icon_raw = (json.dumps(icon_manifest, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    excluded = {"publishedTypesOutsideCatalog": len(published - current), "apiTypesNotPublishedByClient": len(set(api) - published),
                "publishedApiTypesWithoutCurrentUse": len((set(api) & published) - current),
                "materialsNoCurrentSchemaAccepts": len(((set(tables["neotypeproperty"]) | set(tables["neotypetrait"])) & published) - current),
                "schemasWithoutFacility": unplaced, "schemasWithUnpublishedTypes": unpublished,
                "typesNoLongerPublished": len(removed)}
    encoded["meta"] = encode({
        "snapshotDate": "2026-12-15", "latestPatch": PATCH["version"],
        "counts": {"items": len(items), "apiItems": sum(item["api"] is not None for item in items), "schemas": len(schemas),
                   "traits": len(tables["trait"]), "properties": len(properties), "events": len(events)},
        "excluded": excluded,
        "files": files,
        "provenance": {"inputsSha256": digest(root / "inputs.json"), "appManifestSha256": APP_HASH,
                       "manifests": proof["manifests"], "decoderSha256": digest(Path(__file__).with_name("decode.py")),
                       "exporterSha256": digest(Path(__file__)), "nativeTables": info["tables"], "officialApi": api_proof,
                       "baselineBuild": BASELINE, "baselineTypesSha256": digest(args.baseline_types),
                       "iconManifestSha256": sha(icon_raw), "unpairedReaders": proof["unpaired"],
                       "scope": "Types the build 3849587 client publishes and schemas a published facility lists. "
                                "Live availability, effective fitted stats and variant yield evaluation unverified."},
    })
    args.out.mkdir(parents=True)
    for name, raw in encoded.items():
        (args.out / (name + ".json")).write_bytes(raw)
    (args.icons_out / "assets").mkdir(parents=True)
    for file, payload in assets.items():
        (args.icons_out / file).write_bytes(payload)
    (args.icons_out / "manifest.json").write_bytes(icon_raw)
    (args.icons_out / "NOTICE.txt").write_text(NOTICE)
    (args.icons_out / "provenance.json").write_text(json.dumps({
        "extractedAt": datetime.now(timezone.utc).isoformat(), "build": BUILD, "world": WORLD,
        "manifests": proof["manifests"], "inputsSha256": digest(root / "inputs.json"), "exporterSha256": digest(Path(__file__)),
        "manifestSha256": sha(icon_raw), "placeholderTypes": placeholders, "sources": sources,
        "scope": "Source PNGs, not re-renders, for types the client publishes. Not proof of gameplay availability.",
        "resolution": "Explicit type.iconID first; otherwise exact graphic iconInfo folder / graphicID_128.png, then _64.png. Client placeholder art is reported as missing. No name joins, external art or prior-cycle fallback.",
    }, separators=(",", ":")) + "\n")
    print(json.dumps({"counts": json.loads(encoded["meta"])["counts"], "excluded": excluded, "icons": icon_manifest["counts"],
                      "placeholders": placeholders, "delta": outputs["changes"]["typeDelta"],
                      "bytes": {k: v["bytes"] for k, v in files.items()}}, indent=1))


if __name__ == "__main__":
    main()

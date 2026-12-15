"""Produce private build-scoped catalog, icon and aggregate telemetry receipts."""
import argparse
import json
import re
import sys
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from stage import APP_HASH, BUILD, CLIENT, cache_read, manifest, sha

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"cycle7"))
from extract_game_data import build_strings, decode_events, loads, official_types
from export_icons import resolve_icon, verify_png

def write(path, value):
    path.write_text(json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(",",":"))+"\n")

def read_table(root, summary, name):
    raw = (root/"decoded"/(name+".json")).read_bytes()
    if sha(raw) != summary[name]["sha256"]:
        raise ValueError("Wrong decoded table "+name)
    result = json.loads(raw)
    if len(result) != summary[name]["records"]:
        raise ValueError("Wrong decoded row count")
    return result

def gameplay():
    directory = CLIENT.parents[1]/"users/rawdata/Documents/Frontier/logs/Gamelogs"
    start = (CLIENT/"stillness/start.ini").stat().st_mtime
    if not directory.is_dir():
        return {"status":"source unavailable"}
    files = [path for path in directory.glob("*.txt") if path.is_file() and not path.is_symlink()]
    fresh = [path for path in files if path.stat().st_mtime >= start]
    categories = Counter()
    classes = {"combat","notify","warning","info","error","combatnotify","bounty"}
    for path in fresh:
        raw = path.read_bytes()
        encoding = "utf-16" if raw.startswith((b"\xff\xfe",b"\xfe\xff")) else "utf-8-sig"
        for stamp, category in re.findall(r"^\[\s*(\d{4}\.\d\d\.\d\d \d\d:\d\d:\d\d)\s*\]\s*\(([A-Za-z]+)\)",raw.decode(encoding,errors="replace"),re.M):
            try:
                event_time = datetime.strptime(stamp,"%Y.%m.%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
            except ValueError:
                continue
            if start <= event_time <= datetime.now(timezone.utc).timestamp():
                categories[category.lower() if category.lower() in classes else "other"] += 1
    return {"scope":"local Gamelogs only; post-install UTC timestamps are not proof of build per event","filesAfterInstall":len(fresh),"timestampedEventsAfterInstall":sum(categories.values()),"categoryCounts":dict(categories),"latestFileUtc":datetime.fromtimestamp(max(path.stat().st_mtime for path in files),timezone.utc).isoformat() if files else None}

def run(root,dest):
    proof = json.loads((root/"inputs.json").read_text())
    receipt = json.loads((root/"last-run.json").read_text())
    info = json.loads((root/"decode-summary.json").read_text())
    if not (proof["build"]==info["build"]==BUILD and proof["namespace"]=="Stillness/Cycle8" and proof["manifests"]["index_stillness.txt"]==APP_HASH and receipt["cleaned"] and receipt["inputsUnchanged"] and receipt["exit"]==0 and receipt["inputsSha256"]==info["inputsSha256"]==sha((root/"inputs.json").read_bytes()) and receipt["scriptSha256"]==sha(Path(__file__).with_name("decode.py").read_bytes()) and set(info["tables"])==set(proof["pairs"].values())):
        raise ValueError("Native evidence mismatch")
    for name,expected in proof["manifests"].items():
        if sha((CLIENT/name).read_bytes())!=expected or sha((root/"manifests"/name).read_bytes())!=expected:
            raise ValueError("Client or staged manifest changed")
    for entry in proof["files"]:
        if sha((root/entry["file"]).read_bytes())!=entry["sha256"]:
            raise ValueError("Changed staged input")
    if dest.exists():
        raise ValueError("Use a fresh output directory")
    dest.mkdir(mode=0o700,parents=True)
    (dest/"assets").mkdir()
    url = "https://world-api-stillness.live.pub.evefrontier.com/v2/types?limit=1000"
    with urllib.request.urlopen(url,timeout=20) as response:
        if response.status!=200 or response.url!=url:
            raise ValueError("Catalog source mismatch")
        raw=response.read()
    catalog = official_types(json.loads(raw))
    write(dest/"catalog.json",catalog)
    write(dest/"events.json",decode_events((root/"data/eventtypes.static").read_bytes()))
    strings,total,excluded = build_strings(loads((root/"data/localization_fsd_en-us.pickle").read_bytes()))
    write(dest/"strings.json",strings)
    maps = [manifest((root/"manifests/stillness"/name).read_bytes()) for name in ("resfileindex.txt","resfileindex_Windows.txt")]
    rows = dict(maps[0])
    for key,row in maps[1].items():
        if key in rows and rows[key][1:4]!=row[1:4]:
            raise ValueError("Ambiguous cross-manifest resource")
        rows[key] = row
    sources, failures = {}, {}
    def icon(key):
        if key in sources: return sources[key]["sha256"]
        if key in failures: return None
        row = rows[key]
        payload = cache_read(row)
        try: width,height = verify_png(payload,row)
        except (ValueError,OSError) as error:
            failures[key]=str(error)
            return None
        digest = sha(payload)
        (dest/"assets"/(digest+".png")).write_bytes(payload)
        sources[key]={"sha256":digest,"width":width,"height":height}
        return digest
    tables = info["tables"]
    types,graphics,icons = [read_table(root,tables,name) for name in ("types","graphicids","iconids")]
    library = [key for key in sorted(rows) if key.startswith(("res:/ui/texture/eveicon/","res:/ui/texture/icons/frontier/")) and key.endswith(".png")]
    for key in library: icon(key)
    mappings = {}
    for item in catalog:
        key=str(item["id"])
        source,method = resolve_icon(types[key],icons,graphics,rows) if key in types else (None,{"reason":"No native type"})
        digest = icon(source) if source else None
        mappings[key] = {"source":source,"sha256":digest,**method}
    write(dest/"icons.json",{"build":BUILD,"sources":sources,"types":mappings,"unusable":failures,"notice":"Original artwork belongs to CCP."})
    results = {"build":BUILD,"world":"0x69391a9f041505d76bca1377f013a71c3330512925a2ba8b66585cd459a63c68","cycle":8,"observedAt":datetime.now(timezone.utc).isoformat(),"appManifestSha256":APP_HASH,"manifests":proof["manifests"],"catalogUrl":url,"apiResponseSha256":sha(raw),"apiTypes":len(catalog),"nativeMatched":sum(str(item["id"]) in types for item in catalog),"iconMatched":sum(bool(item["sha256"]) for item in mappings.values()),"libraryPngReferences":len(library),"libraryVerified":sum(key in sources for key in library),"uniquePngs":len(list((dest/"assets").glob("*.png"))),"unusableIcons":len(failures),"nativeRecords":{name:entry["records"] for name,entry in tables.items()},"verifiedInputs":len(proof["files"]),"unpaired":proof["unpaired"],"englishStrings":len(strings),"eventDefinitions":len(json.loads((dest/"events.json").read_text())),"gameplay":gameplay()}
    for name in ("icons","catalog","events","strings"):
        results.setdefault("outputSha256",{})[name]=sha((dest/(name+".json")).read_bytes())
    write(dest/"receipt.json",results)
    print(json.dumps(results,indent=2))

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("root",type=Path)
    parser.add_argument("dest",type=Path)
    args=parser.parse_args()
    run(args.root,args.dest)

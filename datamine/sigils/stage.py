"""Stage only launcher-verified build 3847335 inputs into a fresh research directory."""
import argparse
import configparser
import csv
import hashlib
import json
import re
import shutil
from pathlib import Path

BUILD = "3847335"
APP_HASH = "81618c97d25c82030bfd266ab78b1b1129d2407c03e56f928db250a34ce4b498"
TOOLS = Path(__file__).resolve().parent
CLIENT = Path.home() / "frontier-client/launcher/fex-linux/wineprefix/drive_c/CCP/EVE Frontier"
WORKSPACE = TOOLS.parents[3]
HARNESS = WORKSPACE / ".tmp/openclaw-spikes/cycle7-native-correlation"

def sha(payload):
    return hashlib.sha256(payload).hexdigest()

def checked(payload, row):
    if len(payload) != int(row[3]) or hashlib.md5(payload).hexdigest() != row[2]:
        raise ValueError("Resource mismatch: " + row[0])
    return payload

def manifest(raw):
    rows = list(csv.reader(raw.decode().splitlines()))
    result = {row[0].lower(): row for row in rows}
    if len(result) != len(rows):
        raise ValueError("Duplicate resource")
    return result

def cache_read(row):
    if not re.fullmatch(r"[0-9a-f]{2}/[0-9a-f_]+", row[1]):
        raise ValueError("Bad cache reference")
    root = (CLIENT / "ResFiles").resolve()
    path = (root / row[1]).resolve()
    if not path.is_relative_to(root):
        raise ValueError("Cache path mismatch")
    return checked(path.read_bytes(), row)

def stage(dest):
    if dest.exists():
        raise ValueError("Use a fresh staging destination")
    names = ["index_stillness.txt", "stillness/start.ini", "stillness/resfileindex.txt", "stillness/resfileindex_Windows.txt"]
    snap = {name: (CLIENT / name).read_bytes() for name in names}
    if sha(snap[names[0]]) != APP_HASH:
        raise ValueError("Unreviewed launcher manifest")
    app = manifest(snap[names[0]])
    for name in names[1:]:
        checked(snap[name], app["app:/" + Path(name).name.lower()])
    cfg = configparser.ConfigParser()
    cfg.read_string(snap[names[1]].decode())
    if [cfg["main"][key] for key in ("build","sync","codename","branch")] != [BUILD,BUILD,"cycle-8","//frontier/cycle-8"]:
        raise ValueError("Not reviewed Stillness build")
    resources = manifest(snap[names[2]])
    dest.mkdir(mode=0o700, parents=True)
    shutil.copytree(HARNESS / "runtime", dest / "runtime", ignore=shutil.ignore_patterns("*Loader.pyd","python3*.dll","__pycache__"))
    shutil.copy2(HARNESS / "run.py", dest / "run.py")
    shutil.copy2(TOOLS / "decode.py", dest / "decode.py")
    files, pairs, unpaired = [], {}, []
    def put(relative, payload, row):
        path = dest / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(checked(payload,row))
        files.append({"file":relative,"virtual":row[0],"bytes":len(payload),"sha256":sha(payload),"md5":row[2]})
    known = {"types","groups","typedogma","dogmaattributes","dogmaunits","graphicids","industry_blueprints","industry_facilities","typematerials","iconids"}
    for row in app.values():
        name = Path(row[0]).name
        if not name.endswith("Loader.pyd"):
            continue
        module, table = name[:-4], name[:-10].lower()
        if table not in known and not table.startswith(("creation_","recipe","trait","property","neotype")):
            continue
        key = "res:/staticdata/" + table + ".fsdbinary"
        if key not in resources and table == "creation_hardpoint_types":
            unpaired.append({"reader":row[0],"absentResource":key})
            continue
        put("runtime/"+name, (CLIENT/"stillness/bin64"/name).read_bytes(),row)
        put("data/"+table+".fsdbinary",cache_read(resources[key]),resources[key])
        pairs[module] = table
    for name in ["python312.dll","python3.dll"]:
        put("runtime/"+name,(CLIENT/"stillness/bin64"/name).read_bytes(),app["app:/bin64/"+name])
    for key in ["res:/staticdata/eventtypes.static","res:/localizationfsd/localization_fsd_en-us.pickle"]:
        put("data/"+Path(key).name,cache_read(resources[key]),resources[key])
    if not known.issubset(pairs.values()):
        raise ValueError("Missing required reader/table")
    for name, payload in snap.items():
        if (CLIENT/name).read_bytes() != payload:
            raise ValueError("Client updated during staging")
        path = dest/"manifests"/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(payload)
    proof = {"build":BUILD,"namespace":"Stillness/Cycle8","files":files,"pairs":pairs,"unpaired":unpaired,"manifests":{name:sha(payload) for name,payload in snap.items()}}
    (dest/"inputs.json").write_text(json.dumps(proof,indent=2))
    print(f"Staged {len(pairs)} table/reader pairs; {len(files)} verified inputs")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dest", type=Path)
    stage(parser.parse_args().dest)

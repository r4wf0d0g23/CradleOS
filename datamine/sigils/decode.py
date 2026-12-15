"""Decode staged tables using their own client build's generated readers."""
import hashlib
import importlib
import json
import math
import os
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def plain(value, depth=0):
    if depth > 32:
        raise ValueError("Unexpected schema depth")
    if value is None or isinstance(value,(str,bool,int)):
        return value
    if isinstance(value,float):
        if not math.isfinite(value):
            raise ValueError("Nonfinite value")
        return value
    if hasattr(value,"items"):
        return {str(key):plain(child,depth+1) for key,child in value.items()}
    if isinstance(value,(list,tuple)) or type(value).__name__ == "list":
        return [plain(child,depth+1) for child in value]
    record = {}
    for key in sorted(name for name in dir(value) if not name.startswith("_")):
        child = getattr(value,key)
        if callable(child):
            raise ValueError("Unexpected method: "+key)
        record[key] = plain(child,depth+1)
    return record

proof = json.loads((root/"inputs.json").read_text())
if (proof["build"],proof["namespace"],proof["manifests"]["index_stillness.txt"]) != ("3847335","Stillness/Cycle8","81618c97d25c82030bfd266ab78b1b1129d2407c03e56f928db250a34ce4b498"):
    raise ValueError("Unreviewed build")
for entry in proof["files"]:
    if digest(root/entry["file"]) != entry["sha256"]:
        raise ValueError("Changed input")
dest = root/"decoded"
dest.mkdir(exist_ok=True)
summary = {}
with os.add_dll_directory(str(root/"runtime")):
    sys.path.insert(0,str(root/"runtime"))
    for module, table in proof["pairs"].items():
        records = importlib.import_module(module).load(str(root/"data"/(table+".fsdbinary")))
        output = dest/(table+".json")
        output.write_text(json.dumps(plain(records),allow_nan=False,sort_keys=True),encoding="utf-8")
        summary[table] = {"records":len(records),"sha256":digest(output)}
        print(table,len(records),flush=True)
(root/"decode-summary.json").write_text(json.dumps({"build":proof["build"],"inputsSha256":digest(root/"inputs.json"),"tables":summary},indent=2))

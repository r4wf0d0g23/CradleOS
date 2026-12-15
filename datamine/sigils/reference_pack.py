"""Build a private pack for the next frontend release; never substitute an old icon."""
import argparse
import io
import json
import shutil
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from PIL import Image
from stage import BUILD, sha
from validate import validate

def official_art(run,catalog):
    destination = run/"api-artwork"
    destination.mkdir(mode=0o700)
    rows=[]
    for item in catalog:
        if not item["iconUrl"]:
            continue
        url = f"https://artifacts.evefrontier.com/types/{item['id']}.png"
        if url!=item["iconUrl"]:
            raise ValueError("Unreviewed artwork endpoint")
        row={"typeId":item["id"],"url":url}
        try:
            with urllib.request.urlopen(url,timeout=15) as response:
                if response.url!=url or response.status!=200:
                    raise ValueError("Artwork response changed")
                payload=response.read(4194305)
                if len(payload)>4194304:
                    raise ValueError("Oversize artwork")
                with Image.open(io.BytesIO(payload)) as image:
                    if image.format!="PNG" or max(image.size)>2048:
                        raise ValueError("Unexpected artwork format")
                    image.verify()
                with Image.open(io.BytesIO(payload)) as image:
                    image.load()
                    if not image.convert("RGBA").getchannel("A").getbbox():
                        raise ValueError("Empty artwork")
                    row.update(status=200,dimensions=image.size,sha256=sha(payload))
                (destination/(row["sha256"]+".png")).write_bytes(payload)
        except urllib.error.HTTPError as error:
            row["status"]=error.code
        rows.append(row)
    data={"catalogSha256":sha((run/"verified-data/catalog.json").read_bytes()),"observedAt":datetime.now(timezone.utc).isoformat(),"source":"Official API URLs; not client mappings","rows":rows}
    (destination/"receipt.json").write_text(json.dumps(data,indent=2))

def pack(run,dest):
    base=run/"verified-data"
    catalog=json.loads((base/"catalog.json").read_text())
    if not (run/"api-artwork").exists():
        official_art(run,catalog)
    validate(run)
    if dest.exists():
        raise ValueError("Choose a fresh pack location")
    dest.mkdir(mode=0o700,parents=True)
    (dest/"assets").mkdir()
    native=json.loads((base/"icons.json").read_text())["types"]
    official={row["typeId"]:row for row in json.loads((run/"api-artwork/receipt.json").read_text())["rows"] if row.get("status")==200 and row.get("sha256")}
    records=[]
    for item in catalog:
        key=item["id"]
        record={"id":key,"name":item["name"],"source":"unresolved","art":None}
        if native[str(key)]["sha256"]:
            digest=native[str(key)]["sha256"]
            record.update(source="client",nativeResource=native[str(key)]["source"])
            source=base/"assets"
        elif key in official:
            digest=official[key]["sha256"]
            record.update(source="official-api",officialUrl=official[key]["url"])
            source=run/"api-artwork"
        else:
            records.append(record)
            continue
        file=digest+".png"
        shutil.copyfile(source/file,dest/"assets"/file)
        record["art"]="assets/"+file
        records.append(record)
    receipt=json.loads((base/"receipt.json").read_text())
    (dest/"items.json").write_text(json.dumps({"build":BUILD,"cycle":8,"world":receipt["world"],"catalogSha256":receipt["outputSha256"]["catalog"],"items":records},sort_keys=True))
    (dest/"NOTICE.txt").write_text("Original artwork belongs to CCP Games. Private reference pack; no redistribution license is asserted.\n")
    for row in records:
        if row["art"] and sha((dest/row["art"]).read_bytes())!=Path(row["art"]).stem:
            raise ValueError("Invalid packaged reference")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("run",type=Path)
    parser.add_argument("dest",type=Path)
    args=parser.parse_args()
    pack(args.run,args.dest)

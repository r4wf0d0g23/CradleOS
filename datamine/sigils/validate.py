"""Independently check shipped-reference coverage; never fill missing mappings by name."""
import hashlib
import io
import json
import sys
from pathlib import Path
from PIL import Image
from stage import BUILD

def digest(payload):
    return hashlib.sha256(payload).hexdigest()

def check(value,label):
    if not value:
        raise ValueError(label)

def validate(run):
    dest=run/"verified-data"
    receipt=json.loads((dest/"receipt.json").read_text())
    check(receipt["build"]==BUILD,"build")
    for name, expected in receipt["outputSha256"].items():
        check(digest((dest/(name+".json")).read_bytes())==expected,name)
    art=json.loads((dest/"icons.json").read_text())
    catalog=json.loads((dest/"catalog.json").read_text())
    api={str(row["id"]):row for row in catalog}
    check(set(api)==set(art["types"]) and len(api)==len(catalog),"membership")
    seen=set()
    for source,entry in art["sources"].items():
        payload=(dest/"assets"/(entry["sha256"]+".png")).read_bytes()
        check(digest(payload)==entry["sha256"],"icon digest")
        with Image.open(io.BytesIO(payload)) as image:
            check(image.format=="PNG" and image.size==(entry["width"],entry["height"]),"dimensions")
            image.verify()
        seen.add(entry["sha256"])
    check(seen=={path.stem for path in (dest/"assets").glob("*.png")},"unreferenced PNG")
    native={key for key,row in art["types"].items() if row["sha256"]}
    for key in native:
        row=art["types"][key]
        check(art["sources"][row["source"]]["sha256"]==row["sha256"],"native source")
    official=json.loads((run/"api-artwork/receipt.json").read_text())
    check(official["catalogSha256"]==receipt["outputSha256"]["catalog"],"API-art catalog")
    supplied={key for key,row in api.items() if row["iconUrl"]}
    check(len(official["rows"])==len(supplied) and {str(row["typeId"]) for row in official["rows"]}==supplied,"API-art membership")
    external=set()
    for row in official["rows"]:
        key=str(row["typeId"])
        check(row["url"]==api[key]["iconUrl"]==f"https://artifacts.evefrontier.com/types/{key}.png","API-art URL")
        if row.get("status")!=200 or not row.get("sha256"):
            continue
        payload=(run/"api-artwork"/(row["sha256"]+".png")).read_bytes()
        check(digest(payload)==row["sha256"],"API-art digest")
        with Image.open(io.BytesIO(payload)) as image:
            check(image.format=="PNG" and list(image.size)==row["dimensions"],"API-art shape")
            image.verify()
        external.add(key)
    base=run/"native-qualified"
    summary=json.loads((base/"decode-summary.json").read_text())
    for table,row in summary["tables"].items():
        payload=(base/"decoded"/(table+".json")).read_bytes()
        check(digest(payload)==row["sha256"] and len(json.loads(payload))==row["records"],table)
    def table(name):
        return json.loads((base/"decoded"/(name+".json")).read_text())
    recipe,inputs,outputs,facilities=map(table,("recipe","recipeinput","recipeoutput","recipefacilities"))
    check(set(recipe)==set(inputs)==set(outputs),"recipe coverage")
    for entry in facilities.values():
        check(all(type(link["recipeID"]) is int and str(link["recipeID"]) in recipe for link in entry["recipes"]),"facility reference")
    result={"build":BUILD,"apiTypes":len(api),"nativeIcons":len(native),"officialOnlyIcons":len(external-native),"combinedIcons":len(native|external),"unresolvedTypeIds":sorted(int(key) for key in set(api)-native-external),"clientPngs":len(seen),"verifiedTables":len(summary["tables"]),"recipesWithInputAndOutputRecords":len(recipe),"facilitiesWithValidRecipeRefs":len(facilities)}
    print(json.dumps(result,indent=2))

if __name__=="__main__":
    validate(Path(sys.argv[1]))

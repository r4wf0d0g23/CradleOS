"""Time-limited local aggregate sampling; no RPC, game input, identities or raw log storage."""
import argparse
import json
import os
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from scrub import gameplay
from stage import APP_HASH, CLIENT, sha

WORLD = "0x69391a9f041505d76bca1377f013a71c3330512925a2ba8b66585cd459a63c68"
GENESIS = "69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD"

def chain_counts(database):
    if not database.is_file():
        return {"status":"index unavailable"}
    with sqlite3.connect(database.as_uri()+"?mode=ro",uri=True,timeout=2) as db:
        db.execute("BEGIN")
        if db.execute("SELECT world,genesis FROM identity").fetchall()!=[(WORLD,GENESIS)]:
            raise ValueError("Wrong telemetry namespace")
        rows = db.execute("SELECT c.stream,c.checkpoint,COUNT(r.digest) FROM cursors c LEFT JOIN records r USING(stream) GROUP BY c.stream,c.checkpoint ORDER BY c.stream").fetchall()
        if [row[0] for row in rows]!=["characters","killmails"] or any(type(row[1]) is not int or row[1]<417847467 for row in rows):
            raise ValueError("Incomplete index")
        return {stream:{"checkpoint":checkpoint,"observed":count} for stream,checkpoint,count in rows}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("output",type=Path)
    parser.add_argument("--samples",type=int,default=1,choices=range(1,289),metavar="1..288")
    args=parser.parse_args()
    database=Path(os.environ.get("XDG_STATE_HOME",str(Path.home()/".local/state")))/"cradleos/sigils"/WORLD/"public-events.sqlite"
    os.umask(0o077)
    for step in range(args.samples):
        if sha((CLIENT/"index_stillness.txt").read_bytes())!=APP_HASH or sha((CLIENT/"stillness/start.ini").read_bytes())!="550ab8d13005575d5f80f7b15e8e7b596cffa2a3f9b13d9aee4ac0e81ef268df":
            raise ValueError("Client updated; requalify before sampling")
        result={"sampledUtc":datetime.now(timezone.utc).isoformat(),"build":"3847335","world":WORLD,"clientLogs":gameplay(),"publicChainIndex":chain_counts(database)}
        args.output.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        with args.output.open("a",encoding="utf-8") as stream:
            stream.write(json.dumps(result,sort_keys=True)+"\n")
        if step+1<args.samples:
            time.sleep(300)

if __name__=="__main__":
    main()

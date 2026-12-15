import json
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from scrub import gameplay, resolve_icon
from telemetry import chain_counts
from stage import manifest, checked


class SigilsChecks(unittest.TestCase):
    def test_cache_rejects_wrong_size_or_digest(self):
        with self.assertRaises(ValueError):
            checked(b"new",["res:/test",None,"old","3"])
        with self.assertRaises(ValueError):
            manifest(b"res:/X,1\nres:/x,2\n")

    def test_no_name_or_prior_cycle_art_fallback(self):
        source,_=resolve_icon({"name":"Example","iconID":4}, {},{},{"res:/old/example.png":[]})
        self.assertIsNone(source)

    def test_wrong_chain_database_is_not_an_empty_sample(self):
        with tempfile.TemporaryDirectory() as directory:
            dbpath=Path(directory)/"index.sqlite"
            with sqlite3.connect(dbpath) as db:
                db.execute("CREATE TABLE identity(world TEXT,genesis TEXT)")
                db.execute("INSERT INTO identity VALUES('old','old')")
            with self.assertRaisesRegex(ValueError,"namespace"):
                chain_counts(dbpath)

    def test_aggregate_excludes_stale_future_and_private_content(self):
        with tempfile.TemporaryDirectory() as directory:
            client=Path(directory)/"CCP/EVE Frontier"
            (client/"stillness").mkdir(parents=True)
            start=client/"stillness/start.ini"
            start.touch()
            os.utime(start,(1704067200,1704067200))
            logs=Path(directory)/"users/rawdata/Documents/Frontier/logs/Gamelogs"
            logs.mkdir(parents=True)
            (logs/"test.txt").write_text("[ 2023.12.22 00:00:00 ] (info) old\n[ 2024.01.02 00:00:00 ] (combat) private-pilot\n[ 2024.13.02 00:00:00 ] (combat) invalid\n[ 2099.01.02 00:00:00 ] (info) future\n",encoding="utf-16")
            with patch("scrub.CLIENT",client):
                result=gameplay()
            self.assertEqual(result["categoryCounts"],{"combat":1})
            self.assertNotIn("private-pilot",json.dumps(result))

if __name__=="__main__":
    unittest.main()

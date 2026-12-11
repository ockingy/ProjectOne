import json, os, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
from bathymetry_rollout import plan, run_batch

class RolloutTests(unittest.TestCase):
    def test_real_registry(self):
        cfg=json.loads((Path(__file__).resolve().parents[1]/"data/venues.json").read_text())["venues"]
        matrix,summary=plan(cfg)
        actual=[i for row in matrix["include"] for i in row["venues"].split()]
        self.assertEqual(actual,[v["id"] for v in cfg if not v.get("inland")])
        self.assertEqual(len(actual),len(set(actual)))
        self.assertTrue(all(1<=len(row["venues"].split())<=8 for row in matrix["include"]))
        self.assertEqual(set(summary["inland_excluded"]),{v["id"] for v in cfg if v.get("inland")})

    def test_reject_bad_selection(self):
        v=[{"id":"solent"},{"id":"lake","inland":True}]
        for bad in ("lake","solent solent","missing",";",""):
            with self.assertRaises(ValueError):plan(v,bad)

    def test_publish_guard(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{},clear=True):
            with self.assertRaises(ValueError):run_batch(["solent"],Path(tmp),True)

    def test_failed_venue_does_not_block_next(self):
        with tempfile.TemporaryDirectory() as tmp, patch("bathymetry_rollout.subprocess.run",side_effect=RuntimeError("network unavailable")) as run:
            result=run_batch(["solent","brightlingsea"],Path(tmp))
            self.assertEqual(run.call_count,2)
            self.assertEqual([r["status"] for r in result],["failed","failed"])
            self.assertFalse(any(r["published"] for r in result))
            self.assertEqual(json.loads((Path(tmp)/"coverage.json").read_text()),result)

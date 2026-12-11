import json, os, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
from bathymetry_rollout import plan, run_batch, verify_public
from survey_coverage_inventory import tile_bounds, map_venues, inventory
import hashlib, zipfile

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

    def test_public_api_verifies_exact_pack(self):
        v="a"*64
        layers={"elevation.i16.gz":b"test1","contours.json.gz":b"test2"}
        m=json.dumps({"venue":"solent","datum":"LAT","version":v,"files":{k:{"bytes":len(d),"sha256":hashlib.sha256(d).hexdigest()} for k,d in layers.items()}}).encode()
        ptr=json.dumps({"schema":1,"venue":"solent","version":v,"manifest":v+"/manifest.json","manifest_sha256":hashlib.sha256(m).hexdigest()}).encode()
        def get(url,limit):
            if "/latest.json?" in url:return ptr
            if url.endswith("/manifest.json"):return m
            return layers[url.rsplit("/",1)[-1]]
        with patch("bathymetry_rollout.fetch_public",side_effect=get):
            self.assertEqual(verify_public("solent",v),v)
            with self.assertRaises(ValueError):verify_public("solent","b"*64)
            layers["elevation.i16.gz"]=b"wrong"
            with self.assertRaises(ValueError):verify_public("solent",v)

    def test_survey_footprints_and_conflicts(self):
        self.assertEqual(tile_bounds("SU50se"),(455000,100000,460000,105000))
        self.assertEqual(tile_bounds("TM01sw"),(600000,210000,605000,215000))
        venues=[{"id":"solent","bbox":[-1.6,50.67,-1,50.86]},
                {"id":"lake","inland":True},{"id":"elsewhere","bbox":[-7,52,-6,53]}]
        rows=map_venues(["SU50se"],venues)
        self.assertEqual(rows[0]["candidate_tiles"],["SU50se"])
        self.assertEqual(rows[1]["baseline"],"inland_survey_required")
        self.assertFalse(rows[2]["candidate_tiles"])
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            def write(name,data):
                with zipfile.ZipFile(p/name,"w") as z:
                    z.writestr("SurfZone_DEM_2019_SU50se_2m.tif",data)
                    z.writestr("SurfZone_DEM_2019_SU50se_2m_Metadata.gpkg","metadata")
            write("a.zip","x");write("duplicate.zip","x")
            self.assertEqual(inventory(p)[:2],(["SU50se"],[]))
            write("conflict.zip","y")
            self.assertEqual(inventory(p)[:2],([],["SU50se"]))

"""The reviewed DEFRA SurfZone ODN packs committed under data/survey-packs/ pass the release checks."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data"))

try:
    from survey_preview_release import objects
except ImportError as e:  # numpy/pyproj missing: tests.yml installs them and fails loudly if not
    objects = None


@unittest.skipIf(objects is None, "seabed dependencies not installed")
class ReviewedPacks(unittest.TestCase):
    def test_each_pack_validates_and_writes_pointer_last(self):
        import json
        listed = json.loads((ROOT / "data" / "survey-venues.json").read_text())["venues"]
        self.assertEqual(sorted(listed), sorted(p.name[:-4] for p in (ROOT / "data" / "survey-packs" / "bathymetry").iterdir()))
        for venue in listed:
            items = objects(ROOT / "data" / "survey-packs", venue)
            keys = [k for k, _, _ in items]
            self.assertEqual(len(keys), 4)
            self.assertTrue(keys[-1].endswith(venue + "-odn/latest.json"))
            self.assertTrue(all(k.startswith("bathymetry/" + venue + "-odn/") for k in keys))

    def test_pack_for_the_wrong_utm_zone_or_bbox_is_refused(self):
        import json, shutil, tempfile
        from bathymetry_pack import json_bytes, sha
        with tempfile.TemporaryDirectory() as tmp:
            shutil.copytree(ROOT / "data" / "survey-packs", tmp, dirs_exist_ok=True)
            root = Path(tmp) / "bathymetry" / "solent-odn"
            ptr = json.loads((root / "latest.json").read_text())
            for field, bad in (("epsg", 32631), ("bbox_wgs84", [-1.6, 50.67, -1.0, 50.9])):
                m = json.loads((root / ptr["manifest"]).read_text())
                m[field] = bad; m.pop("version")
                v = sha(json_bytes(m)); m["version"] = v
                (root / v).mkdir(exist_ok=True)
                for f in ("elevation.i16.gz", "contours.json.gz"):
                    shutil.copy(root / ptr["version"] / f, root / v / f)
                mb = json_bytes(m); (root / v / "manifest.json").write_bytes(mb)
                (root / "latest.json").write_bytes(json_bytes(dict(ptr, version=v, manifest=v + "/manifest.json", manifest_sha256=sha(mb))))
                with self.assertRaisesRegex(ValueError, "Invalid grid"):
                    objects(Path(tmp), "solent")


if __name__ == "__main__":
    unittest.main()

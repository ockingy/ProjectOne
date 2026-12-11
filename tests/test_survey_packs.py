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
        for venue in ("solent", "brightlingsea"):
            items = objects(ROOT / "data" / "survey-packs", venue)
            keys = [k for k, _, _ in items]
            self.assertEqual(len(keys), 4)
            self.assertTrue(keys[-1].endswith(venue + "-odn/latest.json"))
            self.assertTrue(all(k.startswith("bathymetry/" + venue + "-odn/") for k in keys))


if __name__ == "__main__":
    unittest.main()

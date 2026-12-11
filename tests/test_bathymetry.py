"""Offline tests; require numpy and pyproj."""
import importlib.util
from pathlib import Path
import unittest
try:
    import numpy as np
    import pyproj
except ImportError:
    np = None

@unittest.skipIf(np is None, "bathymetry dependencies not installed")
class BathymetryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = Path(__file__).resolve().parents[1] / "data" / "bathymetry.py"
        spec = importlib.util.spec_from_file_location("bathymetry", path)
        cls.b = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.b)

    def test_signed_depth_and_missing(self):
        result = self.b.pack(np.array([-12.34, 2.51, 0, np.nan, -4000]))
        self.assertEqual(result.tolist(), [-123, 25, 0, -32768, -32768])
        self.assertEqual(result.dtype.str, "<i2")

    def test_nearest(self):
        self.assertEqual(self.b.nearest(np.array([0.,1.,2.]), np.array([.1,.8,1.9])).tolist(), [0,1,2])

    def test_metric_grid_and_quality(self):
        lat = np.array([50.77,50.78,50.79])
        lon = np.array([-1.28,-1.27,-1.26])
        z = np.full((3,3), -5.0)
        q = np.ones((3,3), dtype=np.uint8)
        elev, flags, meta = self.b.grid([-1.28,50.77,-1.26,50.79],lat,lon,z,q)
        self.assertEqual(meta["step_m"],100)
        self.assertEqual(elev.shape,(meta["ny"],meta["nx"]))
        wet = elev != self.b.NODATA
        self.assertTrue(wet.any())
        self.assertTrue((elev[wet] == -50).all())
        self.assertTrue((flags[wet] == 1).all())
        self.assertTrue((flags[~wet] == 255).all())

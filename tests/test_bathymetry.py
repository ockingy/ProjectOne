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

    def test_csv_native_coordinate_order_and_flags(self):
        # Two native centres in each dimension, straddling the requested bounds.
        a,b = 50.0, -1.0
        d = 1/960
        rows = [(a,b,-12,0),(a,b+d,2,1),(a+d,b,float("nan"),127),(a+d,b+d,-5,0)]
        raw = ("\n".join(",".join(str(x) for x in row) for row in rows)).encode()
        box = [b+0.0001,a+0.0001,b+d-0.0001,a+d-0.0001]
        lat,lon,z,q = self.b.parse_native(raw,box)
        self.assertEqual(z[0,0],-12)
        self.assertEqual(z[0,1],2)
        self.assertTrue(np.isnan(z[1,0]))
        self.assertEqual(q.tolist(),[[0,1],[255,0]])
        swapped = ("\n".join(",".join(str(x) for x in (row[1],row[0],*row[2:])) for row in rows)).encode()
        with self.assertRaises(ValueError):
            self.b.parse_native(swapped,box)

    def test_gzip_roundtrip(self):
        import gzip
        import hashlib
        import tempfile
        a = self.b.pack(np.array([[-3.2,0,2.1,np.nan]]))
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/"grid.gz"
            meta = self.b.write_gzip(p,a)
            payload = p.read_bytes()
            self.assertEqual(gzip.decompress(payload),a.tobytes())
            self.assertEqual(meta["sha256"],hashlib.sha256(payload).hexdigest())
            self.assertEqual(meta["bytes"],len(payload))


    def test_coastal_context_classes(self):
        try:
            import shapely
        except ImportError:
            self.skipTest("coastal audit dependencies not installed")
        import sys
        data_dir = str(Path(__file__).resolve().parents[1] / "data")
        sys.path.insert(0,data_dir)
        try:
            import bathymetry_quality as q
            e = np.array([[-32768,-32768,10,-10,-10,0,-32768]])
            inside = np.array([[False,True,True,True,True,True,True]])
            land = np.array([[False,True,True,True,False,False,False]])
            self.assertEqual(q.classify(e,inside,land).tolist(),[[0,1,2,3,4,5,6]])
            doc = {"land":[[[[0,0],[2,0],[2,2],[0,2],[0,0]],
                             [[.5,.5],[1.5,.5],[1.5,1.5],[.5,1.5],[.5,.5]]]]}
            self.assertEqual(q.mapped_land(doc,np.array([.25,1.,3.]),np.array([.25,1.,3.])).tolist(),
                             [True,False,False])
        finally:
            sys.path.remove(data_dir)


    def test_contour_coordinates_and_missing_data(self):
        import sys
        from pathlib import Path
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from bathymetry_pack import contours
        except ImportError:
            self.skipTest("contour dependencies not installed")
        finally:
            sys.path.pop(0)
        e=np.tile(np.array([-10,-30,-70,-150],dtype=np.int16),(4,1))
        c=contours(e,100)
        self.assertEqual(len(c["levels"]["2"]),1)
        self.assertTrue(all(x==100 for x,y in c["levels"]["2"][0]))
        self.assertEqual(len(c["levels"]["20"]),0)
        e[:,1]=-32768
        self.assertEqual(contours(e,100)["levels"]["2"],[])

"""Tests of spatial reporting only. No geographic forcing."""
import unittest
import sys
from importlib.util import find_spec
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"data"))
if not all(find_spec(dep) for dep in ("shapely", "scipy", "netCDF4")):
    raise unittest.SkipTest("Requires Shapely 2, SciPy and netCDF4")
from hydro_bowl_grid import groups, report
from hydro_bowl_errors import breakdown


class Reporting(unittest.TestCase):
    def setUp(self):
        self.xy = np.array([[0., 0.], [100., 0.], [100., 100.], [0., 100.]])
        self.faces = np.array([[0, 1, 2], [0, 2, 3]])
        self.wet = np.ones(4, bool)
        self.depth = np.ones(4)

    def test_linear(self):
        for s in (50, 100):
            mesh = groups(self.xy, self.faces, s)
            centres, v = report(mesh, self.depth, self.xy, self.wet, np.ones(mesh[-1], bool))
            self.assertEqual(len(v), (100//s)**2)
            np.testing.assert_allclose(v, centres)

    def test_transport(self):
        mesh = groups(self.xy, self.faces, 100)
        depth = np.array([1., 2., 2., 1.])
        velocity = np.column_stack((1/depth, -1/depth))
        _, v = report(mesh, depth, velocity, self.wet, np.ones(mesh[-1], bool))
        np.testing.assert_allclose(v, [[2/3, -2/3]])

    def test_reject_dry_or_missing(self):
        mesh = groups(self.xy, self.faces, 100)
        self.wet[1] = False
        self.assertEqual(len(report(mesh, self.depth, self.xy, self.wet, np.ones(mesh[-1], bool))[0]), 0)
        self.wet[1] = True
        mesh = groups(self.xy, self.faces[:1], 100)
        self.assertEqual(len(report(mesh, self.depth, self.xy, self.wet, np.ones(mesh[-1], bool))[0]), 0)

    def test_overlap(self):
        with self.assertRaises(ValueError):
            groups(self.xy, np.vstack([self.faces, self.faces]), 50)

    def test_element_mask_overrides_wet_nodes(self):
        mesh = groups(self.xy, self.faces, 50)
        pts, _ = report(mesh, self.depth, self.xy, self.wet, np.array([False, True]))
        np.testing.assert_equal(pts, [[25., 75.]])
        with self.assertRaises(ValueError):
            report(mesh, self.depth, self.xy, self.wet, np.ones(1, bool))

    def test_error_partition(self):
        actual = np.array([1, 1, 1, 0, 0], bool)
        exact = np.array([1, 1, 0, 1, 0], bool)
        uv = np.tile([3., 0.], (5, 1))
        parts = breakdown(uv, actual, uv/3, exact, np.arange(5) == 0)
        np.testing.assert_equal(parts, [[1, 4], [1, 4], [1, 9], [1, 1]])

    @unittest.skipUnless(find_spec("pyproj"), "Requires pyproj")
    def test_true_bearings(self):
        from hydro_grid_support import true_vectors
        from pyproj import Geod, Transformer
        for epsg, x, y in ((32631, 362700., 5740300.), (32630, 617900., 5629400.)):
            xy = np.array([[x, y], [x, y]])
            uv = np.eye(2)
            ll, en = true_vectors(xy, uv, epsg)
            end = Transformer.from_crs(epsg, 4326, always_xy=True).transform(*(xy+uv).T)
            bearing, _, _ = Geod(ellps="WGS84").inv(*ll.T, *end)
            np.testing.assert_allclose(np.degrees(np.arctan2(*en.T)), bearing, atol=1e-5)
            np.testing.assert_allclose(np.linalg.norm(en, axis=1), 1.)


if __name__ == "__main__":
    unittest.main()

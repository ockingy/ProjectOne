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


class Reporting(unittest.TestCase):
    def setUp(self):
        self.xy = np.array([[0., 0.], [100., 0.], [100., 100.], [0., 100.]])
        self.faces = np.array([[0, 1, 2], [0, 2, 3]])
        self.wet = np.ones(4, bool)
        self.depth = np.ones(4)

    def test_linear(self):
        for s in (50, 100):
            mesh = groups(self.xy, self.faces, s)
            centres, v = report(mesh, self.depth, self.xy, self.wet)
            self.assertEqual(len(v), (100//s)**2)
            np.testing.assert_allclose(v, centres)

    def test_transport(self):
        mesh = groups(self.xy, self.faces, 100)
        depth = np.array([1., 2., 2., 1.])
        velocity = np.column_stack((1/depth, -1/depth))
        _, v = report(mesh, depth, velocity, self.wet)
        np.testing.assert_allclose(v, [[2/3, -2/3]])

    def test_reject_dry_or_missing(self):
        mesh = groups(self.xy, self.faces, 100)
        self.wet[1] = False
        self.assertEqual(len(report(mesh, self.depth, self.xy, self.wet)[0]), 0)
        self.wet[1] = True
        mesh = groups(self.xy, self.faces[:1], 100)
        self.assertEqual(len(report(mesh, self.depth, self.xy, self.wet)[0]), 0)

    def test_overlap(self):
        with self.assertRaises(ValueError):
            groups(self.xy, np.vstack([self.faces, self.faces]), 50)


if __name__ == "__main__":
    unittest.main()

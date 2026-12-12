import sys
import unittest
from importlib.util import find_spec
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"data"))


@unittest.skipUnless(find_spec("scipy"), "Requires SciPy")
class MeshTests(unittest.TestCase):
    def test_venue_zone_pair(self):
        from hydro_colne_mesh import candidate
        cells = {(0, 0): np.full((50, 50), -3.)}
        args = (cells, (1, 1), (620000, 5625000), (0, 5))
        for region, epsg in [("colne", 32630), ("solent", 32631), ("unknown", 32630)]:
            with self.assertRaises(ValueError):
                candidate(*args, region=region, epsg=epsg, datum="ODN")
        grid, qa = candidate(*args, region="solent", epsg=32630, datum="ODN")
        self.assertIn("Solent pilot EPSG:32630", grid)
        self.assertEqual(len(qa["open_nodes"]), 6)

    def test_strips(self):
        from hydro_colne_mesh import axes, triangulate
        y, x = np.indices((50, 100))
        z = .04*x+.01*y-4
        rows, cols = axes(z, "bank")
        self.assertEqual(set(np.diff(cols)), {5, 10})
        nodes, ids, faces, back = triangulate(z, "bank")
        np.testing.assert_allclose(z[10:-10, 10:-10], back[10:-10, 10:-10], atol=1e-12)
        xx, yy = np.meshgrid(cols, rows)
        a, b, c = np.column_stack((xx.ravel(), yy.ravel()))[faces-1].transpose(1, 0, 2)
        areas = np.linalg.det(np.stack((b-a, c-a), axis=1))/2
        self.assertGreater(areas.min(), 0)
        self.assertAlmostEqual(areas.sum(), z.size)

    @unittest.skipUnless(find_spec("shapely") and find_spec("pyproj") and find_spec("rasterio"),
                         "Requires survey dependencies")
    def test_sill(self):
        from hydro_colne_checkpoint import sill
        z = np.array([[-3, 1, 1], [1, -2, 1], [1, 1, -3]])
        self.assertEqual(sill(z), 1)
        z[1, 0] = z[2, 1] = -1
        self.assertEqual(sill(z), -1)


@unittest.skipUnless(find_spec("netCDF4") and find_spec("scipy"), "Requires OLDIO dependencies")
class ReferenceTests(unittest.TestCase):
    def test_turning_points(self):
        from hydro_schism_check import bowl, G
        xy = np.array([[0., 0.], [1500., 0.]])
        for t, depth in [(0, 1.25), (np.pi*1500/np.sqrt(8*G), .8)]:
            h, v = bowl(xy, t)
            np.testing.assert_allclose(h, [depth, depth-depth**2])
            np.testing.assert_allclose(v, 0, atol=1e-12)

    def test_annulus_boundaries(self):
        from hydro_schism_check import annulus
        _, z, u = annulus(np.array([[60960., 0.], [152400., 0.]]))
        self.assertAlmostEqual(u[0, 0], 0.)
        self.assertAlmostEqual(z[1], .3048)
        self.assertAlmostEqual(u[1, 0], .13472, places=4)

"""Independent review regressions. Frozen-model numbers describe known defects."""
import sys
import unittest
from pathlib import Path
from importlib.util import find_spec
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"data"))
from hydro_forcing import bounded_window


class AcquisitionTests(unittest.TestCase):
    def test_utc_bounds(self):
        start = "2026-08-01T00:00:00"
        self.assertEqual(bounded_window(start, "2026-08-02T00:00:00Z")[0], start)
        for end in (start, "2026-07-31T23:59:59", "2026-08-02T00:00:01",
                    "NaT", "2026-08-01T06:00:00+01:00"):
            with self.assertRaises(ValueError):
                bounded_window(start, end)


@unittest.skipUnless(find_spec("scipy"), "Hydro dependencies required")
class ConvergenceTests(unittest.TestCase):
    def test_wave_order_and_grid(self):
        from hydro_convergence import standing_wave, samples
        errors = [standing_wave(dx) for dx in (4., 2., 1., .5)]
        self.assertTrue(np.all(-np.diff(np.log2(errors)) > .8))
        for dx in (0, -.5, .25, 3, np.nan):
            with self.assertRaises(ValueError):
                samples(dx)

    def test_frozen_metrics(self):
        from hydro_convergence import solve, patch, metrics
        from hydro_interface_momentum import experiment
        # Regression snapshots only. These are failures of the research closure.
        for case, expected in {
            "oblique": [(2.135255, .040865, .022233, .953296, .226163),
                        (3.399424, .080460, .065488, .314055, .391259)],
            "dogleg": [(.505850, .026752, .011001, .846647, .126251),
                       (3.572270, .108885, .055034, .345717, .733862)],
            "basin": [(.002922, .040818, .000743, .829672, .010208),
                      (.056933, .158162, .059110, .188969, .061578)],
        }.items():
            ref = solve(case, 2.)
            for block, values in zip((5, 50), expected):
                r = experiment(*patch(case, 2.), 12., block=block)
                m = metrics(r, ref, 2., 2.)
                print("FROZEN_AUDIT", case, block*2, m)
                np.testing.assert_allclose([m[k] for k in ("max_face_relative",
                    "velocity_rmse_mps", "cell_rmse_mps", "kinetic_ratio",
                    "discharge_l2")], values, rtol=0, atol=2e-6)

    def test_cross_grid_ledger(self):
        from hydro_convergence import run, patch, metrics
        results = []
        for dx in (4., 2.):
            r, a = run(*patch("dogleg", dx), 1., dx=dx)
            self.assertLess(r["max_cell_mass_residual_m3"], 1e-7)
            self.assertEqual(a["initial_cell_volume_m3"].shape, (2, 2))
            results.append((r, a["state"]))
        m = metrics(*results, 4., 2.)
        self.assertGreater(m["max_face_abs_m3"], 0)


@unittest.skipUnless(find_spec("scipy"), "Hydro dependencies required")
class ColneTests(unittest.TestCase):
    def test_grid_and_hidden_sill(self):
        from hydro_colne_mesh import candidate
        z = np.full((50, 50), -2.)
        def mesh():
            return candidate({(0,0): z}, (1,1), (345000,5731200), (1,4),
                             epsg=32631, datum="ODN")
        content, qa = mesh()
        lines = content.splitlines()
        self.assertEqual(lines[1], "50 36")
        self.assertEqual(qa["open_nodes"], [2,3,4,5])
        points = np.array([l.split()[1:] for l in lines[2:38]], float)
        self.assertTrue((points[:,2] == 2).all())
        for row in lines[38:88]:
            a,b,c = points[np.array(row.split()[2:], int)-1, :2]
            self.assertAlmostEqual(np.linalg.det([b-a,c-a]), 400.)
        z[23] = 2.
        with self.assertRaisesRegex(ValueError, "connectivity"):
            mesh()
        z[23] = np.nan
        with self.assertRaises(ValueError):
            mesh()
        with self.assertRaises(ValueError):
            candidate({}, (1,1), (0,0), (0,5), epsg=32631, datum="LAT")

    def test_anomaly_normal_and_relaxation(self):
        from hydro_colne_qa import external, radiation, sponge_rate
        t = np.arange(17)*900
        z = np.column_stack((np.linspace(8,10,17), np.linspace(-3,-1,17)))
        uv = np.broadcast_to([.2,-.4], (5,2,2))
        args = t,z,t[::4],uv,[[0,-1],[1,0]],[.1,.2]
        eta, current, speed = external(*args, datum="ODN", provenance="synthetic")
        np.testing.assert_allclose(eta.mean(axis=0), [.1,.2])
        np.testing.assert_allclose(speed[2], [.4,.2])
        np.testing.assert_allclose(radiation(eta, eta, speed, 5.), speed)
        self.assertGreater(radiation(1., 0., 0., 5.), 0.)
        np.testing.assert_allclose(sponge_rate([0,50,100,150],100,10), [.1,.025,0,0])
        for datum, source in (("LAT","test"),("ODN","")):
            with self.assertRaises(ValueError):
                external(*args, datum=datum, provenance=source)
        z[0,0] = np.nan
        with self.assertRaises(ValueError):
            external(*args, datum="ODN", provenance="test")

    def test_harmonic_analysis(self):
        from hydro_colne_qa import fit_cells, basis
        t = np.arange(2880)*900
        uv = np.zeros((len(t), 3, 2))
        uv[:,0,0] = .7*np.cos(np.deg2rad(28.9841042)*t/3600)+.03
        uv[:,0,1] = -.4*np.sin(np.deg2rad(30.)*t/3600)
        uv[10,1] = np.nan
        result = fit_cells(1785542400+t, uv, [True,True,False])
        np.testing.assert_array_equal(result["indices"], [0])
        w = result["mean_cos_sin"][:,0]
        np.testing.assert_allclose(w[1], [.7,0], atol=1e-12)
        np.testing.assert_allclose(basis(t)@w, uv[:,0], atol=1e-12)
        with self.assertRaises(ValueError):
            fit_cells(t[:-1], uv[:-1], [True,True,False])

    def test_named_ebb_failures(self):
        from hydro_colne_qa import SITES, creek_check
        for site in SITES:
            r = creek_check(site, [[0,-1],[0,-1],[0,-1],[0,1]],
                            [[0,1],[0,0],[0,-1],[0,1]],
                            [True,True,True,False], [0,-1])
            self.assertEqual(r["observed_seaward"], 3)
            self.assertEqual(r["model_wrong_or_stalled"], 2)
            self.assertEqual(r["undefined_model_direction"], 1)

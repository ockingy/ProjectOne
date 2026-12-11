import sys
import unittest
from pathlib import Path
try:
    import numpy as np
    import rasterio
except ImportError:
    np=None
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
try:
    if np is not None:
        from hydro_solver import state,step,simulate,velocities
        from hydro_sections import area
        from hydro_forcing import align_vertical,check_time
        from hydro_validate import metrics
finally:
    sys.path.pop(0)

@unittest.skipIf(np is None,"pilot dependencies missing")
class SolverTests(unittest.TestCase):
    def test_cross_section_crossing_and_gap(self):
        r=area(np.array([-2.,2.,np.nan,-3.]),2.,0.)
        self.assertAlmostEqual(r["section_area_m2"],1.)
        self.assertEqual(r["known_length_m"],2.)

    def test_lake_at_rest_over_bank(self):
        z=np.tile(np.array([-5.,-3.,-1.,.5,2.,-4.]),(5,1))
        active=np.ones(z.shape,bool);active[0,0]=False
        q,r=simulate(z,active,0.,600.)
        np.testing.assert_allclose(q[0],np.where(active,np.maximum(-z,0),0),atol=1e-10)
        self.assertLess(r["peak_speed_mps"],1e-10)
        self.assertLess(abs(r["mass_residual_m3"]),1e-6)

    def test_dam_break_wetting(self):
        z=np.zeros((5,40));active=np.ones(z.shape,bool)
        h=np.zeros_like(z);h[:,:10]=2
        q=state(h,np.zeros_like(h),np.zeros_like(h));initial=h.sum()
        for _ in range(100):
            q,net=step(q,z,active,.5,10.)
            self.assertAlmostEqual(net,0.)
        self.assertGreater(q[0,:,10:].sum(),0)
        self.assertGreaterEqual(q[0].min(),0)
        self.assertAlmostEqual(q[0].sum(),initial,places=8)

    def test_open_boundary_mass_budget(self):
        z=np.full((6,40),-10.);active=np.ones(z.shape,bool)
        q,r=simulate(z,active,0.,1800.,boundary=lambda t:(.4*np.sin(2*np.pi*t/1800),0.))
        print("Synthetic open channel:",r)
        self.assertGreater(r["peak_speed_mps"],.001)
        self.assertLess(abs(r["mass_residual_m3"]),1e-5)
        self.assertGreater(q[0].min(),0)

    def test_friction(self):
        z=np.full((3,10),-5.);h=-z
        q=state(h,np.ones_like(h),np.zeros_like(h));active=np.ones(h.shape,bool)
        a,_=step(q,z,active,1.,100.,0.)
        b,_=step(q,z,active,1.,100.,.03)
        self.assertLess(abs(b[1,1,5]),abs(a[1,1,5]))

    def test_datum_guard(self):
        with self.assertRaises(ValueError):
            align_vertical(np.zeros((2,3,4)),np.ones((3,4)),"ODN","LAT","")
        with self.assertRaises(ValueError):
            align_vertical(np.zeros((2,3,4)),np.ones((1,)),"ODN","LAT","source")
        np.testing.assert_array_equal(align_vertical(np.zeros((2,3,4)),np.ones((3,4)),"ODN","LAT","synthetic"),1.)

    def test_native_times(self):
        check_time(np.array(["2026-08-01T00:00","2026-08-01T00:15"],dtype="datetime64[m]"))
        with self.assertRaises(ValueError):
            check_time(np.array(["2026-08-01T00:00","2026-08-01T00:30"],dtype="datetime64[m]"))

    def test_validation(self):
        r=metrics([[1,0],[0,1]],[[1,0],[0,-1]])
        self.assertEqual(r["median_direction_error_deg"],90.)
        self.assertAlmostEqual(metrics([[1,0]],[[1,0]])["vector_rmse_kn"],0.)

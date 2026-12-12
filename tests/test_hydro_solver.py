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


    def test_partial_open_boundary_still_water(self):
        from hydro_solver import step,state
        z=np.full((4,5),-5.)
        active=np.ones(z.shape,bool)
        active[0,0]=False
        h=np.where(active,5.,0.)
        q=state(h,np.zeros_like(h),np.zeros_like(h))
        mask=np.array([False,True,True,False])
        ghost=q[:,:,0].copy()
        new,net=step(q,np.where(active,z,0),active,1.,100.,open_state={"west":(mask,ghost)})
        np.testing.assert_allclose(new,q,atol=1e-12)
        self.assertAlmostEqual(net,0.)

    def test_parent_boundary_and_strict_remap(self):
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from hydro_parent_pilot import ghost,remap
        finally:
            sys.path.pop(0)
        h=np.array([4.,5.]);u=np.array([.1,.2]);v=np.array([.2,.3])
        q=state(h,u,v)
        for normal in [(1,0),(-1,0),(0,1),(0,-1)]:
            np.testing.assert_allclose(ghost(q,-h,h,u,v,normal,np.ones(2,bool)),q,atol=1e-12)
        a=np.array([[1.,2.],[3.,4.]])
        self.assertAlmostEqual(remap(np.arange(2),np.arange(2),a,.5,.5),2.5)
        a[0,0]=np.nan
        self.assertTrue(np.isnan(remap(np.arange(2),np.arange(2),a,.5,.5)))


    def test_coriolis_exact_inertial_rotation(self):
        from hydro_solver import momentum_sources,coriolis_parameter
        h=np.full((2,3),4.)
        q=state(h,np.ones_like(h),np.zeros_like(h))
        f=float(coriolis_parameter(51.))
        momentum_sources(q,np.ones_like(h,bool),np.pi/(2*f),manning=0.,coriolis=f)
        np.testing.assert_allclose(q[0],h)
        np.testing.assert_allclose(velocities(q)[0],0.,atol=1e-14)
        np.testing.assert_allclose(velocities(q)[1],-1.,atol=1e-14)

    def test_wind_stress_and_dry_guard(self):
        from hydro_solver import momentum_sources,RHO_WATER
        h=np.array([[2.,4.,0.]])
        q=state(h,np.zeros_like(h),np.zeros_like(h))
        tau=np.zeros((2,1,3));tau[0]=.1
        momentum_sources(q,np.ones_like(h,bool),10.,manning=0.,wind_stress=tau)
        np.testing.assert_allclose(q[0],h)
        np.testing.assert_allclose(q[1],[[1/RHO_WATER,1/RHO_WATER,0.]])
        self.assertGreater(velocities(q)[0,0,0],velocities(q)[0,0,1])

    def test_spatial_friction_and_bad_inputs(self):
        from hydro_solver import momentum_sources
        h=np.full((1,3),4.)
        q=state(h,np.ones_like(h),np.zeros_like(h))
        momentum_sources(q,np.ones_like(h,bool),10.,manning=np.array([[0.,.02,.04]]))
        self.assertGreater(q[1,0,0],q[1,0,1])
        self.assertGreater(q[1,0,1],q[1,0,2])
        with self.assertRaises(ValueError):
            momentum_sources(q,np.ones_like(h,bool),10.,manning=-.01)


    def test_survey_face_aperture(self):
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from hydro_face_geometry import face_curves,audit_storage
        finally:
            sys.path.pop(0)
        a=np.full((2,50),-2.)
        b=np.full((2,50),-1.)
        b[0,25:]=1.
        b[1,0]=np.nan
        known,w,area,k=face_curves(a,b,[-2.,0.,2.])
        self.assertEqual(known.tolist(),[50,49])
        np.testing.assert_allclose(w[:,0],[0,50,100])
        np.testing.assert_allclose(area[:,0],[0,50,200])
        self.assertAlmostEqual(k[1,0],50.)
        self.assertTrue(np.all(np.diff(area,axis=0)>=0))
        self.assertEqual(audit_storage(np.array([0.,1.]),np.array([[2]]),
            np.array([[[1]],[[2]]]),np.array([[[2.]],[[8.]]]),np.array([[True]])),1)
        with self.assertRaises(ValueError):
            audit_storage(np.array([0.,1.]),np.array([[2]]),
                np.array([[[1]],[[2]]]),np.array([[[2.]],[[20.]]]),np.array([[True]]))


    def test_gauge_anomaly_not_absolute_datum(self):
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from hydro_gauge_compare import anomaly_metrics
            from hydro_gauges import parse_archive
        finally:
            sys.path.pop(0)
        a=np.arange(24,dtype=float)
        self.assertAlmostEqual(anomaly_metrics(a,a+3.)["centred_rmse_m"],0.)
        self.assertAlmostEqual(anomaly_metrics(a,a+3.)["correlation"],1.)
        with self.assertRaises(ValueError):
            anomaly_metrics(a[:4],a[:4])
        raw=b"dateTime,measure,value\n2026-08-01T00:00:00Z,http://example/measure1,1.2\n2026-08-01T00:15:00Z,http://example/measure2,8.0\n"
        self.assertEqual(parse_archive(raw,["measure1"]),{"measure1":{"2026-08-01T00:00:00Z":1.2}})


    def test_tide_event_reference_and_window(self):
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from hydro_tide_events import compare,utc
        finally:
            sys.path.pop(0)
        from datetime import datetime,timedelta,timezone
        t=datetime(2026,1,1,tzinfo=timezone.utc)
        rows=[{"time_utc":(t+timedelta(minutes=15*i)).isoformat(),
               "sea_level_ODN_m":v} for i,v in enumerate([0,1,2,3,2,1,0,1,2])]
        e=[{"time_utc":"2026-01-01T00:45:00+00:00","kind":"HW","height_CD_m":5.}]
        r=compare(e,rows,-2.,window_min=30)
        self.assertEqual(r["matched_events"],1)
        self.assertEqual(r["height_mae_m"],0.)
        self.assertEqual(r["time_mae_min"],0.)
        self.assertEqual(compare(e,rows,-2.)["matched_events"],0)
        with self.assertRaises(ValueError):
            utc("2026-01-01T00:00:00")

    def test_storage_inverse_and_bounded_exchange(self):
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from hydro_storage import volume_at,stage_at,exchange
        finally:
            sys.path.pop(0)
        l=np.array([-1.,0.,1.])
        c=np.array([[0.,2.,0.],[1.,4.,0.],[3.,6.,0.]])
        v=volume_at(l,c,.5)
        np.testing.assert_allclose(v,[2.,5.,0.])
        np.testing.assert_allclose(stage_at(l,c,v),[.5,.5,np.nan],equal_nan=True)
        with self.assertRaises(ValueError):
            stage_at(l,c,[4.,5.,0.])
        new,q=exchange(v,c[0],c[-1],np.array([0,0]),np.array([1,2]),np.array([10.,10.]),1.)
        self.assertAlmostEqual(new.sum(),v.sum())
        self.assertTrue(np.all(new>=c[0]) and np.all(new<=c[-1]))
        self.assertEqual(q[1],0.)
        self.assertEqual(q[0],1.)

import sys
import unittest
from importlib.util import find_spec
from pathlib import Path
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
if find_spec("scipy") is not None:
    from hydro_subcell_momentum import run,snapshot,overlap_events,coarse_fluxes


@unittest.skipIf(find_spec("scipy") is None,"Dedicated hydro CI installs SciPy")
class SubcellMomentumTests(unittest.TestCase):
    def test_signed_face_volume_aggregation(self):
        e=np.zeros((50,101));n=np.zeros((51,100))
        e[:,50]=2.
        ee,nn,net=coarse_fluxes(e,n)
        np.testing.assert_allclose(ee,[[0,100,0]])
        np.testing.assert_allclose(net,[[-100,100]])

    def test_rest_over_variable_bed(self):
        z=np.tile(np.linspace(-2,1,100),(50,1))
        r,a=run(z,0.,5.,output_interval=2.5)
        self.assertLess(r["peak_speed_mps"],1e-9)
        self.assertLess(r["max_cell_mass_residual_m3"],1e-8)
        np.testing.assert_allclose(a["state"][0],np.maximum(-z,0),atol=1e-10)

    def test_dry_bank_blocks_transfer(self):
        z=np.full((50,100),-1.)
        z[:,48:52]=2.
        eta=np.zeros_like(z);eta[:,:50]=.5
        r,a=run(z,eta,5.,output_interval=5.)
        self.assertEqual(r["records"][-1]["global_components"],2)
        self.assertAlmostEqual(a["coarse_east_transfer_m3"][0,1],0.,places=8)
        self.assertLess(r["max_cell_mass_residual_m3"],1e-8)
        self.assertLess(r["peak_speed_mps"],1e-9)

    def test_wet_channel_transfers_water_conservatively(self):
        z=np.full((50,100),-1.)
        z[:,48:52]=.25
        z[20:30,48:52]=-1.
        eta=np.zeros_like(z);eta[:,:50]=.5
        r,a=run(z,eta,10.,output_interval=5.)
        transfer=a["coarse_east_transfer_m3"][0,1]
        self.assertGreater(transfer,0)
        self.assertGreater(r["peak_speed_mps"],.01)
        self.assertLess(r["max_cell_mass_residual_m3"],1e-7)
        np.testing.assert_allclose(a["final_cell_volume_m3"]-a["initial_cell_volume_m3"],
                                   [[-transfer,transfer]],atol=1e-7)
        print("Synthetic notched bank transfer m3:",transfer,"max cell residual:",r["max_cell_mass_residual_m3"])

    def test_wetting_merges_two_pools(self):
        z=np.full((50,100),2.)
        z[20:30,:]=-1.
        z[20:30,48:52]=.3
        eta=np.zeros_like(z)
        eta[:,:48]=1.
        r,a=run(z,eta,15.,output_interval=1.)
        self.assertEqual(r["records"][0]["global_components"],2)
        self.assertTrue(any(x["global_components"]==1 for x in r["records"][1:]))
        self.assertTrue(any(x.get("overlap_events",{}).get("new_components_with_multiple_predecessors",0)>0
                            for x in r["records"][1:]))
        self.assertLess(r["max_cell_mass_residual_m3"],1e-7)
        print("Synthetic flood connection:",[(x["time_s"],x["global_components"]) for x in r["records"]])

    def test_split_partition_and_thin_films(self):
        h=np.zeros((50,50));h[20:25,:]=1
        a=snapshot(h)
        h[:,24:26]=1e-8
        b=snapshot(h)
        self.assertEqual(b["local_components"],2)
        self.assertEqual(overlap_events(a["global_labels"],b["global_labels"])
                         ["old_components_with_multiple_successors"],1)
        self.assertGreater(b["film_volume_m3"].sum(),0.)
        self.assertAlmostEqual(b["node_volume_m3"].sum()+b["film_volume_m3"].sum(),
                               b["total_volume_m3"],places=8)

    def test_reject_missing_coverage_and_bad_settings(self):
        z=np.zeros((50,50));z[0,0]=np.nan
        with self.assertRaises(ValueError):run(z,1.,1.)
        with self.assertRaises(ValueError):run(np.zeros((50,51)),1.,1.)
        with self.assertRaises(ValueError):run(np.zeros((50,50)),1.,601.)


@unittest.skipIf(find_spec("scipy") is None,"Dedicated hydro CI installs SciPy")
class CoarseMomentumTests(unittest.TestCase):
    def test_storage_roundtrip(self):
        from hydro_coarse_momentum import Storage
        c=Storage(np.tile(np.linspace(-2,2,50),(50,1)))
        for eta in (-1.99,-.5,0.,1.2,3.):
            self.assertAlmostEqual(c.stage(c.volume(eta)),eta,places=10)

    def test_rest_and_blocked_bank(self):
        from hydro_coarse_momentum import coarse_run
        z=np.full((50,100),-1.)
        z[:,48:52]=2.
        for west,east in ((0.,0.),(.5,0.)):
            r=coarse_run(z,west,east,10.)
            self.assertEqual(r["transfer_m3"],0.)
            self.assertEqual(r["peak_discharge_m3s"],0.)
        z[:]=-1.
        self.assertEqual(coarse_run(z,0.,0.,10.)["transfer_m3"],0.)

    def test_notch_and_mass_balance(self):
        from hydro_coarse_momentum import compare
        z=np.full((50,100),-1.)
        z[:,48:52]=.25
        z[20:30,48:52]=-1.
        r=compare(z,.5,0.,10.)
        c=r["coarse"]
        self.assertGreater(c["transfer_m3"],0.)
        self.assertGreater(r["fine_transfer_m3"],0.)
        self.assertLess(c["max_cell_mass_residual_m3"],1e-7)
        self.assertLess(abs(r["coarse_dt_difference_m3"]),.1*c["transfer_m3"])
        np.testing.assert_allclose(np.array(c["final_volume_m3"])-c["initial_volume_m3"],
                                   [-c["transfer_m3"],c["transfer_m3"]],atol=1e-7)
        print("Coarse notch comparison:",r)

    def test_reversal_symmetry_and_drag(self):
        from hydro_coarse_momentum import coarse_run
        z=np.full((50,100),-1.)
        a=coarse_run(z,.2,0.,20.,manning=0.)
        b=coarse_run(z,0.,.2,20.,manning=0.)
        c=coarse_run(z,.2,0.,20.,manning=.04,loss=5.)
        self.assertAlmostEqual(a["transfer_m3"],-b["transfer_m3"],places=8)
        self.assertGreater(c["transfer_m3"],0.)
        self.assertLess(c["transfer_m3"],a["transfer_m3"])

    def test_reject_disconnected_and_one_sided(self):
        from hydro_coarse_momentum import coarse_run
        z=np.full((50,100),-1.)
        z[:,20]=2.
        with self.assertRaisesRegex(ValueError,"Disconnected"):
            coarse_run(z,.2,0.,5.)
        z[:]=-1.
        z[:,48:52]=.1
        with self.assertRaisesRegex(ValueError,"One-sided"):
            coarse_run(z,.2,0.,5.)


@unittest.skipIf(find_spec("scipy") is None,"Dedicated hydro CI installs SciPy")
class InertanceBenchmarkTests(unittest.TestCase):
    def test_uniform_section_inertance_and_geometry(self):
        from hydro_inertance_benchmark import patch,effective_length
        z=patch(100,4,1.)
        self.assertAlmostEqual(effective_length(z,.3,0.,"geom28"),28.)
        z=patch(20,8,1.)
        self.assertLess(effective_length(z,.3,0.,"geom100"),100.)
        self.assertAlmostEqual(effective_length(z,.3,0.,"geom8"),8.)

    def test_geometry_holdout_benchmark(self):
        import json
        from hydro_inertance_benchmark import run
        r=run()
        self.assertEqual(len(r["training"]),16)
        self.assertEqual(len(r["holdout"]),16)
        self.assertFalse({x["geometry"] for x in r["training"]} &
                         {x["geometry"] for x in r["holdout"]})
        for row in r["training"]+r["holdout"]:
            for p in row["predictions"].values():
                self.assertLess(p["mass_residual_m3"],1e-7)
        print("INERTANCE_BENCHMARK",json.dumps({
            k:v for k,v in r.items() if k not in ("training","holdout")}))
        for row in r["holdout"]:
            p=row["predictions"][r["selected_rule"]]
            print("INERTANCE_HOLDOUT",row["id"],row["fine_transfer_m3"],
                  p["transfer_m3"],row["selected_half_dt_transfer_m3"])


@unittest.skipIf(find_spec("scipy") is None,"Dedicated hydro CI installs SciPy")
class SectionMomentumTests(unittest.TestCase):
    def test_rest_variable_section(self):
        from hydro_inertance_benchmark import patch
        from hydro_section_momentum import run_sections
        z=patch(26,12,1.3)
        r=run_sections(z,0.,0.,5.)
        self.assertLess(abs(r["transfer_m3"]),1e-8)
        self.assertLess(r["peak_section_mean_speed_mps"],1e-9)

    def test_uniform_channel_reference(self):
        from hydro_section_momentum import run_sections
        z=np.full((50,100),-1.1)
        s=run_sections(z,.2,0.,5.)
        _,a=run(z,np.where(np.arange(100)<50,.2,0.),5.,output_interval=2.5)
        self.assertAlmostEqual(s["transfer_m3"],a["coarse_east_transfer_m3"][0,1],places=7)
        self.assertLess(s["max_section_residual_m3"],1e-7)

    def test_section_geometry_rejection(self):
        from hydro_section_momentum import run_sections
        z=np.full((50,100),-1.)
        z[24:26,:]=2.
        with self.assertRaisesRegex(ValueError,"Disconnected"):
            run_sections(z,.2,0.,5.)

    def test_fresh_geometry_benchmark(self):
        import json
        from time import perf_counter
        from hydro_inertance_benchmark import patch,effective_length
        from hydro_coarse_momentum import coarse_run
        from hydro_section_momentum import run_sections
        rows=[]
        # Entirely new geometry tuples and head/duration/friction combinations.
        for width,bank,depth in ((24,12,1.3),(48,24,.8),(90,8,1.6),(100,12,1.2)):
            z=patch(width,bank,depth)
            for head,duration,n in ((.15,5.,.02),(.4,15.,.02),(-.35,10.,.035)):
                west,east=max(head,0.),max(-head,0.)
                eta=np.where(np.arange(100)<50,west,east)
                start=perf_counter()
                r,a=run(z,eta,duration,manning=n,output_interval=2.5)
                fine_seconds=perf_counter()-start
                truth=float(a["coarse_east_transfer_m3"][0,1])
                start=perf_counter()
                s=run_sections(z,west,east,duration,manning=n)
                section_seconds=perf_counter()-start
                c=coarse_run(z,west,east,duration,manning=n,
                             length=effective_length(z,west,east,"geom100"))
                self.assertLess(s["max_section_residual_m3"],1e-7)
                self.assertNotEqual(truth,0.)
                self.assertEqual([x["time_s"] for x in s["records"]],
                                 [x["time_s"] for x in r["records"]])
                series=[(x["time_s"],x["coarse_east_transfer_m3"][0][1],
                         y["transfer_m3"]) for x,y in zip(r["records"],s["records"])]
                rows.append(dict(width_m=width,bank_m=bank,depth_m=depth,head_m=head,
                                 duration_s=duration,manning=n,fine_m3=truth,
                                 section_m3=s["transfer_m3"],inertance_m3=c["transfer_m3"],
                                 section_error=abs(s["transfer_m3"]-truth)/abs(truth),
                                 inertance_error=abs(c["transfer_m3"]-truth)/abs(truth),
                                 section_seconds=section_seconds,fine_seconds=fine_seconds,
                                 series=series))
        print("SECTION_BENCHMARK",json.dumps(rows))


@unittest.skipIf(find_spec("scipy") is None,"Dedicated hydro CI installs SciPy")
class ComplexChannelDiagnosticTests(unittest.TestCase):
    def test_curved_channel_diagnostic(self):
        import json
        from hydro_section_momentum import run_sections
        rows=[]
        y=np.arange(50)[:,None]
        x=np.arange(100)
        # Channel stays open and connected, but its centre moves laterally.
        for amplitude in (0.,8.,16.):
            center=24.5+amplitude*np.sin(2*np.pi*(x-50)/80+np.pi/3)
            z=np.where(abs(y-center[None,:])<7.,-1.2,2.)
            for head in (.25,-.25):
                west,east=max(head,0.),max(-head,0.)
                eta=np.where(x<50,west,east)
                r,a=run(z,eta,15.,output_interval=2.5)
                s=run_sections(z,west,east,15.)
                truth=float(a["coarse_east_transfer_m3"][0,1])
                self.assertGreater(truth*head,0.)
                self.assertLess(s["max_section_residual_m3"],1e-7)
                series=np.array([[u["coarse_east_transfer_m3"][0][1],v["transfer_m3"]]
                                 for u,v in zip(r["records"],s["records"])])
                self.assertEqual(len(series),7)
                # Compare interval-mean discharge, not instantaneous speed.
                q=np.diff(series,axis=0)/2.5
                rows.append(dict(amplitude_m=amplitude*2,head_m=head,
                                 fine_transfer_m3=truth,section_transfer_m3=s["transfer_m3"],
                                 endpoint_error=abs(s["transfer_m3"]-truth)/abs(truth),
                                 interval_discharge_rmse_m3s=float(np.sqrt(np.mean((q[:,0]-q[:,1])**2))),
                                 interval_discharge_nrmse=float(np.linalg.norm(q[:,0]-q[:,1])/np.linalg.norm(q[:,0]))))
        print("CURVED_DIAGNOSTIC",json.dumps(rows))

    def test_branch_rejected_but_reference_conserves(self):
        from hydro_section_momentum import run_sections
        z=np.full((50,100),2.)
        z[13:37,:50]=-1.
        z[13:23,50:]=-1.
        z[27:37,50:]=-1.
        eta=np.where(np.arange(100)<50,.3,0.)
        r,a=run(z,eta,10.,output_interval=2.5)
        self.assertGreater(a["coarse_east_transfer_m3"][0,1],0.)
        self.assertLess(r["max_cell_mass_residual_m3"],1e-7)
        with self.assertRaisesRegex(ValueError,"Disconnected"):
            run_sections(z,.3,0.,10.)
        print("BRANCH_DIAGNOSTIC fine transfer m3",a["coarse_east_transfer_m3"][0,1])

    def test_reference_axis_rotation(self):
        z=np.full((50,100),2.)
        z[15:35,:]=-1.
        eta=np.broadcast_to(np.where(np.arange(100)<50,.2,0.),z.shape)
        _,a=run(z,eta,5.,output_interval=2.5)
        _,b=run(z.T,eta.T,5.,output_interval=2.5)
        self.assertAlmostEqual(a["coarse_east_transfer_m3"][0,1],
                               b["coarse_north_transfer_m3"][1,0],places=8)


@unittest.skipIf(find_spec("scipy") is None,"Dedicated hydro CI installs SciPy")
class GroupedMomentumTests(unittest.TestCase):
    def test_disconnected_regions_not_combined(self):
        from hydro_grouped_momentum import groups
        wet=np.zeros((50,50),bool)
        wet[0:2,:5]=True
        wet[3:5,:5]=True
        ids,n=groups(wet,5)
        self.assertEqual(n,2)
        self.assertNotEqual(ids[0,0],ids[4,0])

    def test_rest_and_fine_limit(self):
        from hydro_grouped_momentum import run_grouped
        z=np.tile(np.linspace(-2.,-.5,100),(50,1))
        r=run_grouped(z,0.,2.5)
        self.assertLess(r["peak_region_mean_speed_mps"],1e-9)
        eta=np.where(np.arange(100)<50,.2,0.)
        r=run_grouped(z,eta,2.5,block=1)
        _,a=run(z,eta,2.5,output_interval=2.5)
        np.testing.assert_allclose(r["east_m3"],a["coarse_east_transfer_m3"],atol=1e-8)

    def test_wetting_rejected(self):
        from hydro_grouped_momentum import run_grouped
        z=np.full((50,100),-1.)
        z[:,50:]=.1
        with self.assertRaisesRegex(ValueError,"Changing wet topology"):
            run_grouped(z,np.where(np.arange(100)<50,.3,0.),2.5)

    def test_complex_directional_benchmark(self):
        import json
        from hydro_grouped_momentum import run_grouped
        y,x=np.indices((100,100))
        # Curved channel crosses west/east interface; branch crosses north too.
        curve=30+12*np.sin((x-50)*np.pi/55+.4)
        main=abs(y-curve)<7
        branch=(abs(x-70)<6)&(y>curve)
        scenarios=[("curved",main),("branch",main|branch),
                   ("parallel",((abs(y-20)<6)|(abs(y-70)<8)))]
        rows=[]
        for name,mask in scenarios:
            z=np.where(mask,-1.4,2.)
            eta=np.where(x<50,.3,0.)+np.where(y>=50,-.1,0.)
            r,a=run(z,eta,15.,output_interval=2.5)
            ref=np.r_[a["coarse_east_transfer_m3"][:,1],
                      a["coarse_north_transfer_m3"][1,:]]
            self.assertGreater(np.linalg.norm(ref),1e-6)
            for block in (2,5,10):
                s=run_grouped(z,eta,15.,block=block)
                val=np.r_[np.asarray(s["east_m3"])[:,1],np.asarray(s["north_m3"])[1,:]]
                self.assertLess(s["max_cell_residual_m3"],1e-7)
                self.assertLess(s["max_projection_residual"],1e-7)
                self.assertEqual(len(s["records"]),len(r["records"]))
                rows.append(dict(scenario=name,block_m=s["block_m"],regions=s["regions"],
                                 wet_pixels=s["wet_pixels"],reference_m3=ref.tolist(),
                                 grouped_m3=val.tolist(),
                                 relative_vector_error=float(np.linalg.norm(val-ref)/np.linalg.norm(ref))))
        print("GROUPED_BENCHMARK",json.dumps(rows))

@unittest.skipIf(find_spec("scipy") is None, "Dedicated hydro CI installs SciPy")
class InterfaceTests(unittest.TestCase):
    def test_compact_step_matches_every_pixel(self):
        from hydro_solver import step
        from hydro_interface_momentum import Interfaces
        rng = np.random.default_rng(928)
        y, x = np.indices((50, 100))
        wet = ((x-32)**2+(y-28)**2 > 51) & (y != 13)
        z = np.where(wet, rng.uniform(-1.5, -.8, wet.shape), 2.)
        for block in (1, 2, 5, 10):
            plan = Interfaces(z, wet, block)
            a = rng.uniform(-.2, .2, (3, plan.count))
            a[0] = plan.size*a[0]-plan.beds
            a[1:] *= a[0]
            q = plan.project(a)
            full = np.zeros((3,)+z.shape)
            full[:, wet] = q
            f = {}
            expected, _ = step(full, z, np.ones_like(wet), .05, 2., .038, mass_fluxes=f)
            east, north, _ = coarse_fluxes(f["east_m3"], f["north_m3"])
            actual, e, n = plan.advance(q, .05, .038)
            np.testing.assert_allclose(actual, expected[:, wet], rtol=0, atol=2e-13)
            np.testing.assert_allclose(e, east, rtol=0, atol=1e-13)
            np.testing.assert_allclose(n, north, rtol=0, atol=1e-13)

    def test_projected_series_both_axes(self):
        from hydro_interface_benchmark import cases, series
        from hydro_grouped_momentum import run_grouped
        from hydro_interface_momentum import experiment
        _, z, eta, _ = next(cases())
        for block in (2, 5):
            old = run_grouped(z, eta, 4., block=block, output_interval=1.)
            new, _ = experiment(z, eta, 4., block=block, output_interval=1.)
            self.assertEqual(old["steps"], new["steps"])
            self.assertLess(new["interface_faces"], 20200)
            np.testing.assert_allclose(series(old), series(new), atol=1e-9, rtol=0)

    def test_saddle_merge_and_fine_limit(self):
        from hydro_interface_benchmark import cases
        from hydro_interface_momentum import experiment
        _, z, eta, _ = list(cases())[2]
        with self.assertRaisesRegex(ValueError, "Changing wet topology"):
            experiment(z, eta, 1.)
        report, q = experiment(z, eta, 5., dynamic=True)
        self.assertEqual(report["merges"], 1)
        self.assertGreater(report["projected_block_steps"], 0)
        self.assertGreater(report["wetted"], 0)
        self.assertGreaterEqual(q[0].min(), 0.)
        self.assertLess(report["max_cell_residual_m3"], 1e-8)
        _, fine = run(z, eta, 5., output_interval=2.5)
        _, pixel = experiment(z, eta, 5., dynamic=True, block=1)
        np.testing.assert_allclose(pixel, fine["state"], rtol=0, atol=1e-13)

    def test_draining_bridge_retains_storage(self):
        from hydro_interface_momentum import experiment
        y, x = np.indices((50, 100))
        z = np.where((y >= 15) & (y < 35), np.where(x == 50, 0., -1.), 2.)
        for depth, threshold in ((.02, .01), (1.01e-6, 1e-6)):
            eta = np.where(x == 50, depth, -.1)
            r, q = experiment(z, eta, 10., dynamic=True, shoreline=threshold)
            self.assertEqual(r["splits"], 1)
            self.assertEqual(r["dried"], 20)
            self.assertLess(abs(r["mass_residual_m3"]), 1e-8)
            self.assertTrue(np.all((q[0, 15:35, 50] > 0) &
                                   (q[0, 15:35, 50] <= threshold)))

    def test_disconnected_rest_film_and_dry_domain(self):
        from hydro_interface_momentum import experiment
        y, x = np.indices((50, 50))
        z = np.where(x == 22, 1., -1.+.002*y)
        eta = np.where(x < 22, .2, -.3)
        z[4:9, 4:9] = 1.
        z[6, 6] = .2-5e-7
        for level in (eta, -3.):
            r, q = experiment(z, level, 2., dynamic=True)
            np.testing.assert_allclose(q[0], np.maximum(level-z, 0.), atol=1e-12, rtol=0)
            self.assertLess(abs(q[1:]).max(), 1e-12)
            self.assertEqual(r["merges"]+r["splits"], 0)

    def test_shoreline_is_diagnostic_only(self):
        from hydro_interface_momentum import experiment
        from hydro_interface_benchmark import cases
        _, z, eta, _ = list(cases())[3]
        a, q = experiment(z, eta, 3., dynamic=True)
        b, other = experiment(z, eta, 3., dynamic=True, shoreline=.01)
        np.testing.assert_array_equal(q, other)
        self.assertEqual(a["records"], b["records"])
        for kwargs in (dict(block=3), dict(clearance=-1), dict(shoreline=.2),
                       dict(relief=np.nan), dict(max_dt=0)):
            with self.assertRaises(ValueError):
                experiment(z, eta, 1., dynamic=True, **kwargs)

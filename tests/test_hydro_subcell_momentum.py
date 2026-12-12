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

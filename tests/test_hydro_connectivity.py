import sys
import unittest
from pathlib import Path
from importlib.util import find_spec
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
if find_spec("scipy") is not None:
    from hydro_connectivity import analyse,classify,lineage

@unittest.skipIf(find_spec("scipy") is None,"Dedicated hydro CI installs SciPy")
class ConnectivityTests(unittest.TestCase):
    def dry(self):
        return np.ones((50,50))

    def test_internal_pool_and_through_channel(self):
        a=self.dry()
        a[5:10,:]=-2
        a[20:25,20:25]=-1
        r,d=analyse({(0,0):a},(1,1),0.)
        self.assertEqual(r["multi_component_cells"],1)
        self.assertEqual(r["west_east_connected_cells"],1)
        self.assertEqual(r["south_north_connected_cells"],0)
        self.assertEqual(r["interior_pool_components"],1)
        self.assertEqual(r["interior_pool_area_m2"],100)
        self.assertEqual(r["interior_pool_volume_m3"],100)
        self.assertEqual(r["domain_components_enclosed_in_known_cells"],1)
        self.assertEqual(r["domain_components_touching_unknown"],1)
        self.assertEqual(r["known_wet_area_m2"],1100)
        self.assertEqual(r["known_water_volume_m3"],2100)
        self.assertEqual(d["node_wet_samples"].sum(),275)

    def test_bank_becomes_submerged(self):
        a=np.full((50,50),-2.)
        a[:,24:26]=.5
        low,_=analyse({(0,0):a},(1,1),0.)
        high,_=analyse({(0,0):a},(1,1),1.)
        self.assertEqual(low["multi_component_cells"],1)
        self.assertEqual(low["west_east_connected_cells"],0)
        self.assertEqual(high["multi_component_cells"],0)
        self.assertEqual(high["west_east_connected_cells"],1)
        self.assertGreater(high["known_wet_area_m2"],low["known_wet_area_m2"])
        self.assertGreater(high["known_water_volume_m3"],low["known_water_volume_m3"])

    def test_misaligned_wet_ports_do_not_join(self):
        a=self.dry();b=self.dry()
        a[5:10,:]=-2
        b[15:20,:]=-1
        r,d=analyse({(0,0):a,(0,1):b},(1,2),0.)
        self.assertEqual(r["shared_faces_with_disjoint_openings"],1)
        self.assertEqual(r["domain_wet_components"],2)
        self.assertEqual(len(d["edge_nodes"]),0)
        b[7:9,:]=-1
        r,d=analyse({(0,0):a,(0,1):b},(1,2),0.)
        self.assertEqual(len(d["edge_nodes"]),1)
        self.assertEqual(d["edge_width_m"][0],4.)
        self.assertEqual(d["edge_area_m2"][0],4.)
        self.assertEqual(d["edge_strip_factor"][0],4.)
        self.assertEqual(r["domain_wet_components"],2)  # second b channel remains separate

    def test_north_south_matching_orientation(self):
        a=self.dry();b=self.dry()
        a[:,3:8]=-3;b[:,6:9]=-1
        r,d=analyse({(0,0):a,(1,0):b},(2,1),0.)
        self.assertEqual(r["domain_wet_components"],1)
        np.testing.assert_allclose(d["edge_width_m"],[4.])
        np.testing.assert_allclose(d["edge_area_m2"],[4.])
        self.assertEqual(r["south_north_connected_cells"],2)

    def test_corner_only_and_unknown_not_connected(self):
        a=self.dry();a[20,20]=-1;a[21,21]=-1
        _,w,_,_=classify(a,0.)
        np.testing.assert_array_equal(w,[1,1])
        a[:]=-1
        r,d=analyse({(0,0):a,(0,2):a},(1,3),0.)
        self.assertFalse(d["complete_mask"][0,1])
        self.assertEqual(r["domain_wet_components"],2)
        self.assertEqual(r["domain_components_touching_unknown"],2)
        self.assertEqual(len(d["edge_nodes"]),0)
        a[25,25]=np.nan
        with self.assertRaises(ValueError):classify(a,0.)

    def test_enclosure_across_cells(self):
        a=self.dry();b=self.dry()
        a[20:30,45:]=-1;b[20:30,:5]=-1
        r,d=analyse({(0,0):a,(0,1):b},(1,2),0.)
        self.assertEqual(r["domain_wet_components"],1)
        self.assertEqual(r["domain_components_enclosed_in_known_cells"],1)
        self.assertEqual(r["interior_pool_components"],0)
        self.assertEqual(r["enclosed_wet_area_m2"],400)
        np.testing.assert_allclose(d["edge_width_m"],[20])
        np.testing.assert_allclose(d["edge_area_m2"],[20])

    def test_dry_and_exact_level(self):
        r,d=analyse({(0,0):np.zeros((50,50))},(1,1),0.)
        self.assertEqual(r["domain_wet_components"],0)
        self.assertEqual(r["known_water_volume_m3"],0)
        self.assertEqual(d["edge_nodes"].shape,(0,2))

    def test_two_distinct_links_on_same_face(self):
        a=self.dry();b=self.dry()
        a[4:6,:]=-1;a[30:35,:]=-2
        b[4:6,:]=-1;b[30:35,:]=-2
        r,d=analyse({(0,0):a,(0,1):b},(1,2),0.)
        self.assertEqual(r["domain_wet_components"],2)
        self.assertEqual(len(d["edge_nodes"]),2)
        np.testing.assert_allclose(d["edge_width_m"],[4,10])
        np.testing.assert_allclose(d["edge_area_m2"],[4,20])
        self.assertEqual(len(np.unique(d["node_global_component"])),2)

    def test_lineage_tracks_bank_merge_and_new_pool(self):
        a=self.dry()
        a[5:15,:]=-2
        a[5:15,24:26]=.5
        a[25:28,25:28]=.25
        _,lo=analyse({(0,0):a},(1,1),0.)
        _,hi=analyse({(0,0):a},(1,1),.75)
        r,d=lineage(lo,hi)
        self.assertEqual(r["upper_local_components_with_multiple_lower_components"],1)
        self.assertEqual(r["upper_local_components_without_lower_component"],1)
        self.assertEqual(r["upper_domain_components_with_multiple_lower_components"],1)
        self.assertEqual(d["lower_node_to_upper_node"].tolist(),[0,0])
        with self.assertRaises(ValueError):lineage(hi,lo)

    def test_lineage_full_wet_and_initially_dry(self):
        a=np.full((50,50),-.5)
        a[:,24:26]=.5
        _,dry=analyse({(0,0):a},(1,1),-1.)
        _,lo=analyse({(0,0):a},(1,1),0.)
        _,hi=analyse({(0,0):a},(1,1),1.)
        r,_=lineage(dry,lo)
        self.assertEqual(r["upper_local_components_without_lower_component"],2)
        r,d=lineage(lo,hi)
        self.assertEqual(r["upper_local_components_with_multiple_lower_components"],1)
        self.assertEqual(d["lower_node_to_upper_node"].tolist(),[0,0])
        self.assertEqual(hi["partial_labels"].shape,(0,50,50))
        self.assertEqual(lo["partial_labels"].shape,(1,50,50))

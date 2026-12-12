import sys
import unittest
from pathlib import Path
try:
    import numpy as np
    import scipy
    import contourpy
    import pyproj
except ImportError:
    np=None
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
try:
    if np is not None:
        from hydro_geometry import scenario
finally:
    sys.path.pop(0)

@unittest.skipIf(np is None,"geometry dependencies not installed")
class GeometryTests(unittest.TestCase):
    def test_rising_level_connects_bank(self):
        z=np.array([[-2.,.5,-3.]])
        c=np.array([[4,5,4]])
        a,*_=scenario(z,c,0)
        b,wet,largest,east,north=scenario(z,c,1)
        self.assertEqual(a["connected_components"],2)
        self.assertEqual(b["connected_components"],1)
        self.assertEqual(b["newly_covered_at_or_above_LAT_cells"],1)
        self.assertEqual(b["candidate_water_volume_m3"],75000.)
        self.assertEqual(east.tolist(),[[50.,50.]])
        self.assertTrue(largest.all())

    def test_missing_and_land_never_wet(self):
        z=np.array([[-2.,np.nan,-2.,-2.]])
        c=np.array([[4,6,3,4]])
        a,wet,*_=scenario(z,c,4)
        self.assertEqual(wet.tolist(),[[True,False,False,True]])
        self.assertEqual(a["connected_components"],2)

    def test_diagonal_contact_is_not_face_connection(self):
        z=np.array([[-1.,np.nan],[np.nan,-1.]])
        c=np.array([[4,6],[6,4]])
        a,*_=scenario(z,c,0)
        self.assertEqual(a["connected_components"],2)
        self.assertEqual(a["east_open_faces"]+a["north_open_faces"],0)

    def test_exact_level_and_empty(self):
        a,*_=scenario(np.array([[0.]]),np.array([[5]]),0)
        self.assertEqual(a["candidate_wet_cells"],0)
        self.assertIsNone(a["largest_component_fraction"])
        self.assertEqual(a["candidate_water_volume_m3"],0)

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            scenario(np.zeros((2,2)),np.zeros((1,1)),0)
        with self.assertRaises(ValueError):
            scenario(np.zeros((2,2)),np.zeros((2,2)),float("nan"))

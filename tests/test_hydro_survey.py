import sys
import unittest
from pathlib import Path
try:
    import numpy as np
    import rasterio
    import contourpy
    import pyproj
except ImportError:
    np=None
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
try:
    if np is not None:
        from hydro_survey import metrics
finally:
    sys.path.pop(0)

@unittest.skipIf(np is None,"survey development dependencies missing")
class SurveyTests(unittest.TestCase):
    def test_unaligned_datums(self):
        a=np.array([-5.,-8.,np.nan])
        b=np.array([-7.,-10.,-1.])
        r=metrics(a,b)
        self.assertEqual(r["paired_cells"],2)
        self.assertFalse(r["absolute_comparison"])
        self.assertNotIn("rmse_m",r)
        self.assertAlmostEqual(r["centred_difference_rmse_m"],0.)

    def test_documented_spatial_offset(self):
        a=np.array([-5.,-8.,-4.])
        b=np.array([-7.,-11.,-9.])
        r=metrics(a,b,np.array([2.,3.,np.nan]))
        self.assertEqual(r["paired_cells"],2)
        self.assertTrue(r["absolute_comparison"])
        self.assertEqual(r["rmse_m"],0.)

    def test_empty_and_ineligible(self):
        r=metrics(np.array([1.,2.]),np.array([1.,2.]),eligible=np.array([False,False]))
        self.assertEqual(r["paired_cells"],0)
        self.assertFalse(r["absolute_comparison"])

    def test_wrong_offset_shape(self):
        with self.assertRaises(ValueError):
            metrics(np.array([1.,2.]),np.array([1.,2.]),np.array([1.]))

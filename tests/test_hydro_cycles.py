from importlib.util import find_spec
from pathlib import Path
import sys
import unittest
import numpy as np

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root/'data'), str(root/'tools/hydro')]


@unittest.skipUnless(find_spec('scipy'), 'Requires SciPy')
class CycleTests(unittest.TestCase):
    def test_ebb_flood_and_slack(self):
        from hydro_colne_qa import cycle_check
        labels = ['flood', 'slack_after_flood', 'ebb', 'slack_after_ebb']*4
        ranges = np.repeat(['neap', 'building', 'spring', 'declining'], 4)
        obs = np.array([[-1., 0], [0., 0], [1., 0], [0., 0]]*4)
        pred = obs.copy()
        pred[0] *= -1
        pred[10] = 0
        result = cycle_check('Flag Creek', obs, pred, labels, ranges, [1, 0])
        self.assertFalse(result['missing'])
        self.assertEqual(result['scores']['neap/flood']['wrong_or_stalled'], 1)
        self.assertEqual(result['scores']['spring/ebb']['wrong_or_stalled'], 1)
        self.assertIsNone(result['scores']['spring/slack_after_ebb']['median_direction_error_deg'])

    def test_partial_coverage(self):
        from hydro_colne_qa import cycle_check
        args = ['Calshot Spit', [[0, 1]], [[0, 1]], ['ebb'], ['neap']]
        self.assertEqual(len(cycle_check(*args, [0, 1])['missing']), 15)
        with self.assertRaises(ValueError):
            cycle_check(*args, [0, 0])

    @unittest.skipUnless(all(find_spec(k) for k in ('shapely','pyproj','rasterio')), 'Survey dependencies')
    def test_split_and_unknown(self):
        from channel_check import classify
        z = np.array([[-1., 1.], [1., -1.]])
        self.assertEqual([classify(z, h) for h in (-1, 0, 2)], ['D', 'X', 'W'])
        z[0, 0] = np.nan
        self.assertEqual(classify(z, 2), '?')

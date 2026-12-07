"""Unit tests for the pure helpers in data/stream.py (run: python -m unittest discover tests)."""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data'))
import stream  # noqa: E402  (copernicusmarine is optional for these tests)


def ev(k, t, h):
    return {'k': k, 't': t, 'h': h}


class Fix(unittest.TestCase):
    def test_no_fix_is_unchanged(self):
        hw = [ev('HW', '2026-12-06T09:31Z', 1.5)]
        self.assertEqual(stream.apply_fix(hw, None), (hw, []))

    def test_hw_and_lw_shift_separately(self):
        hw = [ev('LW', '2026-12-06T03:29Z', -1.9), ev('HW', '2026-12-06T09:31Z', 1.6)]
        out, warp = stream.apply_fix(hw, {'hw': 17, 'lw': 6})
        self.assertEqual([x['t'] for x in out], ['2026-12-06T03:35Z', '2026-12-06T09:48Z'])
        self.assertEqual(warp[1][1] - warp[1][0], 17 * 60)

    def test_utc_across_bst_change(self):
        # clocks go forward at 01:00 UTC on 29 March 2026; the files stay in UTC, so nothing jumps an hour
        hw = [ev('HW', '2026-03-29T00:50Z', 1.5), ev('LW', '2026-03-29T07:05Z', -2.0)]
        out, warp = stream.apply_fix(hw, {'hw': 21, 'lw': -6})
        self.assertEqual([x['t'] for x in out], ['2026-03-29T01:11Z', '2026-03-29T06:59Z'])
        self.assertEqual(warp[1][1] - warp[0][1], (5 * 60 + 48) * 60)


class Tidy(unittest.TestCase):
    def test_drops_double_low_water_stand(self):
        x = [ev('HW', 'a', 0.23), ev('LW', 'b', -1.01), ev('HW', 'c', -0.70), ev('LW', 'd', -0.79), ev('HW', 'e', 0.11)]
        self.assertEqual([e['t'] for e in stream.tidy(x)], ['a', 'b', 'e'])

    def test_keeps_real_double_high(self):
        x = [ev('LW', 'a', -1.08), ev('HW', 'b', -0.11), ev('LW', 'c', -0.33), ev('HW', 'd', -0.12)]
        self.assertEqual(len(stream.tidy(x)), 4)


class MarineInstitute(unittest.TestCase):
    def test_parse_erddap_csv(self):
        text = ('time,Water_Level\nUTC,m\n2026-12-07T00:00:00Z,1.20\n2026-12-07T00:10:00Z,1.31\n'
                '2026-12-07T00:20:00Z,NaN\n')
        ts, hs = stream.parse_imi_csv(text)
        self.assertEqual(len(ts), 2)
        self.assertEqual(hs, [1.2, 1.31])
        self.assertEqual(ts[1] - ts[0], 600)

    def test_extremes_from_published_series(self):
        import math
        t0 = 1796601600   # 2026-12-07T00:00Z
        ts = [t0 + 600 * i for i in range(6 * 30)]   # 30 hours every 10 minutes
        hs = [2.0 + 1.5 * math.cos(2 * math.pi * (t - t0 - 3 * 3600) / 44712) for t in ts]
        ex = stream.extremes(hs, ts)
        self.assertEqual(ex[0]['k'], 'HW')
        self.assertEqual(ex[0]['t'], '2026-12-07T03:00Z')

    def test_align_takes_table_times(self):
        model = [ev('HW', '2026-12-07T09:30Z', 1.4), ev('LW', '2026-12-07T15:40Z', -1.3), ev('HW', '2026-12-07T21:55Z', 1.3)]
        table = [ev('LW', '2026-12-07T03:20Z', 0.4), ev('HW', '2026-12-07T09:41Z', 3.9),
                 ev('LW', '2026-12-07T15:58Z', 0.5), ev('HW', '2026-12-07T22:04Z', 3.8)]
        out, warp, n = stream.align_to_table(model, table)
        self.assertEqual(n, 3)
        self.assertEqual([x['t'] for x in out], ['2026-12-07T09:41Z', '2026-12-07T15:58Z', '2026-12-07T22:04Z'])
        self.assertEqual([x['h'] for x in out], [1.4, -1.3, 1.3])   # heights stay the model's
        self.assertEqual(warp[0][1] - warp[0][0], 11 * 60)

    def test_align_skips_far_matches(self):
        model = [ev('HW', '2026-12-07T09:30Z', 1.4)]
        table = [ev('HW', '2026-12-07T13:30Z', 3.9)]
        self.assertEqual(stream.align_to_table(model, table)[2], 0)


class Preview(unittest.TestCase):
    def test_strongest_hour(self):
        doc = {'id': 'x', 't0': '2026-12-06T00:00Z', 'hours': 3, 'pts': [[1, 2], [3, 4]], 'q': [1, 1],
               'u': [0, 0, 50, 60, 10, 10], 'v': [0, 0, 0, 0, 0, 0]}
        p = stream.preview(doc)
        self.assertEqual(p['t'], '2026-12-06T01:00Z')
        self.assertEqual(p['u'], [50, 60])


if __name__ == '__main__':
    unittest.main()

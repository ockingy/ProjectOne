"""Field mapping for data/admiralty.py (run: python -m unittest discover tests)."""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data'))
import admiralty as A  # noqa: E402


class Stations(unittest.TestCase):
    def test_geojson(self):
        resp = {'type': 'FeatureCollection', 'features': [
            {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [1.0167, 51.8]},
             'properties': {'Id': '0126', 'Name': 'BRIGHTLINGSEA', 'Country': 'England'}}]}
        self.assertEqual(A.stations(resp), [{'id': '0126', 'name': 'BRIGHTLINGSEA', 'lat': 51.8, 'lon': 1.0167}])

    def test_flat_list(self):
        resp = [{'stationId': 'S1', 'stationName': 'Diamond A', 'latitude': 50.8, 'longitude': -1.3}]
        self.assertEqual(A.stations(resp)[0]['name'], 'Diamond A')


class Events(unittest.TestCase):
    def test_discovery_shape(self):
        resp = [{'EventType': 'LowWater', 'DateTime': '2026-12-08T03:29:00', 'Height': 0.42},
                {'EventType': 'HighWater', 'DateTime': '2026-12-08T09:31:30.123Z', 'Height': 4.9, 'IsApproximateTime': False}]
        self.assertEqual(A.events(resp), [{'k': 'LW', 't': '2026-12-08T03:29Z', 'h': 0.42},
                                          {'k': 'HW', 't': '2026-12-08T09:31Z', 'h': 4.9}])

    def test_skips_unknown(self):
        self.assertEqual(A.events([{'EventType': 'Slack', 'DateTime': '2026-12-08T03:29:00'}]), [])


class Streams(unittest.TestCase):
    def test_series_sorted(self):
        resp = {'value': [{'DateTime': '2026-12-08T01:00:00Z', 'Direction': 270.4, 'Speed': 1.25},
                          {'DateTime': '2026-12-08T00:00:00Z', 'Direction': 90, 'Speed': 0.8}]}
        s = A.stream_series(resp)
        self.assertEqual(s['d'], [90, 270])
        self.assertEqual(s['r'], [0.8, 1.25])
        self.assertEqual(s['t'][1] - s['t'][0], 3600)

    def test_in_box_limits_and_orders(self):
        sts = [{'id': str(i), 'name': str(i), 'lat': 51.7 + i * 0.01, 'lon': 1.0} for i in range(20)]
        got = A.in_box(sts, [0.9, 51.7, 1.1, 51.84], limit=3)
        self.assertEqual(len(got), 3)
        self.assertTrue(all(51.67 <= s['lat'] <= 51.87 for s in got))


class HeightReference(unittest.TestCase):
    def test_nearest_unrelated_station_not_accepted(self):
        v={'ref':'Brightlingsea','refPos':[51.795,1.015]}
        near={'id':'wrong','name':'Other port','lat':51.795,'lon':1.015}
        right={'id':'right','name':'BRIGHTLINGSEA','lat':51.8,'lon':1.0167}
        self.assertEqual(A.height_station(v,[near,right]),right)
        with self.assertRaises(ValueError):
            A.height_station(v,[near])
        with self.assertRaises(ValueError):
            A.height_station(v,[right,{**right,'id':'duplicate'}])

    def test_reviewed_id_and_distance_gate(self):
        v={'ref':'Brightlingsea','refPos':[51.795,1.015],'admHeightStationId':'right'}
        right={'id':'right','name':'Reviewed alias','lat':51.8,'lon':1.0167}
        self.assertEqual(A.height_station(v,[right]),right)
        with self.assertRaises(ValueError):
            A.height_station(v,[{**right,'lat':52.0}])
        with self.assertRaises(ValueError):
            A.height_station({**v,'hwFrom':'harwich'},[right])

if __name__ == '__main__':
    unittest.main()

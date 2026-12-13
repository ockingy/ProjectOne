"""Independent fixtures for local experimental replay plumbing."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from importlib.util import find_spec

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT/"tools/hydro"),str(ROOT/"data")]
if not all(find_spec(dep) for dep in ("pyproj","scipy","shapely","netCDF4")):
    raise unittest.SkipTest("Offline hydro environment required")
from pilot import gauge, borders
from pilot_export import projection, connected
from pilot_compare import compare
import base64


class Pilot(unittest.TestCase):
    def test_common_cells(self):
        def run(ids, speeds):
            frame = np.array([[x, 0, 0, 100] if x is not None else [-32768]*4
                              for x in speeds], dtype="<i2")
            return dict(venue="test", seconds=900, start="t", step=50, levels=[[1]],
                        points=[[0, 0, x, 0] for x in ids], data=[base64.b64encode(frame)])
        a = run([1, 2, 3, 4], [0, 100, 300, None])
        b = run([2, 1, 4, 5], [100, 1000, 0, 0])
        stats, data = compare(a, b)
        self.assertEqual((stats["common"], stats["base_only"], stats["refined_only"]), (2, 1, 2))
        self.assertEqual(list(base64.b64decode(data[0])), [195, 0, 255, 255])
        for bad in [dict(b, start="wrong"), run([1, 1], [0, 0]), run([4], [0])]:
            with self.assertRaises(ValueError):
                compare(a, bad)

    def test_gauge(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"E24861.json"
            records = [{"measure":"https://example.org/E24861-level-tidal_level-i-15_min-mAOD",
                        "dateTime":f"2026-12-11T04:{m:02}:00Z","value":m/15}
                       for m in (0,15,30,45)]
            records.extend([dict(records[0], dateTime="2026-12-11T05:00:00Z"),
                            dict(records[1], dateTime="2026-12-11T05:15:00Z")])
            path.write_text(json.dumps(dict(items=records)))
            np.testing.assert_equal(gauge(Path(tmp),"E24861",1), [0,1,2,3,0,1])
            records[1]["measure"] = "invalid"
            path.write_text(json.dumps(dict(items=records)))
            with self.assertRaises(ValueError):
                gauge(Path(tmp),"E24861",1)

    def test_isolated_water(self):
        ij=np.array([[0,0],[0,1],[1,2],[1,3]])
        wet=np.ones(4,bool)
        seeds=np.array([True,False,False,False])
        np.testing.assert_equal(connected(wet,ij,seeds),[True,True,False,False])
        wet[0]=False
        self.assertFalse(connected(wet,ij,seeds).any())

    def test_rotation(self):
        from pyproj import Transformer, Geod
        xy=np.array([[607500.,215500.],[456000.,97000.]])
        ll,c,s=projection(xy)
        end=Transformer.from_crs(27700,4326,always_xy=True).transform(xy[:,0]+1,xy[:,1])
        bearing,_,_=Geod(ellps="WGS84").inv(*ll.T,*end)
        np.testing.assert_allclose(np.degrees(np.arctan2(c,-s)),bearing,atol=.001)
        np.testing.assert_allclose(c*c+s*s,1.)

    def test_cut(self):
        x,y=np.meshgrid(607000+50*np.arange(8),213000+50*np.arange(3))
        nodes=np.column_stack([x.ravel(),y.ravel(),np.full(x.size,4)])
        faces=[]
        for i in range(16):
            if i%8!=7:
                faces.extend([[i,i+1,i+9],[i,i+9,i+8]])
        ocean,land=borders(nodes,np.array(faces),"brightlingsea")
        self.assertEqual(len(ocean),1)
        self.assertEqual(len(ocean[0][1]),8)
        self.assertEqual(len(land),1)
        self.assertEqual(land[0][1][-1],ocean[0][1][0])


if __name__=="__main__":
    unittest.main()

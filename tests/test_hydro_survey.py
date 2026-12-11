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


    def test_survey_catalogue_filters(self):
        from hydro_survey import survey_candidates
        def row(product, year="2019", resolution="2"):
            return {"product":{"id":product,"label":product},
                    "year":{"id":year},"resolution":{"id":resolution}}
        good=row("surfzone_dem")
        self.assertEqual(survey_candidates([good,row("surfzone_hillshade"),
            row("surfzone_dem","2014"),row("surfzone_dem",resolution="1"),
            row("lidar_composite_dtm")]),[good])

    def test_local_raster_coverage_and_orientation(self):
        import tempfile, gzip, hashlib, json
        from rasterio.transform import from_origin
        from hydro_survey import compare, sha, validate_tiff
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            path=root/"survey.tif"
            # North half -2 ODN, south half -5 ODN. Explicit missing corner.
            a=np.full((100,100),-2,dtype=np.float32)
            a[50:,:]=-5
            a[:50,:50]=-9999
            with rasterio.open(path,"w",driver="GTiff",width=100,height=100,
                count=1,dtype="float32",crs="EPSG:27700",
                transform=from_origin(450000,100200,2,2),nodata=-9999) as dst:
                dst.write(a,1)
            validate_tiff(path)
            grid=np.array([[-30,-30],[-32768,0]],dtype="<i2")
            raw=gzip.compress(grid.tobytes())
            (root/"elevation.i16.gz").write_bytes(raw)
            m={"datum":"LAT","positive":"up","nx":2,"ny":2,"step_m":100,
               "epsg":27700,"x0":450000,"y0":100000,"scale_m":0.1,
               "elevation":{"file":"elevation.i16.gz","bytes":len(raw),
                            "sha256":hashlib.sha256(raw).hexdigest()}}
            (root/"manifest.json").write_text(json.dumps(m))
            compare(root,path,{"vertical_datum":"ODN","sha256":sha(path)},root)
            with np.load(root/"survey-grid-ODN.npz") as z:
                np.testing.assert_allclose(z["elevation_ODN"],[[-5,-5],[np.nan,-2]],equal_nan=True)
                self.assertEqual(z["sample_count"].tolist(),[[100,100],[0,100]])
            r=json.loads((root/"comparison.json").read_text())
            self.assertEqual(r["cells_with_90pct_coverage"],3)
            self.assertFalse(r["comparison"]["absolute_comparison"])


    def test_subgrid_storage_and_missing_samples(self):
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from hydro_subgrid import curves
        finally:
            sys.path.pop(0)
        a=np.array([[[[-2.,2.]],[[0.,np.nan]]]])
        count,mean,wet,volume=curves(a,np.array([-1.,0.,1.,3.]))
        self.assertEqual(count.item(),3)
        self.assertEqual(mean.item(),0.)
        self.assertEqual(wet.ravel().tolist(),[1,1,2,3])
        self.assertEqual(volume.ravel().tolist(),[4.,8.,16.,36.])
        self.assertTrue(np.all(np.diff(volume,axis=0)>=0))
        count,mean,wet,volume=curves(np.full((1,50,1,50),np.nan))
        self.assertEqual(count.item(),0)
        self.assertTrue(np.isnan(mean.item()))
        self.assertFalse(wet.any())
        self.assertFalse(volume.any())


    def test_brightlingsea_baseline_registration_and_integrity(self):
        import gzip, json, hashlib, tempfile
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
        try:
            from hydro_subgrid_baseline import build
        finally:
            sys.path.pop(0)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def layer(name,arr):
                data=gzip.compress(arr.tobytes())
                (root/name).write_bytes(data)
                return {"file":name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()}
            m={"schema":1,"datum":"LAT","positive":"up","epsg":32631,"step_m":100,
               "row_order":"south_to_north","registration":"cell_center",
               "elevation_encoding":"int16_le","scale_m":.1,"nodata":-32768,
               "x0":338900,"y0":5727900,"nx":2,"ny":2,
               "elevation":layer("elevation.i16.gz",np.array([[-20,-32768],[30,-32768]],dtype="<i2"))}
            q={"context":layer("context.u8.gz",np.array([[4,6],[5,0]],dtype="u1"))}
            (root/"manifest.json").write_text(json.dumps(m))
            (root/"quality-report.json").write_text(json.dumps(q))
            build(root,root/"baseline.npz")
            with np.load(root/"baseline.npz",allow_pickle=False) as b:
                self.assertEqual(int(b["epsg"]),32631)
                np.testing.assert_allclose(b["baseline_LAT_m"],[[-2,np.nan],[3,np.nan]],equal_nan=True)
                self.assertEqual(b["coastal_context"].tolist(),[[4,6],[5,0]])
            (root/"context.u8.gz").write_bytes(b"corrupt")
            with self.assertRaises(ValueError):
                build(root,root/"baseline.npz")

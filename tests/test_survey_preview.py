import json,sys,tempfile,unittest,zipfile
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
import survey_preview as s
from survey_preview_release import objects
from survey_preview_transfer import export, unpack
try:
    import rasterio  # local build dependency only (tiles are processed on the owner's machine)
except ImportError:
    rasterio = None

class SurveyPreview(unittest.TestCase):
    def test_tile_registration(self):
        self.assertEqual(s.tile_bounds("SU50se"),(455000,100000,460000,105000))
        self.assertEqual(s.tile_bounds("TL90ne"),(595000,205000,600000,210000))
        self.assertEqual(s.tile_bounds("TM01sw"),(600000,210000,605000,215000))

    def test_inventory(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp); (p/"nested").mkdir()
            def write(path,value):
                with zipfile.ZipFile(path,"w") as z:
                    z.writestr("SurfZone_DEM_2019_SU50se_2m.tif",value)
                    z.writestr("SurfZone_DEM_2019_SU50se_2m_Metadata.gpkg","test")
            write(p/"one.zip","x");write(p/"nested/copy.zip","x")
            with zipfile.ZipFile(p/"multibeam.zip","w") as z:z.writestr("other.tif","other")
            tiles,ignored=s.inventory(p)
            self.assertEqual(list(tiles),["SU50se"]);self.assertEqual(ignored,1)
            write(p/"conflict.zip","different")
            with self.assertRaises(ValueError):s.inventory(p)

    @unittest.skipIf(rasterio is None, "rasterio not installed (local survey build only)")
    def test_clipped_coastline_tile_and_tile_without_source_table(self):
        import sqlite3
        from rasterio.transform import from_origin
        from rasterio.io import MemoryFile
        def tif(left,top,w,h,value):
            with MemoryFile() as mf:
                with mf.open(driver="GTiff",width=w,height=h,count=1,dtype="float32",crs="EPSG:27700",
                             transform=from_origin(left,top,2,2),nodata=-9999) as ds:
                    ds.write(np.full((1,h,w),value,np.float32))
                return mf.read()
        def gpkg(path,table):
            with sqlite3.connect(path) as db:
                if table:
                    db.execute("create table survey_used_in_merging_process (SOURCE text)")
                    db.execute("insert into survey_used_in_merging_process values ('Northwest Regional Coastal Monitoring Programme')")
            return Path(path).read_bytes()
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            # TM59se is clipped by the coastline: 988 px wide, aligned to the square's west edge
            with zipfile.ZipFile(p/"a.zip","w") as z:
                z.writestr("SurfZone_DEM_2019_TM59se_2m.tif",tif(655000,295000,988,2500,-4.))
                z.writestr("SurfZone_DEM_2019_TM59se_2m_Metadata.gpkg",gpkg(p/"a.gpkg",True))
            # TM59sw has data but no source table: it must be left out, not credited wrongly
            with zipfile.ZipFile(p/"b.zip","w") as z:
                z.writestr("SurfZone_DEM_2019_TM59sw_2m.tif",tif(650000,295000,2500,2500,-9.))
                z.writestr("SurfZone_DEM_2019_TM59sw_2m_Metadata.gpkg",gpkg(p/"b.gpkg",False))
            tiles,_=s.inventory(p)
            box=[1.68,52.43,1.76,52.48]; m=s.geometry(box)
            mean,count,used,credit=s.sample(tiles,box,m)
            self.assertEqual([u["tile"] for u in used],["TM59se"]); self.assertEqual(s.sample.skipped,["TM59sw"])
            self.assertIn("Sefton Council",credit)
            ok=mean[np.isfinite(mean)]
            self.assertTrue(ok.size>0 and np.all(ok==-4.))
            # a tile that is not on the square's 2 m grid is refused
            with zipfile.ZipFile(p/"a.zip","w") as z:
                z.writestr("SurfZone_DEM_2019_TM59se_2m.tif",tif(655001,295000,988,2500,-4.))
                z.writestr("SurfZone_DEM_2019_TM59se_2m_Metadata.gpkg",gpkg(p/"c.gpkg",True))
            tiles,_=s.inventory(p)
            with self.assertRaisesRegex(ValueError,"registration"):s.sample(tiles,box,m)

    def test_coverage_and_no_fill(self):
        a=np.full((20,20),-2.,np.float32)
        a[:2,:10]=np.nan # 80/100; excluded
        a[10,:10]=np.nan # 90/100; accepted
        a[10:,10:]=3.
        m,c=s.aggregate(a)
        self.assertTrue(np.isnan(m[0,0]));self.assertEqual(c[0,0],80)
        self.assertEqual(c[1,0],90);self.assertEqual(m[1,0],-2.)
        self.assertEqual(m[1,1],3.)

    def test_credit_unknown_source(self):
        self.assertIn("New Forest District Council",s.credits(["Environment Agency","Southeast Regional Coastal Monitoring Programme"," "]))
        with self.assertRaises(ValueError):s.credits(["Unreviewed source"])

    def test_odn_pack_and_release_guard(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            m=dict(epsg=32630,x0=598500,y0=5614000,nx=3,ny=2,step_m=100,row_order="south_to_north",registration="cell_center")
            z=np.array([[-3.,-5.,np.nan],[-1.,-4.,1.]])
            r=s.stage("solent",[-1.6,50.67,-1,50.86],m,z,s.EA,[],p)
            self.assertEqual(r["eligible_cells"],5)
            a=objects(p,"solent")
            self.assertEqual(len(a),4)
            self.assertTrue(all(k.startswith("bathymetry/solent-odn/") for k,_,_ in a))
            self.assertEqual(a[-1][0],"bathymetry/solent-odn/latest.json")
            ptr=json.loads(a[-1][1]);self.assertEqual(ptr["version"],r["version"])
            payload=export(p,"solent")
            with tempfile.TemporaryDirectory() as other:
                self.assertEqual(unpack(payload,Path(other),"solent"),a)
                with self.assertRaises(ValueError):unpack(payload,Path(other),"brightlingsea")
            with self.assertRaises(ValueError):objects(p,"other")
            layer=p/"bathymetry/solent-odn"/r["version"]/"elevation.i16.gz"
            layer.write_bytes(b"bad")
            with self.assertRaises(ValueError):objects(p,"solent")

if __name__=="__main__":unittest.main()

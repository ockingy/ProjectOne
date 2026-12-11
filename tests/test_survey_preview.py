import json,sys,tempfile,unittest,zipfile
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"data"))
import survey_preview as s
from survey_preview_release import objects
from survey_preview_transfer import export, unpack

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

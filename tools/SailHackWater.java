// Compile/run beside a reviewed OvertureProfile.java checkout (Java 22+).
// Only water and land geometry; no unnecessary feature tags or specialist datasets.
import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.reader.SourceFeature;

public class SailHackWater implements OvertureProfile.Theme {
  @Override public String name(){return "base";}
  @Override public void processFeature(SourceFeature source, FeatureCollector features){
    var layer=source.getSourceLayer();
    if(source.isPoint() || (!layer.equals("land") && !layer.equals("water")))return;
    var subtype=source.getString("subtype");
    if(layer.equals("land") && !source.canBePolygon())return;
    var feature=OvertureProfile.createAnyFeature(source,features);
    int minZoom=layer.equals("land") ? ("land".equals(subtype)||"glacier".equals(subtype)?0:7)
      : "ocean".equals(subtype)?0:source.canBePolygon()?4:9;
    feature.setMinZoom(minZoom);
    if(source.canBePolygon())feature.setMinPixelSize(0);
    if(subtype!=null)feature.setAttr("subtype",subtype);
  }
  public static void main(String[] args) throws Exception {
    OvertureProfile.run(Arguments.fromArgsOrConfigFile(args).orElse(Arguments.of("maxzoom",15)),new SailHackWater());
  }
}

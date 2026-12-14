/* Isolated experiment: never feeds geometry into production tide or depth models. */
(() => {
  'use strict';
  const URL = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-11-18.0/base.pmtiles';
  const venues = {
    brightlingsea: [[1.015,51.803],13],
    dart: [[-3.59,50.37],12.5],
    medina: [[-1.30,50.745],12.5],
    thames: [[-0.31,51.43],12],
    garda: [[10.75,45.72],10],
    sydney: [[151.25,-33.85],12],
    sf: [[-122.39,37.81],11],
    world: [[0,20],1]
  };
  const status = document.getElementById('status');
  const report = (message,error=false) => {status.textContent=message;status.dataset.error=String(error);};
  async function boot() {
    if (!window.maplibregl || !window.pmtiles) throw new Error('Map libraries unavailable; check network access.');
    const archive = new pmtiles.PMTiles(URL);
    const protocol = new pmtiles.Protocol();
    protocol.add(archive);
    maplibregl.addProtocol('pmtiles',protocol.tile);
    const header = await archive.getHeader();
    const metadata = await archive.getMetadata();
    const names = (metadata.vector_layers || []).map(layer=>layer.id);
    if (!names.includes('land') || !names.includes('water')) throw new Error('Archive does not expose expected land and water layers: '+names.join(', '));
    const polygon = ['==',['geometry-type'],'Polygon'];
    const layers = [
      {id:'background',type:'background',paint:{'background-color':'#aab8c1'}},
      {id:'land',type:'fill',source:'overture','source-layer':'land',filter:polygon,paint:{'fill-color':'#e9e4cf'}},
      {id:'water',type:'fill',source:'overture','source-layer':'water',filter:polygon,paint:{'fill-color':'#76c5e4'}},
      {id:'streams',type:'line',source:'overture','source-layer':'water',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#398db4','line-width':['interpolate',['linear'],['zoom'],8,0.5,16,2]}}
    ];
    const map = new maplibregl.Map({
      container:'map',center:venues.brightlingsea[0],zoom:venues.brightlingsea[1],
      maxZoom:20,renderWorldCopies:true,hash:true,
      style:{version:8,sources:{overture:{type:'vector',url:'pmtiles://'+URL,attribution:'<a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'}},layers}
    });
    map.addControl(new maplibregl.NavigationControl(),'top-right');
    map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-left');
    let tileError=false;
    map.on('error',event=>{tileError=true;report('Map error: '+(event.error?.message || 'tile request failed'),true);});
    const describe=()=>{
      const c=map.getCenter();
      document.getElementById('position').textContent=c.lat.toFixed(5)+', '+c.lng.toFixed(5)+' · zoom '+map.getZoom().toFixed(1)+' · native tile max zoom '+header.maxZoom+(map.getZoom()>header.maxZoom?' (overzoom: no additional detail)':'');
    };
    map.on('move',describe);
    describe();
    map.on('idle',()=>{
      if(tileError || !map.isSourceLoaded('overture'))return;
      const counts=['land','water','streams'].map(id=>id+': '+map.queryRenderedFeatures({layers:[id]}).length);
      report('Archive connected · visible tile features (may include duplicates): '+counts.join(' · '));
    });
    document.getElementById('venue').addEventListener('change',e=>{
      const v=venues[e.target.value];tileError=false;report('Loading selected venue…');
      map.jumpTo({center:v[0],zoom:v[1]});
    });
    for(const id of ['land','water','streams']){
      const control=document.getElementById(id);
      control.disabled=true;
      map.once('load',()=>{
        control.disabled=false;
        control.addEventListener('change',()=>map.setLayoutProperty(id,'visibility',control.checked?'visible':'none'));
      });
    }
    map.once('load',()=>{
      try { window.SailHackSurveyPreview.attach(map); }
      catch(error){ document.getElementById('survey-status').textContent='DEFRA overlay failed: '+error.message; }
    });
    report('Archive metadata loaded · requesting visible tiles…');
  }
  boot().catch(error=>report('Connection failed: '+error.message,true));
})();
"""Static survey connectivity, never a navigation or tide prediction.
Rows south-to-north. Only fully sampled 100 m cells enter the graph.
"""
import argparse
import json
import tempfile
from pathlib import Path
import numpy as np
from scipy.ndimage import label
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

N=50
FOUR=np.array([[0,1,0],[1,1,1],[0,1,0]],dtype=np.uint8)
# W,E,S,N; corresponding strips on opposing edges have the same order.
DELTAS=((0,-1),(0,1),(-1,0),(1,0))


def classify(bed,level,*,return_labels=False):
    z=np.asarray(bed,float)
    if z.shape!=(N,N) or not np.isfinite(z).all() or not np.isfinite(level):
        raise ValueError('Require complete finite 50 x 50 bed and finite stage')
    wet=z<level
    if wet.all():labels=np.ones(z.shape,np.int32);n=1
    elif not wet.any():labels=np.zeros(z.shape,np.int32);n=0
    else:labels,n=label(wet,structure=FOUR)
    ports=np.stack((labels[:,0],labels[:,-1],labels[0,:],labels[-1,:]))
    counts=np.bincount(labels.ravel(),minlength=n+1)[1:]
    volumes=np.bincount(labels.ravel(),weights=np.maximum(level-z,0).ravel(),minlength=n+1)[1:]*4
    touch=np.zeros((n+1,4),bool)
    for e in range(4):touch[np.unique(ports[e]),e]=True
    result=(ports,counts,volumes,touch[1:])
    return (*result,labels) if return_labels else result


def analyse(cells,shape,level):
    if not np.isfinite(level) or len(shape)!=2 or min(shape)<1 or not cells:
        raise ValueError('Invalid or empty analysis domain')
    ny,nx=shape
    if any(not (0<=r<ny and 0<=c<nx) for r,c in cells):raise ValueError('Cell outside grid')
    positions=sorted(cells);index={p:i for i,p in enumerate(positions)}
    ports=np.zeros((len(positions),4,N),np.int32)
    counts=[];volumes=[];touches=[];owners=[];offset=0
    starts=[];partial_index=[];partial_labels=[]
    component_count=np.zeros(shape,np.int16);wet_count=np.zeros(shape,np.uint16)
    known=np.zeros(shape,bool)
    for i,(r,c) in enumerate(positions):
        p,w,v,t,labels=classify(cells[r,c],level,return_labels=True)
        starts.append(offset)
        n=len(w);known[r,c]=True;component_count[r,c]=n;wet_count[r,c]=w.sum()
        if 0<wet_count[r,c]<N*N:
            partial_index.append(i);partial_labels.append(labels.astype(np.uint16))
        ports[i]=np.where(p>0,p+offset,0)
        counts.extend(w);volumes.extend(v);touches.extend(t);owners.extend([i]*n);offset+=n
    w=np.asarray(counts,np.int32);v=np.asarray(volumes,float)
    touch=np.asarray(touches,bool).reshape(-1,4);owner=np.asarray(owners,np.int32)
    exposed=np.zeros(offset,bool);edges=[];widths=[];areas=[];factors=[];blocked_pairs=0
    for i,(r,c) in enumerate(positions):
        z=cells[r,c]
        for side,(dr,dc) in enumerate(DELTAS):
            neighbor=(r+dr,c+dc);j=index.get(neighbor);a=ports[i,side]
            if j is None:
                exposed[a[a>0]-1]=True
                continue
            if side not in (1,3):continue
            b=ports[j,side^1];both=(a>0)&(b>0)
            if a.any() and b.any() and not both.any():blocked_pairs+=1
            if not both.any():continue
            other=cells[neighbor]
            za,zb=(z[:,-1],other[:,0]) if side==1 else (z[-1,:],other[0,:])
            depth=level-np.maximum(za[both],zb[both])
            pairs,inv=np.unique(np.column_stack((a[both]-1,b[both]-1)),axis=0,return_inverse=True)
            edges.extend(pairs);widths.extend(np.bincount(inv)*2.)
            areas.extend(np.bincount(inv,weights=depth)*2.)
            factors.extend(np.bincount(inv,weights=depth**(5/3))*2.)
    edge=np.asarray(edges,np.int32).reshape(-1,2)
    graph=coo_matrix((np.ones(len(edge)),(edge[:,0],edge[:,1])),shape=(offset,offset)).tocsr()
    ng,gid=connected_components(graph,directed=False)
    gexposed=np.zeros(ng,bool);gexposed[gid[exposed]]=True
    internal=~touch.any(axis=1);closed=~gexposed[gid]
    ew=touch[:,0]&touch[:,1];sn=touch[:,2]&touch[:,3];anywet=wet_count>0
    stats={'level_m_ODN':float(level),'complete_cells':len(cells),'wet_cells':int(anywet.sum()),
        'partially_wet_cells':int((anywet&(wet_count<2500)).sum()),
        'multi_component_cells':int((component_count>1).sum()),'local_wet_components':offset,
        'interior_pool_components':int(internal.sum()),'interior_pool_area_m2':int(w[internal].sum()*4),
        'interior_pool_volume_m3':float(v[internal].sum()),
        'west_east_connected_cells':int(len(np.unique(owner[ew]))),
        'south_north_connected_cells':int(len(np.unique(owner[sn]))),
        'shared_faces_with_disjoint_openings':blocked_pairs,'component_links':len(edge),
        'domain_wet_components':int(ng),'domain_components_touching_unknown':int(gexposed.sum()),
        'domain_components_enclosed_in_known_cells':int((~gexposed).sum()),
        'enclosed_wet_area_m2':int(w[closed].sum()*4),
        'known_wet_area_m2':int(w.sum()*4),'known_water_volume_m3':float(v.sum())}
    arrays={'cell_rc':np.asarray(positions,np.int32),'complete_mask':known,'component_count':component_count,
        'wet_count':wet_count,'ports':ports,'cell_node_start':np.asarray(starts,np.int32),
        'partial_cell_index':np.asarray(partial_index,np.int32),
        'partial_labels':np.asarray(partial_labels,np.uint16).reshape(-1,N,N),
        'node_cell_index':owner,'node_wet_samples':w,'node_volume_m3':v,
        'node_edge_touch':touch,'node_global_component':gid,'global_touches_unknown':gexposed,
        'edge_nodes':edge,'edge_width_m':np.asarray(widths,float),'edge_area_m2':np.asarray(areas,float),
        'edge_strip_factor':np.asarray(factors,float),'level_ODN':np.asarray(level)}
    return stats,arrays


def lineage(lower,upper):
    """Rising-level nesting of local/global components; no dynamic mass exchange.

    A lower component must map to precisely one upper component. Reverse
    links indicate possible geometric splits on a falling stage, not
    the time at which a pool actually drains or fills.
    """
    if (not np.array_equal(lower['cell_rc'],upper['cell_rc'])
        or float(lower['level_ODN'])>=float(upper['level_ODN'])):
        raise ValueError('Lineage requires matching cells and increasing levels')
    maps=[{int(i):a for i,a in zip(d['partial_cell_index'],d['partial_labels'])}
          for d in (lower,upper)]
    result=np.full(len(lower['node_wet_samples']),-1,np.int32)
    for i,(r,c) in enumerate(lower['cell_rc']):
        count=int(lower['wet_count'][r,c])
        if not count:continue
        old_start=int(lower['cell_node_start'][i])
        new_start=int(upper['cell_node_start'][i])
        newer=int(upper['wet_count'][r,c])
        if newer<count:raise ValueError('Wet area decreases at higher stage')
        if newer==N*N:
            n=int(lower['component_count'][r,c]);result[old_start:old_start+n]=new_start
            continue
        a,b=maps[0][i],maps[1][i]
        wet=a>0
        if np.any(b[wet]==0):raise ValueError('Wet pixel became dry at higher stage')
        pairs=np.unique(np.column_stack((a[wet],b[wet])),axis=0)
        if len(pairs)!=len(np.unique(pairs[:,0])):raise ValueError('Component split at higher stage')
        result[old_start+pairs[:,0].astype(int)-1]=new_start+pairs[:,1].astype(int)-1
    if np.any(result<0):raise ValueError('Unmapped lower component')
    global_pairs=np.unique(np.column_stack((lower['node_global_component'],
                              upper['node_global_component'][result])),axis=0)
    if len(global_pairs)!=len(np.unique(global_pairs[:,0])):raise ValueError('Domain component split at higher stage')
    dest=np.bincount(result,minlength=len(upper['node_wet_samples']))
    gdest=np.bincount(global_pairs[:,1],minlength=len(upper['global_touches_unknown']))
    stats={'lower_m_ODN':float(lower['level_ODN']),'upper_m_ODN':float(upper['level_ODN']),
           'upper_local_components_with_multiple_lower_components':int((dest>1).sum()),
           'upper_local_components_without_lower_component':int((dest==0).sum()),
           'upper_domain_components_with_multiple_lower_components':int((gdest>1).sum()),
           'upper_domain_components_without_lower_component':int((gdest==0).sum())}
    return stats,{'lower_node_to_upper_node':result,'lower_to_upper_domain_pairs':global_pairs}


def sample_cells(archives,grid):
    """Checked bilinear inverse CRS at 2 m centres, no filling unknown samples."""
    import rasterio
    from rasterio.warp import transform_bounds
    from pyproj import Transformer
    from hydro_subgrid import prepare
    with np.load(grid,allow_pickle=False) as a:
        ny,nx=a['count'].shape
        epsg,x0,y0,step=(int(a[k]) for k in ('epsg','x0','y0','step_m'))
    if epsg not in (32630,32631) or step!=100 or min(nx,ny)<1 or nx*ny>200000:
        raise ValueError('Unsupported pilot grid')
    inverse=Transformer.from_crs(epsg,27700,always_xy=True)
    cells={};partial=0;empty=0
    with tempfile.TemporaryDirectory() as tmp:
        tiles=prepare(archives,Path(tmp));sources=[]
        for path,meta in tiles:
            with rasterio.open(path) as src:
                t=src.transform
                if not np.allclose([t.a,t.b,t.d,t.e],[2,0,0,-2],rtol=0,atol=1e-8):
                    raise ValueError('Unexpected raster orientation')
                if t.c%5000 or t.f%5000:raise ValueError('Unexpected tile registration')
                bounds=transform_bounds(src.crs,epsg,*src.bounds,densify_pts=21)
                sources.append((src.bounds,bounds,src.read(1,masked=True).filled(np.nan)))
        for r in range(0,ny,10):
            nr=min(10,ny-r);bottom=y0+r*100;top=bottom+nr*100
            for c in range(0,nx,10):
                nc=min(10,nx-c);left=x0+c*100;right=left+nc*100
                relevant=[(b,a) for b,(l,s,e,n),a in sources if l<right and e>left and s<top and n>bottom]
                if not relevant:empty+=nr*nc;continue
                gx,gy=np.meshgrid(left+100*np.arange(nc+1),bottom+100*np.arange(nr+1))
                cx,cy=inverse.transform(gx,gy)
                def interpolate(z,f):
                    u=f[None,None,None,:];v=f[None,:,None,None]
                    return ((1-v)*((1-u)*z[:-1,:-1][:,None,:,None]+u*z[:-1,1:][:,None,:,None])+
                            v*((1-u)*z[1:,:-1][:,None,:,None]+u*z[1:,1:][:,None,:,None])).reshape(nr*len(f),nc*len(f))
                f=np.array([.25,.75])
                qx=left+(np.arange(nc)[:,None]+f).ravel()*100
                qy=bottom+(np.arange(nr)[:,None]+f).ravel()*100
                xx,yy=np.meshgrid(qx,qy);ex,ey=inverse.transform(xx,yy)
                if max(np.max(np.abs(interpolate(cx,f)-ex)),np.max(np.abs(interpolate(cy,f)-ey)))>.01:
                    raise ValueError('Coordinate approximation exceeds 1 cm at check points')
                f=(np.arange(N)+.5)/N
                bx,by=interpolate(cx,f),interpolate(cy,f)
                a=np.full(bx.shape,np.nan,np.float32);owned=np.zeros(bx.shape,bool)
                for b,src in relevant:
                    ix=np.floor((bx-b.left)/2).astype(np.int32);iy=np.floor((b.top-by)/2).astype(np.int32)
                    m=(ix>=0)&(ix<src.shape[1])&(iy>=0)&(iy<src.shape[0])
                    if np.any(m&owned):raise ValueError('Overlapping native tiles')
                    owned|=m;a[m]=src[iy[m],ix[m]]
                blocks=a.reshape(nr,N,nc,N).transpose(0,2,1,3)
                coverage=np.isfinite(blocks).sum(axis=(2,3))
                partial+=int(((coverage>0)&(coverage<N*N)).sum());empty+=int((coverage==0).sum())
                for rr,cc in zip(*np.where(coverage==N*N)):
                    cells[r+rr,c+cc]=blocks[rr,cc].copy()
        inventory=[meta for _,meta in tiles]
    return cells,(ny,nx),{'epsg':epsg,'x0':x0,'y0':y0,'step_m':step,'partial_cells_excluded':partial,
                          'unsampled_cells_excluded':empty,'tiles':inventory}


def build(archives,grid,out,levels):
    levels=np.asarray(levels,float)
    if levels.ndim!=1 or not len(levels) or len(levels)>33 or not np.isfinite(levels).all() or np.any(np.diff(levels)<=0):
        raise ValueError('Require strictly increasing finite levels (max 33)')
    cells,shape,info=sample_cells(archives,grid)
    out.mkdir(parents=True,exist_ok=True)
    report={'status':'experimental static geometry only; no navigation or currents','datum':'ODN','shape':shape,
        'sample_spacing_m':2,'row_order':'south_to_north','port_order':['west','east','south','north'],
        **info,'levels':[],'transitions':[],'limitations':['Only 100% sampled cells; excluded cells unknown, not dry.',
        'Nearest native raster samples on 2 m UTM centres; bilinear CRS checked at four interior points per cell to 1 cm. Mixed survey dates and filled gaps retained.',
        'No diagonal links or interpolation of unsampled strips. Enclosed means in sampled geometry at this hypothetical level only.',
        'Unknown-contact components are not verified sea-connected. Level slices have independent node IDs; no dynamic mass transfer across levels.',
        'No datum conversion, actual tide, minimum navigable depth, hydraulic calibration or production use.']}
    previous=None
    for i,h in enumerate(levels):
        stats,arrays=analyse(cells,shape,h)
        np.savez_compressed(out/f'connectivity-{i:02d}.npz',**arrays,epsg=info['epsg'],x0=info['x0'],y0=info['y0'],step_m=100)
        report['levels'].append(stats);print(json.dumps(stats),flush=True)
        if previous is not None:
            transition,links=lineage(previous,arrays)
            np.savez_compressed(out/f'lineage-{i-1:02d}-{i:02d}.npz',**links)
            report['transitions'].append(transition)
        previous=arrays
    (out/'connectivity-report.json').write_text(json.dumps(report,indent=2)+'\n')
    return report


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--grid',type=Path,required=True)
    p.add_argument('--archives',type=Path,nargs='+',required=True);p.add_argument('--out',type=Path,required=True)
    p.add_argument('--levels',type=float,nargs='+',default=[-2.,0.,2.]);a=p.parse_args()
    build(a.archives,a.grid,a.out,a.levels)

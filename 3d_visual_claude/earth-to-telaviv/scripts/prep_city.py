import sys,json,math,numpy as np
from PIL import Image,ImageDraw,ImageFilter
from shapely.geometry import Polygon,Point,LineString
from shapely.ops import polygonize,unary_union,linemerge
from shapely.strtree import STRtree
import mapbox_earcut as ec
D,W=sys.argv[1:3]; rng=np.random.default_rng(7)
LAT0,LON0=32.0745,34.7915;R=6371000.;k=math.pi/180;c0=math.cos(LAT0*k)
xy=lambda g:[((p['lon']-LON0)*k*R*c0,(p['lat']-LAT0)*k*R) for p in g if p]
def num(s):
    try:return float(str(s).split()[0].replace('m','').split(';')[0])
    except:return None
def polys(e):
    if e['type']=='way':
        g=xy(e.get('geometry',[]))
        if len(g)<4 or g[0]!=g[-1]:return[]
        p=Polygon(g);p=p if p.is_valid else p.buffer(0)
        return [q for q in getattr(p,'geoms',[p]) if q.geom_type=='Polygon' and q.area>1]
    o=[LineString(xy(m['geometry'])) for m in e.get('members',[]) if m.get('role')!='inner' and len(m.get('geometry')or[])>1]
    i=[LineString(xy(m['geometry'])) for m in e.get('members',[]) if m.get('role')=='inner' and len(m.get('geometry')or[])>1]
    if not o:return[]
    out=unary_union(list(polygonize(unary_union(o))));inn=list(polygonize(unary_union(i))) if i else []
    if inn: out=out.difference(unary_union(inn))
    return [q for q in getattr(out,'geoms',[out]) if q.geom_type=='Polygon' and q.area>1]
B=[];parts=[]
for e in json.load(open(D+'/bld.json'))['elements']:
    t=e.get('tags',{});isp='building:part' in t and t['building:part']!='no'
    if t.get('building') in('roof','no') or t.get('location')=='underground':continue
    for p in polys(e):
        p=p.simplify(.25);h=num(t.get('height'));lv=num(t.get('building:levels'))
        if not h and lv:h=lv*3.4+1
        r=(abs(hash((round(p.centroid.x),round(p.centroid.y))))%1000)/1000
        if not h: h=(4+r*2) if p.area<60 else (10+int(r*4)*3.3 if p.area<1500 else 12+r*10)
        mh=num(t.get('min_height')) or (num(t.get('building:min_level'))or 0)*3.4
        if mh>=h: mh=0
        (parts if isp else B).append((p,h,mh,r))
tr=STRtree([p[0] for p in parts]);keep=[]
for b in B:
    ix=tr.query(b[0]);cov=0
    if len(ix):
        try:cov=unary_union([parts[i][0] for i in ix]).intersection(b[0]).area/b[0].area
        except Exception:pass
    if cov<.35: keep.append(b)
A=[b for b in keep+parts if b[0].geom_type=='Polygon' and not b[0].is_empty]
# thin buildings out toward the data's edge so the city has no hard rectangular border
A=[b for b in A if b[3]>(max(abs(b[0].centroid.x),abs(b[0].centroid.y))-2900)/1150]
print('buildings',len(A),'parts',len(parts))
V=[];F=[];UV=[];AT=[];nv=0   # triangles; AT=(rand,height,isroof)
def tri(vs,fs,uv,at):
    global nv
    V.append(np.array(vs,'f4'));F.append(np.array(fs,'i4')+nv);UV.append(np.array(uv,'f4'))
    AT.append(np.tile(np.array(at,'f4'),(len(vs),1)));nv+=len(vs)
def extrude(p,z0,z1,r,hh):
    rings=[np.array(q.coords)[:-1] for q in [p.exterior,*p.interiors]]
    if p.exterior.is_ccw is False: rings[0]=rings[0][::-1]
    rings=[rings[0]]+[ (q if not Polygon(q).exterior.is_ccw else q[::-1]) for q in rings[1:]]
    allp=np.concatenate(rings);ends=np.cumsum([len(q) for q in rings]).astype('u4')
    t=ec.triangulate_float64(allp,ends).reshape(-1,3)
    if len(t):
        a,b,c=allp[t[:,0]],allp[t[:,1]],allp[t[:,2]]
        cr=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b[:,1]-a[:,1])*(c[:,0]-a[:,0]);t[cr<0]=t[cr<0][:,::-1]
        tri(np.c_[allp,np.full(len(allp),z1)],t,allp,(r,hh,1))
    for q in rings:
        n=np.roll(q,-1,0);L=np.hypot(*(n-q).T);s=np.r_[0,np.cumsum(L)[:-1]];m=len(q)
        vs=np.concatenate([np.c_[q,np.full(m,z0)],np.c_[n,np.full(m,z0)],np.c_[n,np.full(m,z1)],np.c_[q,np.full(m,z1)]])
        uv=np.concatenate([np.c_[s,np.full(m,z0)],np.c_[s+L,np.full(m,z0)],np.c_[s+L,np.full(m,z1)],np.c_[s,np.full(m,z1)]])
        i=np.arange(m);tri(vs,np.concatenate([np.c_[i,i+m,i+2*m],np.c_[i,i+2*m,i+3*m]]),uv,(r,hh,0))
def box(cx,cy,z0,sx,sy,sz,a,r):
    c,s=math.cos(a),math.sin(a);q=np.array([[-1,-1],[1,-1],[1,1],[-1,1]])*[sx/2,sy/2]
    extrude(Polygon(q@np.array([[c,s],[-s,c]])+[cx,cy]),z0,z0+sz,r,5)
for p,h,mh,r in A:
    extrude(p,mh,h,r,h)
    c=p.representative_point();d=math.hypot(c.x,c.y)
    if d<3200 and p.area>90 and h<200:
        q=np.array(p.minimum_rotated_rectangle.exterior.coords);a=math.atan2(*(q[1]-q[0])[::-1])
        if h>9: box(c.x,c.y,h,4+3*r,4.5,2.8+(h>60)*3,a,r)        # stair / lift head
        x0,y0,x1,y1=p.bounds;inner=p.buffer(-1.5)
        for _ in range(min(12,int(p.area/45))):                     # solar boilers, AC units
            x,y=rng.uniform(x0,x1),rng.uniform(y0,y1)
            if inner.contains(Point(x,y)): box(x,y,h,2,1.3,1.3,a,rng.random())
N=8192;half=4100.;px=lambda pts:[((x+half)/(2*half)*N,(half-y)/(2*half)*N) for x,y in pts]
mask=Image.new('L',(N,N),0);dm=ImageDraw.Draw(mask)
for p,*_ in A: dm.polygon(px(p.exterior.coords),fill=255)
# ground raster
tiles=json.load(open(W+'/tiles.json'));tx,ty,n=tiles['14'];g=Image.open(W+'/g14.jpg')
def g14(x,y):
    lon=LON0+x/(k*R*c0);lat=LAT0+y/(k*R);M=2**14
    return ((lon+180)/360*M-tx)*256,((1-math.asinh(math.tan(lat*k))/math.pi)/2*M-ty)*256
a=g14(-half,half);b=g14(half,-half)
base=g.transform((N,N),Image.EXTENT,(*a,*b),Image.BICUBIC)
im=base.copy();dr=ImageDraw.Draw(im);trees=[]
W_={'motorway':15,'motorway_link':7,'trunk':14,'primary':14,'primary_link':7,'secondary':11,'secondary_link':6,'tertiary':9,'tertiary_link':6,'residential':7,'living_street':6,'unclassified':7,'service':4,'pedestrian':5,'footway':1.8,'path':1.5,'cycleway':2}
COL={'park':(74,92,48),'garden':(74,92,48),'grass':(84,102,52),'village_green':(84,102,52),'meadow':(112,112,66),'scrub':(84,92,54),'wood':(52,72,38),'forest':(52,72,38),'pitch':(76,112,62),'dog_park':(130,118,86),'playground':(150,126,96),'beach':(212,190,148),'sand':(212,190,148),'water':(26,58,74),'swimming_pool':(70,160,185),'cemetery':(130,128,104),'golf_course':(84,112,52),'recreation_ground':(92,108,58)}
roads=[];areas=[]
for e in json.load(open(D+'/land.json'))['elements']:
    t=e.get('tags',{});h=t.get('highway')
    if h in W_ and e['type']=='way' and t.get('tunnel')!='yes': roads.append((W_[h],h,xy(e['geometry'])))
    for q in('leisure','landuse','natural'):
        if t.get(q) in COL:
            for p in polys(e): areas.append((p.area,t[q],p))
for ar,ty_,p in sorted(areas,key=lambda s:-s[0]):
    dr.polygon(px(p.exterior.coords),fill=COL[ty_])
    dens={'park':150,'garden':110,'wood':60,'forest':60,'grass':260,'scrub':260,'village_green':260,'cemetery':300}.get(ty_)
    if dens and ar<2e6:
        x0,y0,x1,y1=p.bounds;m=int((x1-x0)*(y1-y0)/dens);P=np.c_[rng.uniform(x0,x1,m),rng.uniform(y0,y1,m)]
        import shapely;trees.append(P[shapely.contains_xy(p,P[:,0],P[:,1])])
s=N/(2*half);roads.sort()
def line(pts,w,c): dr.line(px(pts),fill=c,width=max(1,round(w*s)),joint='curve')
for w,h,p in roads:
    if w>=6: line(p,w+4,(158,150,138))
for w,h,p in roads: line(p,w,(172,162,146) if h in('footway','path','pedestrian') else (150,96,80) if h=='cycleway' else (70,70,73))
cars=[]
for w,h,p in roads:
    if len(p)<2:continue
    L=LineString(p)
    if w>=9:
        q=0
        while q<L.length:
            u=L.interpolate(q);v=L.interpolate(min(q+3,L.length));dr.line(px([(u.x,u.y),(v.x,v.y)]),fill=(205,205,200),width=1);q+=9
    if h in('footway','path','cycleway','pedestrian'):continue
    big=w>=9;q=rng.uniform(0,20)
    while q<L.length-1:
        u=L.interpolate(q);v=L.interpolate(q+1);a=math.atan2(v.y-u.y,v.x-u.x)
        lanes=[o for o in np.arange(-w/2+1.8,w/2-1,3.2)] if big else [w/2-1.1,-(w/2-1.1)]
        o=lanes[rng.integers(len(lanes))]
        if math.hypot(u.x,u.y)<3500: cars.append((u.x-math.sin(a)*o,u.y+math.cos(a)*o,a,rng.random()))
        q+=rng.exponential(12 if big else 14)+3
    if h in('residential','tertiary','secondary','living_street'):
        q=np.arange(4,L.length,9.)
        for z in q:
            if rng.random()<.72:
                u=L.interpolate(z);v=L.interpolate(z+.5);a=math.atan2(v.y-u.y,v.x-u.x);o=(w/2+1.6)*(1 if rng.random()<.5 else -1)
                trees.append(np.array([[u.x-math.sin(a)*o,u.y+math.cos(a)*o]]))
im=im.filter(ImageFilter.GaussianBlur(.6));ar=np.asarray(im).astype('f4')
nz=np.asarray(Image.fromarray(rng.integers(0,255,(N//3,N//3),'u1')).resize((N,N),3)).astype('f4')/255-.5
ar*=(1+.22*nz)[...,None]
Image.fromarray(np.clip(ar,0,255).astype('u1')).save(W+'/city.jpg',quality=94)
T=np.concatenate(trees);T=T[(np.abs(T)<half-5).all(1)];mk=np.asarray(mask)
ix=((T[:,0]+half)*s).astype(int);iy=((half-T[:,1])*s).astype(int);T=T[mk[iy,ix]==0]
np.savez(W+'/city.npz',V=np.concatenate(V),F=np.concatenate(F),UV=np.concatenate(UV),AT=np.concatenate(AT),trees=T.astype('f4'),cars=np.array(cars,'f4'))
print('tris',sum(map(len,F)),'trees',len(T),'cars',len(cars))
im.resize((1400,1400)).save(W+'/cityprev.png')

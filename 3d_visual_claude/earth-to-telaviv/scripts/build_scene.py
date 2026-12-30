"""Earth -> Tel Aviv opener. Units: km, origin = Azrieli Center, X east, Y north, Z up.
blender -b -P build_scene.py -- [--save] [--frames 1,20,96] [--pct 40] [--spp 24] [--out DIR]"""
import bpy,sys,os,json,math,argparse,numpy as np
from mathutils import Vector,Matrix
ap=argparse.ArgumentParser();ap.add_argument('--save',action='store_true');ap.add_argument('--frames',default='')
ap.add_argument('--pct',type=int,default=100);ap.add_argument('--spp',type=int,default=64);ap.add_argument('--out',default='/tmp')
a=ap.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));TEX=ROOT+'/textures/'
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
R=6371.;K=math.pi/180;LAT0,LON0=32.0745,34.7915;FPS=24;NF=96
def ecef(lat,lon): lat,lon=np.asarray(lat)*K,np.asarray(lon)*K;return np.stack([np.cos(lat)*np.cos(lon),np.cos(lat)*np.sin(lon),np.sin(lat)],-1)
def enu(lat,lon):
    u=ecef(lat,lon);lo,la=lon*K,lat*K
    e=np.array([-math.sin(lo),math.cos(lo),0]);n=np.array([-math.sin(la)*math.cos(lo),-math.sin(la)*math.sin(lo),math.cos(la)]);return np.array([e,n,u])
M0=enu(LAT0,LON0)
def P3(lat,lon,h=0): return ((R+h)*ecef(lat,lon)-R*M0[2])@M0.T
# ---------- mesh helpers
def mesh(name,V,F,uv=None,mat=None,smooth=False,attrs=None):
    m=bpy.data.meshes.new(name);k=F.shape[1]
    m.vertices.add(len(V));m.vertices.foreach_set('co',np.asarray(V,'f4').ravel())
    m.loops.add(F.size);m.loops.foreach_set('vertex_index',F.ravel().astype('i4'))
    m.polygons.add(len(F));m.polygons.foreach_set('loop_start',np.arange(0,F.size,k,dtype='i4'))
    m.update(calc_edges=True)
    if uv is not None: m.uv_layers.new(name='UVMap').data.foreach_set('uv',np.asarray(uv,'f4')[F.ravel()].ravel())
    for n,d in (attrs or {}).items(): m.attributes.new(n,'FLOAT','POINT').data.foreach_set('value',np.asarray(d,'f4'))
    m.polygons.foreach_set('use_smooth',np.full(len(F),smooth));m.update()
    o=bpy.data.objects.new(name,m);S.collection.objects.link(o)
    if mat:m.materials.append(mat)
    return o
def grid(nx,ny):
    i,j=np.meshgrid(np.arange(nx),np.arange(ny));q=(j*(nx+1)+i).ravel();return np.c_[q,q+1,q+nx+2,q+nx+1]
# ---------- node helpers
class N:
    def __init__(s,t): s.t=t;s.n=t.nodes;s.n.clear()
    def __call__(s,ty,inp=None,**kw):
        n=s.n.new(ty)
        for k,v in kw.items(): setattr(n,k,v)
        for k,v in (inp or {}).items():
            if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,n.inputs[k])
            else: n.inputs[k].default_value=v
        return n
    def m(s,op,x,y=0.,z=0.,c=False): return s('ShaderNodeMath',{0:x,1:y,2:z},operation=op,use_clamp=c).outputs[0]
    def v(s,op,x,y=(0,0,0)):
        n=s('ShaderNodeVectorMath',{0:x,1:y},operation=op);return n.outputs['Value' if op in('DOT_PRODUCT','LENGTH') else 0]
    def ss(s,x,lo,hi): return s('ShaderNodeMapRange',{0:x,1:lo,2:hi},interpolation_type='SMOOTHSTEP').outputs[0]
    def mix(s,f,x,y,bt='MIX'): return s('ShaderNodeMix',{0:f,6:x,7:y},data_type='RGBA',blend_type=bt).outputs[2]
    def ctl(s,name): return s('ShaderNodeAttribute',attribute_type='VIEW_LAYER',attribute_name=name).outputs['Fac']
    def sun(s): return s('ShaderNodeCombineXYZ',{0:s.ctl('sx'),1:s.ctl('sy'),2:s.ctl('sz')}).outputs[0]
def mat(name):
    m=bpy.data.materials.new(name);m.use_nodes=True;return m,N(m.node_tree)
def img(f,data=False):
    i=bpy.data.images.load(TEX+f,check_existing=True)
    if data:i.colorspace_settings.name='Non-Color'
    return i
HAZE=(.95,.66,.44,1);SKYS=1.0
def hazed(n,sh,L=38.):   # aerial perspective, only inside the atmosphere
    d=n('ShaderNodeCameraData').outputs['View Distance'];cam=n('ShaderNodeLightPath').outputs['Is Camera Ray']
    f=n.m('SUBTRACT',1.,n.m('EXPONENT',n.m('DIVIDE',d,-L)));f=n.m('MULTIPLY',n.m('MULTIPLY',f,n.ctl('haze')),cam)
    e=n('ShaderNodeEmission',{0:n.mix(n.ss(d,3.,45.),(.42,.52,.68,1),HAZE),1:n.m('ADD',.6,n.m('MULTIPLY',n.ss(d,3.,45.),SKYS-.6))});return n('ShaderNodeMixShader',{0:f,1:sh,2:e.outputs[0]}).outputs[0]
def finish(n,sh): n('ShaderNodeOutputMaterial',{0:hazed(n,sh)})
def ground(name,tex,feather=.08,night=False,sat=.82,gain=1.,bump=False):
    m,n=mat(name);uv=n('ShaderNodeUVMap').outputs[0]
    c=n('ShaderNodeTexImage',{0:uv},image=img(tex),extension='EXTEND').outputs[0]
    sp=n('ShaderNodeSeparateColor',{0:c}).outputs
    sea=n.ss(n.m('SUBTRACT',sp[2],n.m('MULTIPLY',sp[0],1.6)),.0,.02)
    c=n('ShaderNodeHueSaturation',{'Saturation':n.m('ADD',sat,n.m('MULTIPLY',sea,1.15-sat)),'Value':gain,'Color':c}).outputs[0]
    inp={'Base Color':c,'Roughness':n.m('SUBTRACT',.95,n.m('MULTIPLY',sea,.58)),'Specular IOR Level':n.m('MULTIPLY',sea,.5)}
    if bump:
        g=n('ShaderNodeTexCoord').outputs['Object'];w=n('ShaderNodeTexNoise',{'Vector':g,'Scale':28.,'Detail':6.}).outputs[0]
        inp['Normal']=n('ShaderNodeBump',{'Strength':n.m('MULTIPLY',sea,.5),'Distance':.004,'Height':w}).outputs[0]
    if night:
        l=n('ShaderNodeTexImage',{0:uv},image=img('night.jpg')).outputs[0]
        lum=n.ss(n('ShaderNodeRGBToBW',{0:l}).outputs[0],.06,.6)
        dk=n.ss(n.v('DOT_PRODUCT',n('ShaderNodeNewGeometry').outputs['Normal'],n.sun()),.08,-.12)
        inp['Emission Color']=(1,.62,.28,1);inp['Emission Strength']=n.m('MULTIPLY',n.m('MULTIPLY',lum,dk),1.3)
    b=hazed(n,n('ShaderNodeBsdfPrincipled',inp).outputs[0])   # haze before the feather, or overlaps double it
    if feather:
        x=n('ShaderNodeSeparateXYZ',{0:uv}).outputs
        e=n.m('MINIMUM',n.m('MINIMUM',x[0],n.m('SUBTRACT',1.,x[0])),n.m('MINIMUM',x[1],n.m('SUBTRACT',1.,x[1])))
        b=n('ShaderNodeMixShader',{0:n.ss(e,0.,feather),1:n('ShaderNodeBsdfTransparent').outputs[0],2:b}).outputs[0]
    n('ShaderNodeOutputMaterial',{0:b});return m
# ---------- globe, imagery patches, clouds, atmosphere
def sphere(name,h,nx,ny,mt):
    lo,la=np.meshgrid(np.linspace(-180,180,nx+1),np.linspace(-90,90,ny+1))
    return mesh(name,P3(la,lo,h).reshape(-1,3),grid(nx,ny),np.c_[(lo.ravel()+180)/360,(la.ravel()+90)/180],mt,True)
sphere('Earth',-.30,1440,720,ground('Earth','globe.jpg',0,True,1.))
n_=200;u,v=np.meshgrid(np.linspace(0,1,n_+1),np.linspace(0,1,n_+1));UVg=np.c_[u.ravel(),v.ravel()]
mesh('Patch_BlueMarble',P3(12.07+40*v,14.79+40*u,-.18).reshape(-1,3),grid(n_,n_),UVg,ground('BlueMarble','bm.jpg',.2,False,1.),True)
tiles=json.load(open(TEX+'tiles.json'))
for z,h,f in((9,-.10,.22),(11,-.06,.2),(13,-.035,.18),(14,-.012,.15)):
    x0,y0,n=tiles[str(z)];lon=(x0+n*u)/2**z*360-180;lat=np.arctan(np.sinh(math.pi*(1-2*(y0+n*(1-v))/2**z)))/K
    mesh(f'Patch_S2_z{z}',P3(lat,lon,h).reshape(-1,3),grid(n_,n_),UVg,ground(f'S2_z{z}',f'g{z}.jpg',f,sat=.62,bump=z>=13),True)
HC=4.1;xy=(UVg-.5)*2*HC
mesh('City_Ground',np.c_[xy,-(xy**2).sum(1)/(2*R)],grid(n_,n_),UVg,ground('CityGround','city.jpg',.10,sat=.8,bump=True),True)
for o in S.objects:
    if o.name.startswith(('Patch','City_G')): o.visible_shadow=False
m,n=mat('Clouds');uv=n('ShaderNodeUVMap').outputs[0]
c=n.ss(n('ShaderNodeTexImage',{0:uv},image=img('clouds.png',True)).outputs[0],.12,.85)
b=n('ShaderNodeBsdfDiffuse',{0:(.95,.95,.95,1)}).outputs[0]
n('ShaderNodeOutputMaterial',{0:n('ShaderNodeMixShader',{0:n.m('MULTIPLY',c,n.ctl('cloud')),1:n('ShaderNodeBsdfTransparent').outputs[0],2:b}).outputs[0]})
clouds=sphere('Clouds',12,720,360,m)
RA=R*1.045
m,n=mat('Atmosphere');g=n('ShaderNodeNewGeometry').outputs
mu=n.v('DOT_PRODUCT',g['Normal'],g['Incoming']);ib=n.m('MULTIPLY',n.m('SQRT',n.m('SUBTRACT',1.,n.m('MULTIPLY',mu,mu))),RA)
out_=n.m('EXPONENT',n.m('DIVIDE',n.m('MAXIMUM',n.m('SUBTRACT',ib,R),0.),-48.))     # limb falloff above ground
cs=n.m('SQRT',n.m('MAXIMUM',n.m('SUBTRACT',1.,n.m('POWER',n.m('DIVIDE',n.m('MINIMUM',ib,R),R),2.)),.0))
inn=n.m('ADD',n.m('MULTIPLY',n.m('POWER',n.m('SUBTRACT',1.,cs),2.4),.80),.05)
dens=n.m('MULTIPLY',out_,inn)
lit=n.ss(n.v('DOT_PRODUCT',g['Normal'],n.sun()),-.22,.45)
col=n.mix(lit,(.55,.26,.18,1),(.16,.42,1.,1));fac=n.m('MULTIPLY',n.m('MULTIPLY',dens,n.m('ADD',n.m('MULTIPLY',lit,.97),.0)),n.ctl('atm'))
fac=n.m('MULTIPLY',fac,n.m('SUBTRACT',1.,g['Backfacing']),c=True)
n('ShaderNodeOutputMaterial',{0:n('ShaderNodeMixShader',{0:fac,1:n('ShaderNodeBsdfTransparent').outputs[0],2:n('ShaderNodeEmission',{0:col,1:1.15}).outputs[0]}).outputs[0]})
atm=sphere('Atmosphere',RA-R,360,180,m)
for o in(atm,clouds): o.visible_shadow=o.visible_diffuse=o.visible_glossy=False
# ---------- city
C=np.load(TEX+'city.npz');V=C['V'].copy();V/=1000;V[:,2]-=(V[:,:2]**2).sum(1)/(2*R)+.0
m,n=mat('Buildings');A=lambda k:n('ShaderNodeAttribute',attribute_name=k).outputs['Fac']
r,h,roof=A('rnd'),A('hgt'),A('roof');uv=n('ShaderNodeSeparateXYZ',{0:n('ShaderNodeUVMap').outputs[0]}).outputs
tall=n.ss(h,55.,75.)
def cell(per,off,duty,co): return n.m('LESS_THAN',n.m('FRACT',n.m('DIVIDE',n.m('ADD',co,off),per)),duty)
wl=n.m('MULTIPLY',cell(3.2,0,.48,uv[0]),cell(3.3,2.4,.45,uv[1]));wt=n.m('MULTIPLY',cell(1.6,0,.9,uv[0]),cell(3.6,0,.80,uv[1]))
wall=n.m('SUBTRACT',1.,roof);win=n.m('MULTIPLY',n.m('ADD',n.m('MULTIPLY',wl,n.m('SUBTRACT',1.,tall)),n.m('MULTIPLY',wt,tall)),wall)
idv=n('ShaderNodeCombineXYZ',{0:n.m('FLOOR',n.m('DIVIDE',uv[0],3.2)),1:n.m('FLOOR',n.m('DIVIDE',uv[1],3.3)),2:n.m('MULTIPLY',r,977.)}).outputs[0]
wn=n('ShaderNodeTexWhiteNoise',{0:idv},noise_dimensions='3D').outputs[0]
ramp=n('ShaderNodeValToRGB',{0:r});e=ramp.color_ramp;e.interpolation='CONSTANT'
cols=[(.72,.68,.60),(.62,.55,.45),(.78,.75,.70),(.50,.44,.37),(.68,.60,.48),(.80,.78,.74),(.42,.38,.34)]
for i,cc in enumerate(cols):
    el=e.elements[i] if i<2 else e.elements.new(i/7);el.position=i/7;el.color=(*cc,1)
dirt=n('ShaderNodeTexNoise',{'Vector':n('ShaderNodeTexCoord').outputs['Object'],'Scale':90.,'Detail':5.}).outputs[0]
base=n.mix(.55,ramp.outputs[0],n.mix(n.ss(dirt,.3,.7),(.55,.5,.45,1),(1,1,1,1)),'MULTIPLY')
base=n.mix(n.m('MULTIPLY',roof,.45),base,(.58,.56,.53,1))
glass=n.mix(r,(.05,.09,.13,1),(.10,.14,.17,1))
lit=n.m('MULTIPLY',n.m('GREATER_THAN',wn,.972),win)
base=n.mix(1.,base,(.72,.70,.67,1),'MULTIPLY')
b=n('ShaderNodeBsdfPrincipled',{'Base Color':n.mix(win,base,glass),'Roughness':n.m('SUBTRACT',.8,n.m('MULTIPLY',win,.68)),
  'Specular IOR Level':n.m('ADD',.3,n.m('MULTIPLY',n.m('MULTIPLY',win,tall),.7)),'Emission Color':(1,.66,.32,1),'Emission Strength':n.m('MULTIPLY',lit,.6)}).outputs[0]
finish(n,b)
AT=C['AT'];mesh('TelAviv_Buildings',V,C['F'],C['UV'],m,False,{'rnd':AT[:,0],'hgt':AT[:,1],'roof':AT[:,2]})
# trees: instanced blobs
import bmesh
bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=2,radius=1.);me=bpy.data.meshes.new('Tree');rg=np.random.default_rng(3)
for vv in bm.verts: vv.co*=1+.3*(rg.random()-.5);vv.co.z*=.8
bm.to_mesh(me);tree=bpy.data.objects.new('Tree',me);S.collection.objects.link(tree)
m,n=mat('Foliage');q=n('ShaderNodeObjectInfo').outputs['Random']
finish(n,n('ShaderNodeBsdfPrincipled',{'Base Color':n.mix(q,(.035,.062,.018,1),(.095,.12,.035,1)),'Roughness':.9}).outputs[0]);me.materials.append(m)
T=C['trees'];sz=rg.uniform(.0022,.0048,len(T));tp=np.c_[T/1000,sz*.95+.001]
pm=bpy.data.meshes.new('TreePoints');pm.vertices.add(len(tp));pm.vertices.foreach_set('co',tp.astype('f4').ravel())
pm.attributes.new('sz','FLOAT','POINT').data.foreach_set('value',sz.astype('f4'));po=bpy.data.objects.new('Trees',pm);S.collection.objects.link(po)
gt=bpy.data.node_groups.new('TreeInst','GeometryNodeTree');gt.interface.new_socket('Geometry',in_out='INPUT',socket_type='NodeSocketGeometry');gt.interface.new_socket('Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry')
g=N(gt);gi=g('NodeGroupInput');sa=g('GeometryNodeInputNamedAttribute',{0:'sz'},data_type='FLOAT')
oi=g('GeometryNodeObjectInfo',{'Object':tree,'As Instance':True});rv=g('FunctionNodeRandomValue',data_type='FLOAT_VECTOR');rv.inputs[1].default_value=(.3,.3,6.28)
ip=g('GeometryNodeInstanceOnPoints',{'Points':gi.outputs[0],'Instance':oi.outputs['Geometry'],'Scale':sa.outputs[0],'Rotation':rv.outputs[0]})
g('NodeGroupOutput',{0:ip.outputs[0]});po.modifiers.new('inst','NODES').node_group=gt;tree.hide_render=True;tree.hide_viewport=True
# cars: merged boxes (body + cabin)
cr=C['cars'];cv=[];cf=[]
bx=np.array([[x,y,z] for z in(0,1) for x,y in((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))]);bf=np.array([[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])
co,si=np.cos(cr[:,2]),np.sin(cr[:,2])
for sx,sy,z0,z1 in((4.4,1.8,.3,.95),(2.3,1.6,.95,1.5)):
    p=bx*[sx,sy,z1-z0]+[0,0,z0];X=cr[:,0,None]+co[:,None]*p[:,0]-si[:,None]*p[:,1];Y=cr[:,1,None]+si[:,None]*p[:,0]+co[:,None]*p[:,1]
    cf.append((bf[None]+(np.arange(len(cr))*8+len(cv)*len(cr)*8)[:,None,None]).reshape(-1,4));cv.append(np.stack([X,Y,np.broadcast_to(p[:,2],X.shape)],-1).reshape(-1,3))
m,n=mat('Cars');rp=n('ShaderNodeValToRGB',{0:n('ShaderNodeAttribute',attribute_name='rnd').outputs['Fac']});e=rp.color_ramp;e.interpolation='CONSTANT'
for i,cc in enumerate([(.75,.75,.75),(.03,.03,.035),(.35,.36,.38),(.7,.7,.68),(.3,.03,.02),(.04,.08,.2)]):
    el=e.elements[i] if i<2 else e.elements.new(i/6);el.position=i/6;el.color=(*cc,1)
finish(n,n('ShaderNodeBsdfPrincipled',{'Base Color':rp.outputs[0],'Roughness':.25}).outputs[0])
mesh('Cars',np.concatenate(cv)/1000,np.concatenate(cf),None,m,False,{'rnd':np.tile(np.repeat(cr[:,3],8),2)})
# ---------- world: stars in space -> golden-hour sky near the ground
w=bpy.data.worlds.new('World');S.world=w;w.use_nodes=True;n=N(w.node_tree)
d=n('ShaderNodeTexCoord').outputs['Generated']
cam=n('ShaderNodeLightPath').outputs['Is Camera Ray']
z=n('ShaderNodeSeparateXYZ',{0:d}).outputs[2];rp=n('ShaderNodeValToRGB',{0:n.m('ADD',n.m('MULTIPLY',z,1.),.03,c=True)});e=rp.color_ramp
for i,(p,cc) in enumerate([(0,HAZE[:3]),(.05,(.86,.62,.46)),(.12,(.46,.52,.62)),(.36,(.14,.29,.58)),(1,(.07,.16,.40))]):
    el=e.elements[i] if i<2 else e.elements.new(p);el.position=p;el.color=(*cc,1)
sd=n.m('MAXIMUM',n.v('DOT_PRODUCT',d,n.sun()),0.);glow=n.m('ADD',n.m('MULTIPLY',n.m('POWER',sd,14.),.5),n.m('MULTIPLY',n.m('POWER',sd,250.),2.))
sky=n('ShaderNodeVectorMath',{0:rp.outputs[0],1:n('ShaderNodeVectorMath',{0:(1,.6,.3),'Scale':glow},operation='SCALE').outputs[0]},operation='ADD').outputs[0]
bs=n('ShaderNodeBackground',{0:(0,0,0,1)});bk=n('ShaderNodeBackground',{0:sky,1:n.m('ADD',.42,n.m('MULTIPLY',cam,SKYS-.42))})   # dimmer fill light keeps sun contrast
n('ShaderNodeOutputWorld',{0:n('ShaderNodeMixShader',{0:n.ctl('sky'),1:bs.outputs[0],2:bk.outputs[0]}).outputs[0]})
# ---------- animation
cd=bpy.data.cameras.new('Camera');cd.lens=35;cam=bpy.data.objects.new('Camera',cd);S.collection.objects.link(cam);S.camera=cam
sl=bpy.data.lights.new('Sun','SUN');sl.angle=.0093;sun=bpy.data.objects.new('Sun',sl);S.collection.objects.link(sun)
cam.rotation_mode=sun.rotation_mode='QUATERNION'
m,n=mat('Stars');d=n('ShaderNodeTexCoord').outputs['Object']
def stars(scale,th,s):
    vo=n('ShaderNodeTexVoronoi',{'Vector':d,'Scale':scale});br=n('ShaderNodeSeparateColor',{0:vo.outputs['Color']}).outputs[0]
    return n.m('MULTIPLY',n.ss(vo.outputs['Distance'],th,0.),n.m('MULTIPLY',n.m('POWER',br,7.),s))
n('ShaderNodeOutputMaterial',{0:n('ShaderNodeEmission',{0:(.9,.94,1,1),1:n.m('ADD',stars(130.,.12,4.),stars(45.,.05,9.))}).outputs[0]})
lo,la=np.meshgrid(np.linspace(-180,180,129),np.linspace(-90,90,65))
dome=mesh('Stars',ecef(la,lo).reshape(-1,3),grid(128,64),None,m,True);dome.scale=(60000,)*3;dome.parent=cam
dome.visible_shadow=dome.visible_diffuse=dome.visible_glossy=False
sm=lambda x,a_,b_:(lambda t:t*t*(3-2*t))(min(1,max(0,(x-a_)/(b_-a_))));lerp=lambda x,y,t:x+(y-x)*t
D0,D1=22000.,1.18;pq=sq=None
for f in range(0,NF+2):
    t=(f-1)/(NF-1)
    E=.93*sm(t,.06,.84)+.07*t;dist=math.exp(lerp(math.log(D0),math.log(D1),E));ld=math.log(dist)
    spin=(1-sm(t,-.30,.37))/(1-sm(0,-.30,.37));latc=lerp(LAT0,14.,spin);lonc=LON0+50*spin     # Earth turning under the camera
    B=enu(latc,lonc);Q=B@M0.T                                                               # rows: E,N,U in local frame
    tz=.13*(1-sm(ld,math.log(3),math.log(40)));tgt=P3(latc,lonc)+Q[2]*tz
    pit=77.8*K*(1-sm(ld,math.log(1.2),math.log(45)))
    hd=K*lerp(0,-38,1-sm(ld,math.log(1.3),math.log(900)))+K*-9*sm(t,.6,1.35)
    fw=math.sin(hd)*Q[0]+math.cos(hd)*Q[1]                        # horizontal heading
    look=math.sin(pit)*fw-math.cos(pit)*Q[2];up=math.cos(pit)*fw+math.sin(pit)*Q[2]
    pos=tgt-look*dist;right=np.cross(look,up)
    q=Matrix(np.array([right,up,-look]).T.tolist()).to_quaternion()
    if pq and pq.dot(q)<0:q.negate()
    pq=q.copy();cam.location=pos.tolist();cam.rotation_quaternion=q
    cam.keyframe_insert('location',frame=f);cam.keyframe_insert('rotation_quaternion',frame=f)
    cd.clip_start=max(dist*.02,.01);cd.clip_end=90000;dome.hide_render=dist<2000;dome.keyframe_insert('hide_render',frame=f);cd.keyframe_insert('clip_start',frame=f)
    low=1-sm(ld,math.log(2),math.log(90));el=K*lerp(38,17,low);az=K*lerp(262,238,low)
    s=math.cos(el)*(math.sin(az)*Q[0]+math.cos(az)*Q[1])+math.sin(el)*Q[2]
    q=Vector(s.tolist()).to_track_quat('Z','Y')
    if sq and sq.dot(q)<0:q.negate()
    sq=q.copy();sun.rotation_quaternion=q;sun.keyframe_insert('rotation_quaternion',frame=f)
    sl.energy=lerp(5.2,9.5,low);sl.color=(1,lerp(.97,.77,low),lerp(.93,.53,low));sl.keyframe_insert('energy',frame=f);sl.keyframe_insert('color',frame=f)
    S.view_settings.exposure=lerp(.35,.15,low);S.view_settings.keyframe_insert('exposure',frame=f)
    for k_,v_ in dict(sx=s[0],sy=s[1],sz=s[2],sky=1-sm(ld,math.log(4),math.log(60)),haze=1-sm(ld,math.log(1.5),math.log(22)),atm=sm(ld,math.log(150),math.log(1500)),cloud=.92*sm(ld,math.log(120),math.log(2500))).items():
        S[k_]=float(v_);S.keyframe_insert(f'["{k_}"]',frame=f)
def curves(idb):
    for l in idb.animation_data.action.layers:
        for st_ in l.strips:
            for cb in st_.channelbags: yield from cb.fcurves
for idb in(cam,cd,sun,sl,S):
    for c in curves(idb):
        for k_ in c.keyframe_points:k_.interpolation='LINEAR'
# ---------- render
S.render.engine='CYCLES';cp=bpy.context.preferences.addons['cycles'].preferences;cp.compute_device_type='METAL';cp.get_devices()
for dv in cp.devices: dv.use=dv.type=='METAL'
y=S.cycles;y.device='GPU';y.samples=a.spp;y.use_adaptive_sampling=True;y.adaptive_threshold=.02;y.use_denoising=True;y.denoiser='OPENIMAGEDENOISE';y.denoising_use_gpu=True
y.max_bounces=4;y.transparent_max_bounces=16;y.sample_clamp_indirect=4;y.caustics_reflective=y.caustics_refractive=False
r_=S.render;r_.resolution_x,r_.resolution_y,r_.resolution_percentage=1920,1080,a.pct;r_.fps=FPS;S.frame_start,S.frame_end=1,NF
r_.use_motion_blur=True;r_.motion_blur_shutter=.28;r_.use_persistent_data=True;r_.image_settings.file_format='PNG'
S.view_settings.view_transform='AgX';S.view_settings.look='AgX - High Contrast'
if a.save:
    for i in bpy.data.images:i.filepath='//textures/'+os.path.basename(i.filepath)
    r_.filepath='//frames/f_';bpy.ops.wm.save_as_mainfile(filepath=ROOT+'/earth-to-telaviv.blend',compress=True,relative_remap=False)
import time
for f in [int(x) for x in a.frames.split(',') if x]:
    t0=time.time();S.frame_set(f);r_.filepath=f'{a.out}/f_{f:04d}.png';bpy.ops.render.render(write_still=True);print('FRAME',f,round(time.time()-t0,1),flush=True)

import sys,json,numpy as np
from PIL import Image,ImageFilter
Image.MAX_IMAGE_PIXELS=None
D,W=sys.argv[1:3]
SEA=np.array([14,34,62],float)
def land(a): return (a[...,0]>a[...,2]*0.95)
def lum(a): return a.mean(-1)
bm=np.asarray(Image.open(W+'/bm.jpg').crop((3300,3400,4900,5000))).astype(float)
ref=bm[land(bm)&(lum(bm)>40)]; rm,rs=ref.mean(0),ref.std(0)
for z in(9,11,13,14):
    a=np.asarray(Image.open(f'{W}/s2_{z}.png')).astype(np.float32)
    L=land(a)
    if z==9:
        m,s=a[L].mean(0),a[L].std(0); g=np.clip(rs/s,.6,1); tgt=rm*.6+m*.4*.8
    # one shared grade keeps neighbouring layers continuous
    out=(a-m)*g+tgt
    sea=np.clip((a[...,2]-a[...,0]*1.05)/14,0,1)[...,None]
    dark=np.clip((95-a.sum(-1)/3)/25,0,1)[...,None]
    sm=np.asarray(Image.fromarray((sea[...,0]*255).astype('u1')).filter(ImageFilter.GaussianBlur(1.2)))[...,None]/255.
    seacol=SEA*(1-.0) if z<13 else SEA*.8+a*.2
    out=out*(1-sm)+(seacol*dark+a*.9*(1-dark))*sm
    Image.fromarray(np.clip(out,0,255).astype('u1')).save(f'{W}/g{z}.jpg',quality=94)
print(rm,rs,m,g)

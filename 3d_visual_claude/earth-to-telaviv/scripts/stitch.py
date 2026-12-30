import sys,re,glob,json,math,collections
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
D,W=sys.argv[1:3]
meta={}
for z in(9,11,13,14):
    f=[tuple(map(int,re.findall(r'(\d+)_(\d+)_(\d+)\.jpg',p)[0])) for p in glob.glob(f'{D}/s2/{z}_*.jpg')]
    y0=min(a[1] for a in f);x0=min(a[2] for a in f);n=max(a[2] for a in f)-x0+1
    im=Image.new('RGB',(n*256,n*256))
    for _,y,x in f: im.paste(Image.open(f'{D}/s2/{z}_{y}_{x}.jpg').convert('RGB'),((x-x0)*256,(y-y0)*256))
    im.save(f'{W}/s2_{z}.png',compress_level=1);meta[z]=(x0,y0,n)
    im.resize((700,700)).save(f'{W}/t{z}.png')
json.dump(meta,open(f'{W}/tiles.json','w'))
sh=Image.new('RGB',(1400,1400))
for i,z in enumerate((9,11,13,14)): sh.paste(Image.open(f'{W}/t{z}.png'),(i%2*700,i//2*700))
sh.save(f'{W}/sheet.png');print(meta)

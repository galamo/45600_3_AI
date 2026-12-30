import math
lat,lon=32.0745,34.7915
for z,n in((9,8),(11,10),(13,12),(14,12)):
    N=2**z;x=(lon+180)/360*N;y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*N
    x0=round(x-n/2);y0=round(y-n/2)
    for j in range(n):
        for i in range(n):print(f'url="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y0+j}/{x0+i}.jpg"\noutput="s2/{z}_{y0+j}_{x0+i}.jpg"')

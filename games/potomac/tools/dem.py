import math, os, urllib.request, io
from PIL import Image
import numpy as np
S,W,N,E=38.855,-77.320,39.205,-76.985
Z=14
def t(lat,lon,z):
  n=2**z; x=(lon+180)/360*n; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n; return x,y
x0,y0=t(N,W,Z); x1,y1=t(S,E,Z)
for tx in range(int(x0),int(x1)+1):
  for ty in range(int(y0),int(y1)+1):
    fn=f'dem/{Z}_{tx}_{ty}.png'
    if os.path.exists(fn): continue
    for a in range(3):
      try: open(fn,'wb').write(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{tx}/{ty}.png',timeout=60).read()); break
      except Exception as e: print('retry',e)
print('tiles',int(x1)-int(x0)+1,int(y1)-int(y0)+1)

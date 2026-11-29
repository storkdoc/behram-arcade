import numpy as np, sys
from PIL import Image
im=np.asarray(Image.open(sys.argv[1]).convert('HSV')).astype(float)/255
H,S,V=im[...,0],im[...,1],im[...,2]
car=(S<0.22)&(V<0.5)
Image.fromarray((car*255).astype(np.uint8)).save(sys.argv[2])

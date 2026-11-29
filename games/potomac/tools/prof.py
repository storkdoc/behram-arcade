import numpy as np, sys, json
from PIL import Image
def clean(m, k=3):
    # majority filter
    from numpy.lib.stride_tricks import sliding_window_view as sw
    p=np.pad(m,k//2); return sw(p,(k,k)).mean((-1,-2))>0.5
def photo_mask(path):
    im=np.asarray(Image.open(path).convert('HSV')).astype(float)/255
    return clean((im[...,1]<0.22)&(im[...,2]<0.5),5)
def top(m, x, y0=0, y1=None, run=4):
    col=m[y0:y1,x]
    for y in range(len(col)-run):
        if col[y:y+run].all(): return y+y0
    return None
def right(m,y,x0=0,run=4):
    row=m[y,x0:]
    for x in range(len(row)-1,run,-1):
        if row[x-run:x].all(): return x+x0
    return None
def left(m,y,run=4):
    row=m[y]
    for x in range(len(row)-run):
        if row[x:x+run].all(): return x
    return None
if __name__=='__main__':
    P=photo_mask('/workspace/potomac-ref/Tesla_Model_X_P100DL_side_view.jpg')
    M=np.asarray(Image.open(sys.argv[1]).convert('L'))<128 if len(sys.argv)>1 else None
    xs=list(range(60,640,40))+list(range(1000,1240,20))
    for x in xs:
        a=top(P,x,330 if x>300 else 380); b=top(M,x) if M is not None else None
        print('x',x,'photo top',a,'model',b,'d',None if a is None or b is None else b-a)
    for y in range(440,740,30):
        a=right(P[:690],y,900) if y<690 else None; b=right(M,y) if M is not None else None
        c=left(P,y); d=left(M,y) if M is not None else None
        print('y',y,'photo R',a,'model R',b,' photo L',c,'model L',d)

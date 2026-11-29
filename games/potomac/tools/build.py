import pickle, json, math, os, glob, re, sys
import numpy as np
from PIL import Image, ImageDraw
OUT=sys.argv[1] if len(sys.argv)>1 else 'out'
os.makedirs(OUT+'/bld',exist_ok=True)
LAT0,LON0=39.018,-77.208
KX,KY=86623.0,111016.0
def P(lon,lat): return ((lon-LON0)*KX, -(lat-LAT0)*KY)
S,W,N,E=38.855,-77.320,39.205,-76.985
import re
ADDRLIKE=re.compile(r'^\s*\d+[A-Za-z]?(-\d+)?\s+\S')
ADDRIN=re.compile(r'\b\d{3,6}[A-Za-z]?(,\s*\d{3,6})*\s+[A-Z][A-Za-z]+(\s+[A-Z][A-Za-z]+)?\s+(Road|Rd|Street|St|Avenue|Ave|Drive|Dr|Lane|Ln|Court|Ct|Way|Place|Pl|Terrace|Ter|Boulevard|Blvd|Circle|Cir|Parkway|Pkwy|Pike|Highway|Hwy)\b')
def clean(nm):  # drop any name that carries a street address (house number + street)
  if not nm: return nm
  if 'Express' in nm and re.match(r'^\d{2,3} Express', nm): return nm
  if ADDRIN.search(nm) or ADDRLIKE.match(nm) and not re.match(r'^\d{1,2}(\s1/2)?\s+(Street|St)\b', nm): return None
  return nm
PUBLICB={'church','cathedral','chapel','school','university','college','civic','government','public','museum','hospital','commercial','office','retail','train_station','transportation','stadium','library','fire_station','supermarket','hotel','mosque','synagogue','temple','kindergarten','sports_hall','pavilion','monument','bridge'}
X0,Z0=P(W,N); X1,Z1=P(E,S)
X0=math.floor(X0/20)*20; Z0=math.floor(Z0/20)*20
DS=20; DW=int(math.ceil((X1-X0)/DS))+1; DH=int(math.ceil((Z1-Z0)/DS))+1
LS=10; LW=DW*2; LH=DH*2
print('bounds',X0,Z0,X1,Z1,'dem',DW,DH)
D={}
for f in sorted(glob.glob('ex_*.pkl')):
  d=pickle.load(open(f,'rb'))
  for k,v in d.items(): D.setdefault(k,[]).extend(v)
# ---------- DEM
Z=14; tiles={}
def tile(tx,ty):
  k=(tx,ty)
  if k not in tiles:
    a=np.asarray(Image.open(f'dem/{Z}_{tx}_{ty}.png').convert('RGB')).astype(np.float64)
    tiles[k]=a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
  return tiles[k]
n=2**Z
dem=np.zeros((DH,DW),np.float64)
xs=X0+np.arange(DW)*DS; zs=Z0+np.arange(DH)*DS
lon=xs/KX+LON0; 
for j in range(DH):
  lat=-zs[j]/KY+LAT0
  fx=(lon+180)/360*n*256; fy=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n*256
  for i in range(DW):
    px=fx[i]-0.5; py=fy-0.5; ix=int(math.floor(px)); iy=int(math.floor(py)); ax=px-ix; ay=py-iy
    def g(x,y): return tile(x//256,y//256)[y%256,x%256]
    dem[j,i]=(g(ix,iy)*(1-ax)+g(ix+1,iy)*ax)*(1-ay)+(g(ix,iy+1)*(1-ax)+g(ix+1,iy+1)*ax)*ay
print('dem range',dem.min(),dem.max())
def H(x,z):
  fx=(x-X0)/DS; fz=(z-Z0)/DS; i=min(max(int(fx),0),DW-2); j=min(max(int(fz),0),DH-2); ax=min(max(fx-i,0),1); az=min(max(fz-j,0),1)
  return (dem[j,i]*(1-ax)+dem[j,i+1]*ax)*(1-az)+(dem[j+1,i]*(1-ax)+dem[j+1,i+1]*ax)*az
# ---------- landcover raster
LC=Image.new('L',(LW,LH),0); dr=ImageDraw.Draw(LC)
def lp(r): return [((x-X0)/LS,(z-Z0)/LS) for x,z in (P(a,b) for a,b in r)]
def code(t):
  w=t.get('natural'); lu=t.get('landuse'); le=t.get('leisure'); am=t.get('amenity'); ae=t.get('aeroway')
  if w=='water' or t.get('waterway')=='riverbank' or lu in('reservoir','basin') or le=='swimming_pool': return 1,9
  if w=='wetland': return 10,6
  if w in('wood',) or lu=='forest': return 2,4
  if w in('scrub','grassland') or lu in('meadow','grass','village_green','recreation_ground'): return 3,3
  if w in('beach','bare_rock','cliff','sand') : return 11,7
  if le=='golf_course' or t.get('golf') in ('fairway','green','tee'): return 4,5
  if le in('park','garden','nature_reserve','playground'): return 3,2
  if le in('pitch','stadium','track'): return 13,6
  if am=='parking': return 9,8
  if ae in('runway','taxiway','apron'): return 14,8
  if lu=='residential': return 5,1
  if lu in('commercial','retail'): return 6,1
  if lu in('industrial','railway','construction','military'): return 7,1
  if lu in('farmland','farmyard','orchard','vineyard','greenfield'): return 8,1
  if lu=='cemetery': return 12,2
  if lu in('education','institutional','religious') or am in('school','university','college','hospital'): return 15,1
  return None
items=[]
for t,rings in D['areas']:
  c=code(t)
  if c: items.append((c[1],c[0],rings))
items.sort(key=lambda a:a[0])
for pr,c,rings in items:
  for outer,inners in rings:
    if len(outer)<3: continue
    dr.polygon(lp(outer),fill=c)
for t,pts in D['lines']:
  ww=t.get('waterway')
  if ww in('river','canal','stream'):
    w=max(1,round({'river':30,'canal':14,'stream':5}[ww]/LS)) if 'tunnel' not in t else 0
    if w: dr.line(lp(pts),fill=1 if ww!='stream' else 16,width=w)
lc=np.asarray(LC)
# lower terrain under water so the river sits in its bed
water=(lc==1)|(lc==16)
Image.fromarray(lc).save(OUT+'/land.png',optimize=True)
print('landcover saved')
# ---------- roads
CLS={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4,'unclassified':5,'residential':6,'road':6,'service':7,'living_street':8}
DEFMPH=[55,45,35,30,30,25,25,15,15]
names=[];NI={}
def ni(s):
  if s is None: return -1
  if s not in NI: NI[s]=len(names); names.append(s)
  return NI[s]
seen=set(); ways=[]; wpts=[]; wid=[]
for id_,t,pts in D['roads']:
  if id_ in seen: continue
  seen.add(id_)
  hw=t['highway']; link=hw.endswith('_link'); base=hw.replace('_link','')
  c=CLS.get(base,6)
  if t.get('area')=='yes': continue
  sv=t.get('service')
  if c==7 and sv in ('parking_aisle','drive-through','emergency_access'): continue
  if t.get('access') in ('no',) : continue
  ow=t.get('oneway'); o=1 if ow in('yes','1','true') else -1 if ow=='-1' else 0
  if base=='motorway' and ow is None: o=1
  if t.get('junction') in ('roundabout','circular') and ow is None: o=1
  m=t.get('maxspeed','');mm=re.match(r'(\d+)',m); mph=int(mm.group(1)) if mm else DEFMPH[c]
  if mm and 'mph' not in m and int(mm.group(1))>80: mph=round(int(mm.group(1))/1.609)
  try: lanes=int(re.match(r'\d+',t.get('lanes','')).group(0))
  except: lanes=(4 if c<=1 else 2) if not link else 1
  fl=(1 if t.get('bridge') not in (None,'no') else 0)|(2 if t.get('tunnel') not in (None,'no') else 0)|(4 if t.get('junction')=='roundabout' else 0)|(8 if link else 0)|(16 if sv=='driveway' else 0)|(32 if t.get('access') in ('private','destination') else 0)
  ways.append([ni(clean(t.get('name'))),ni(clean(t.get('ref'))),c,lanes,mph,o,fl]); wpts.append(pts); wid.append(id_)
WI={w:i for i,w in enumerate(wid)}
cnt={}
for pts in wpts:
  for k,(nid,_,_) in enumerate(pts): cnt[nid]=cnt.get(nid,0)+(2 if k in(0,len(pts)-1) else 1)
# node elevations
nel={}
for i,pts in enumerate(wpts):
  for nid,lo,la in pts:
    if nid not in nel: x,z=P(lo,la); nel[nid]=H(x,z)
for i,pts in enumerate(wpts):
  fl=ways[i][6]
  if fl&3:
    xy=[P(lo,la) for _,lo,la in pts]; L=[0]
    for k in range(1,len(xy)): L.append(L[-1]+math.hypot(xy[k][0]-xy[k-1][0],xy[k][1]-xy[k-1][1]))
    a=nel[pts[0][0]]; b=nel[pts[-1][0]]
    for k in range(1,len(pts)-1):
      if cnt.get(pts[k][0],0)>1 and not (fl&2): pass
      nel[pts[k][0]]=a+(b-a)*L[k]/max(L[-1],1)+(0 if fl&2 else 0)
# vertices + edges (Douglas-Peucker 0.6m)
def dp(p,eps=0.6):
  if len(p)<3: return p
  ax,az,_=p[0]; bx,bz,_=p[-1]; dx,dz=bx-ax,bz-az; L=math.hypot(dx,dz) or 1e-9; md=-1; mi=0
  for k in range(1,len(p)-1):
    d=abs((p[k][0]-ax)*dz-(p[k][1]-az)*dx)/L
    if d>md: md,mi=d,k
  if md>eps: return dp(p[:mi+1],eps)[:-1]+dp(p[mi:],eps)
  return [p[0],p[-1]]
VI={}; V=[]
def vid(nid,x,z):
  if nid not in VI: VI[nid]=len(V); V.append((x,z,nel[nid]))
  return VI[nid]
edges=[]
for i,pts in enumerate(wpts):
  cur=[]
  for k,(nid,lo,la) in enumerate(pts):
    x,z=P(lo,la); cur.append((x,z,nel[nid],nid))
    isv=k==0 or k==len(pts)-1 or cnt[nid]>1
    if isv and len(cur)>1:
      a=vid(cur[0][3],cur[0][0],cur[0][1]); b=vid(nid,x,z)
      g=dp([c[:3] for c in cur]); edges.append((i,a,b,g[1:-1])); cur=[cur[-1]]
    elif isv: vid(nid,x,z)
print('ways',len(ways),'verts',len(V),'edges',len(edges))
# signals / stops -> nearest vertex
grid={}
for k,(x,z,_) in enumerate(V): grid.setdefault((int(x//30),int(z//30)),[]).append(k)
vflag=[0]*len(V)
for kind,lo,la in D['sig']:
  x,z=P(lo,la); best=None;bd=14
  for gx in range(int(x//30)-1,int(x//30)+2):
    for gz in range(int(z//30)-1,int(z//30)+2):
      for k in grid.get((gx,gz),[]):
        d=math.hypot(V[k][0]-x,V[k][1]-z)
        if d<bd: bd,best=d,k
  if best is not None: vflag[best]|=1 if kind=='traffic_signals' else 2
# restrictions
rest=[]
rev={}
for nid,k in VI.items(): rev[nid]=k
for rt,fw,via,tw in D['rest']:
  if fw not in WI or tw not in WI or len(via)!=1 or via[0][0]!='n' or via[0][1] not in VI: continue
  rest.append([WI[fw],VI[via[0][1]],WI[tw],1 if rt.startswith('only') else 0])
print('restrictions',len(rest))
def q(v): return int(round(v*10))
vflat=[]; px=pz=py=0
for x,z,y in V:
  X,Zq,Y=q(x),q(z),q(y); vflat+= [X-px,Zq-pz,Y-py]; px,pz,py=X,Zq,Y
ef=[]
for w,a,b,g in edges:
  ax,az,ay=V[a]; e=[w,a,b]
  lx,lz,ly=q(ax),q(az),q(ay)
  for x,z,y in g: X,Zq,Y=q(x),q(z),q(y); e+=[X-lx,Zq-lz,Y-ly]; lx,lz,ly=X,Zq,Y
  ef.append(e)
json.dump({'names':names,'ways':ways,'v':vflat,'vf':vflag,'e':ef,'r':rest},open(OUT+'/roads.json','w'),separators=(',',':'))
print('roads.json',os.path.getsize(OUT+'/roads.json'))
# burn roads into dem (flatten cells under roads)
acc=np.zeros_like(dem); wt=np.zeros_like(dem)
for w,a,b,g in edges:
  if ways[w][6]&3: continue
  pts=[V[a]]+list(g)+[V[b]]
  for k in range(len(pts)-1):
    (x1,z1,y1),(x2,z2,y2)=pts[k][:3],pts[k+1][:3]; L=math.hypot(x2-x1,z2-z1); n_=max(1,int(L/8))
    for s in range(n_+1):
      t=s/n_; x=x1+(x2-x1)*t; z=z1+(z2-z1)*t; y=y1+(y2-y1)*t
      i=int(round((x-X0)/DS)); j=int(round((z-Z0)/DS))
      if 0<=i<DW and 0<=j<DH: acc[j,i]+=y; wt[j,i]+=1
m=wt>0; dem2=dem.copy(); dem2[m]=acc[m]/wt[m]
# carve water beds 1.5m; water surface = original dem smoothed
wl=water.reshape(DH,2,DW*2//2 if False else DW,2) if False else None
wsm=np.zeros((DH,DW),bool)
for dj in (0,1):
  for di in (0,1):
    sub=water[dj::2,di::2][:DH,:DW]; wsm[:sub.shape[0],:sub.shape[1]]|=sub
enc=np.clip(np.round((dem2+50)*100),0,65535).astype(np.uint32)
img=np.zeros((DH,DW,3),np.uint8); img[:,:,0]=enc>>8; img[:,:,1]=enc&255; img[:,:,2]=np.where(wsm,255,0)
Image.fromarray(img,'RGB').save(OUT+'/dem.png',optimize=True)
# ---------- buildings
T=1000
parts=[]; 
def cen(r): xs=[a for a,b in r]; ys=[b for a,b in r]; return sum(xs)/len(xs),sum(ys)/len(ys)
for t,rings in D['bld']:
  if 'building:part' in t: parts.append(cen([P(*p) for p in rings[0][0]]))
pg={}
for x,z in parts: pg.setdefault((int(x//50),int(z//50)),[]).append((x,z))
def pip(x,z,poly):
  c=False;n_=len(poly);j=n_-1
  for i in range(n_):
    xi,zi=poly[i];xj,zj=poly[j]
    if (zi>z)!=(zj>z) and x<(xj-xi)*(z-zi)/(zj-zi+1e-12)+xi: c=not c
    j=i
  return c
BT={'house':0,'detached':0,'residential':1,'apartments':1,'semidetached_house':0,'terrace':2,'garage':3,'garages':3,'shed':3,'commercial':4,'retail':4,'office':5,'industrial':6,'warehouse':6,'church':7,'school':8,'university':8,'college':8,'hospital':9,'government':10,'civic':10,'public':10,'hotel':5,'museum':10,'yes':11}
tiles_b={}
def hnum(v):
  try: return float(re.match(r'[\d.]+',v).group(0))
  except: return None
bn=[];BNI={}
seenb=set()
for t,rings in D['bld']:
  outer,inners=rings[0]
  pr=[P(*p) for p in outer]
  if len(pr)<4: continue
  cx,cz=cen(pr)
  key=(round(cx,1),round(cz,1))
  if key in seenb: continue
  seenb.add(key)
  if not (X0<cx<X1 and Z0<cz<Z1): continue
  ispart='building:part' in t
  if not ispart:
    xs=[a for a,b in pr]; zs_=[b for a,b in pr]; hit=False
    for gx in range(int(min(xs)//50),int(max(xs)//50)+1):
      for gz in range(int(min(zs_)//50),int(max(zs_)//50)+1):
        for (px_,pz_) in pg.get((gx,gz),[]):
          if pip(px_,pz_,pr): hit=True;break
        if hit:break
      if hit:break
    if hit: continue
  bt=t.get('building') if not ispart else t.get('building:part')
  typ=BT.get(bt,11)
  h=hnum(t.get('height','')) 
  lv=hnum(t.get('building:levels',''))
  if h is None: h=lv*3.3+1.5 if lv else [8,14,10,3,8,22,9,13,10,25,18,9][typ]
  if typ==11 and lv is None and t.get('height') is None:
    # area-based guess: DC rowhouses vs suburban houses vs big buildings
    A=0
    for k in range(len(pr)-1): A+=pr[k][0]*pr[k+1][1]-pr[k+1][0]*pr[k][1]
    A=abs(A)/2; h=7 if A<250 else 10 if A<900 else 14 if A<3000 else 20
    if cx>11000: h=h*1.3
  mh=hnum(t.get('min_height','')) or ((hnum(t.get('building:min_level',''))or 0)*3.3)
  tx,tz=int((cx-X0)//T),int((cz-Z0)//T); ox,oz=X0+tx*T,Z0+tz*T
  ring=[q(x-ox) for x,z in pr[:-1] for _ in (0,)]
  flat=[]
  for x,z in pr[:-1]: flat+=[q(x-ox),q(z-oz)]
  holes=[]
  for inn in inners:
    hh=[]
    for x,z in (P(*p) for p in inn[:-1]): hh+=[q(x-ox),q(z-oz)]
    if len(hh)>=6: holes.append(hh)
  base=H(cx,cz)
  nm=clean(t.get('name'))
  if nm and (ADDRLIKE.match(nm) or not (t.get('amenity') or t.get('tourism') or t.get('historic') or t.get('building') in PUBLICB)): nm=None  # no house names or address-style names
  rec=[typ,q(h),q(mh),q(base),flat]
  if holes or nm or t.get('roof:shape') or t.get('building:colour'): rec.append({k:v for k,v in (('h',holes),('n',nm),('r',t.get('roof:shape')),('c',t.get('building:colour'))) if v})
  tiles_b.setdefault((tx,tz),[]).append(rec)
tot=0
for (tx,tz),L in tiles_b.items():
  fn=f'{OUT}/bld/{tx}_{tz}.json'; json.dump(L,open(fn,'w'),separators=(',',':')); tot+=os.path.getsize(fn)
print('buildings',sum(len(v) for v in tiles_b.values()),'tiles',len(tiles_b),'bytes',tot)
# ---------- lines (rail, paths) for rendering
lines=[]
for t,pts in D['lines']:
  k=None
  if t.get('railway') in ('rail','light_rail') and 'tunnel' not in t: k=0
  elif t.get('highway') in ('footway','path','cycleway','track','pedestrian') and t.get('footway') not in ('sidewalk','crossing'): k=1
  elif t.get('waterway') in('dam','weir'): k=2
  if k is None: continue
  pr=[P(*p) for p in pts]
  if all(not(X0<x<X1 and Z0<z<Z1) for x,z in pr): continue
  pr=dp([(x,z,0) for x,z in pr],1.0)
  fl=[]
  for x,z,_ in pr: fl+=[q(x),q(z)]
  lines.append([k,ni(clean(t.get('name'))) if clean(t.get('name')) else -1,fl])
json.dump({'names':names,'l':lines},open(OUT+'/lines.json','w'),separators=(',',':'))
print('lines',len(lines),os.path.getsize(OUT+'/lines.json'))
# ---------- search index
pois=[];seenp=set()
def cat(t):
  for k in ('tourism','historic','amenity','shop','leisure','natural','place','railway','office','building','man_made'):
    if k in t: return k+':'+t[k]
  return ''
for nm,t,lo,la in D['pois']:
  if not clean(nm) or re.search(r'rockstar|grand theft|vice city|\bgta\b', nm, re.I): continue
  x,z=P(lo,la)
  if not(X0<x<X1 and Z0<z<Z1): continue
  k=(nm,round(x/30),round(z/30))
  if k in seenp: continue
  seenp.add(k); pois.append([nm,cat(t),round(x,1),round(z,1)])
streets={}
for i,w in enumerate(ways):
  if w[0]<0: continue
  pts=wpts[i]; m=pts[len(pts)//2]; x,z=P(m[1],m[2]); streets.setdefault(names[w[0]],[]).append((round(x),round(z)))
st=[]
for nm,L in streets.items():
  # cluster distinct stretches >1.5km apart
  cl=[]
  for x,z in L:
    for c in cl:
      if math.hypot(c[0]-x,c[1]-z)<1500: break
    else: cl.append((x,z))
  for x,z in cl: st.append([nm,x,z])
json.dump({'pois':pois,'streets':st},open(OUT+'/search.json','w'),separators=(',',':'),ensure_ascii=False)
print('pois',len(pois),'streets',len(st),os.path.getsize(OUT+'/search.json'))
json.dump({'lat0':LAT0,'lon0':LON0,'kx':KX,'ky':KY,'x0':X0,'z0':Z0,'x1':X1,'z1':Z1,'ds':DS,'dw':DW,'dh':DH,'ls':LS,'lw':LW,'lh':LH,'tile':T,'tiles':sorted([list(k) for k in tiles_b]),
  'bbox':[S,W,N,E],'attribution':'Map data © OpenStreetMap contributors (ODbL), via Geofabrik extracts. Elevation: USGS 3DEP / SRTM via Mapzen-Tilezen terrain tiles (AWS Open Data).'},open(OUT+'/meta.json','w'))
print('done')

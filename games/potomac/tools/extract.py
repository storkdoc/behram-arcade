import osmium, sys, pickle, time
S,W,N,E=38.855,-77.320,39.205,-76.985
M=0.004
def inb(lon,lat): return W-M<lon<E+M and S-M<lat<N+M
ROADS=set('motorway trunk primary secondary tertiary unclassified residential motorway_link trunk_link primary_link secondary_link tertiary_link living_street service road'.split())
POIK=('amenity','shop','tourism','historic','leisure','natural','place','railway','office','building','man_made','highway')
class H(osmium.SimpleHandler):
  def __init__(s):
    super().__init__(); s.roads=[]; s.lines=[]; s.areas=[]; s.bld=[]; s.pois=[]; s.sig=[]; s.rest=[]
  def node(s,n):
    if not n.location.valid() or not inb(n.location.lon,n.location.lat): return
    t=n.tags
    if 'highway' in t and t['highway'] in ('traffic_signals','stop'): s.sig.append((t['highway'],n.location.lon,n.location.lat))
    nm=t.get('name')
    if nm and any(k in t for k in POIK): s.pois.append((nm,{k:t[k] for k in POIK if k in t},n.location.lon,n.location.lat))
  def way(s,w):
    t=w.tags; ns=w.nodes
    try:
      if len(ns)<2: return
      a=ns[0].location; b=ns[len(ns)//2].location; c=ns[-1].location
      if not (inb(a.lon,a.lat) or inb(b.lon,b.lat) or inb(c.lon,c.lat)): return
      pts=[(n.ref,n.location.lon,n.location.lat) for n in ns]
    except Exception: return
    hw=t.get('highway')
    if hw in ROADS:
      s.roads.append((w.id,dict(t),pts))
    elif t.get('waterway') in ('river','stream','canal','dam','weir') or t.get('railway') in ('rail','subway','light_rail') or hw in ('footway','path','cycleway','pedestrian','track','steps'):
      s.lines.append((dict((k,t[k]) for k in ('waterway','railway','highway','name','tunnel','bridge','width','footway','service') if k in t),[(x,y) for _,x,y in pts]))
    nm=t.get('name')
    if nm and any(k in t for k in POIK) and hw is None and w.is_closed():
      xs=[p[1] for p in pts]; ys=[p[2] for p in pts]; s.pois.append((nm,{k:t[k] for k in POIK if k in t},sum(xs)/len(xs),sum(ys)/len(ys)))
  def area(s,a):
    t=a.tags
    try:
      rings=[]
      for o in a.outer_rings():
        r=[(n.lon,n.lat) for n in o]
        inner=[[(n.lon,n.lat) for n in i] for i in a.inner_rings(o)]
        rings.append((r,inner))
    except Exception: return
    if not rings: return
    r0=rings[0][0]
    if not any(inb(x,y) for x,y in r0[::max(1,len(r0)//8)]):
      xs=[p[0] for p in r0]; ys=[p[1] for p in r0]
      if max(xs)<W or min(xs)>E or max(ys)<S or min(ys)>N: return
    if 'building' in t and t['building']!='no' or 'building:part' in t:
      s.bld.append((dict((k,t[k]) for k in ('building','building:part','height','building:levels','min_height','building:min_level','name','roof:shape','amenity','tourism','historic','building:colour','roof:colour') if k in t),rings))
    else:
      keep={k:t[k] for k in ('natural','water','waterway','landuse','leisure','amenity','aeroway','man_made','name','surface','place','tourism','golf') if k in t}
      if keep and not ('place' in keep and len(keep)==2): s.areas.append((keep,rings))
  def relation(s,r):
    if r.tags.get('type')=='restriction':
      fr=[m.ref for m in r.members if m.role=='from' and m.type=='w']; to=[m.ref for m in r.members if m.role=='to' and m.type=='w']; via=[(m.type,m.ref) for m in r.members if m.role=='via']
      rt=r.tags.get('restriction') or r.tags.get('restriction:motorcar')
      if fr and to and via and rt: s.rest.append((rt,fr[0],via,to[0]))
reg=sys.argv[1]; t0=time.time()
h=H(); h.apply_file(f'pbf/{reg}.osm.pbf',locations=True,idx='flex_mem')
pickle.dump(h.__dict__ if False else {k:getattr(h,k) for k in ('roads','lines','areas','bld','pois','sig','rest')},open(f'ex_{reg}.pkl','wb'))
print(reg,{k:len(getattr(h,k)) for k in ('roads','lines','areas','bld','pois','sig','rest')},round(time.time()-t0),'s')

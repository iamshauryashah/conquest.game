"""Build deterministic, shared-border provinces for Eldermere.
Development only: python -m pip install numpy scipy shapely
"""
import json, math, random, heapq, hashlib
from pathlib import Path
import numpy as np
from scipy.spatial import Voronoi
from shapely.geometry import Polygon, Point
R=random.Random(840173)
W,H,N=3600,2600,900
# A rugged, continuous continent: broad bays, narrow headlands, and small coastal detail.
coast=[]
def angle_delta(a,b): return math.atan2(math.sin(a-b),math.cos(a-b))
for i in range(480):
    t=2*math.pi*i/480
    r=1+.105*math.sin(3*t+.7)+.068*math.sin(7*t+1.8)+.035*math.sin(17*t)+.016*math.sin(43*t+2)
    for center,depth,spread in [(.38,.31,.13),(1.66,.24,.16),(2.9,.33,.13),(4.1,.23,.14),(5.32,.24,.16)]:
        r-=depth*math.exp(-.5*(angle_delta(t,center)/spread)**2)
    coast.append((1800+1430*r*math.cos(t),1300+1010*r*math.sin(t)))
land=Polygon(coast)
# Spatial rejection sampling removes the rows of the previous map, while varying cell size.
pts=[]; buckets={};cell=50
while len(pts)<N:
    x,y=R.uniform(180,3400),R.uniform(120,2480)
    if not land.buffer(-10).contains(Point(x,y)): continue
    key=int(x/cell),int(y/cell)
    radius=41+8*math.sin(x*.004+y*.003)
    if any((x-a)**2+(y-b)**2<radius**2 for dx in range(-2,3) for dy in range(-2,3) for a,b in buckets.get((key[0]+dx,key[1]+dy),[])):continue
    pts.append((x,y));buckets.setdefault(key,[]).append((x,y))
# Bound the Voronoi diagram with distant guards so every land cell is finite.
v=Voronoi(np.array(pts+[(-10000,-10000),(15000,-10000),(15000,15000),(-10000,15000)]))
cells=[]
for i in range(N):
    ids=v.regions[v.point_region[i]]
    assert -1 not in ids
    poly=Polygon(v.vertices[ids]).intersection(land)
    assert not poly.is_empty
    cells.append(poly)
# Genuine shared edges determine movement; meeting at a corner never permits an attack.
edges=[]; neighbors=[[] for _ in range(N)]
for a,b in v.ridge_points:
    a,b=int(a),int(b)
    if a>=N or b>=N:continue
    border=cells[a].boundary.intersection(cells[b].boundary)
    # Floating-point boundary intersections can under-report edges; use Voronoi ridge endpoints.
    if border.length<1:
        border=cells[a].buffer(.005).intersection(cells[b].buffer(.005))
        if border.length<2:continue
    neighbors[a].append(b);neighbors[b].append(a)
# Preserve the original province IDs and names for saved games.
legacy=json.loads((Path(__file__).parent/'legacy-provinces.json').read_text())
order=[];unused=set(range(N))
for old in legacy:
    if old['id']==19:
        source=order[13];candidates=[n for n in neighbors[source] if n in unused]
        choice=min(candidates,key=lambda n:pts[n][1]*-1) if candidates else None
    else:choice=None
    if choice is None:
        tx=430+old['x']*1.34;ty=180+old['y']*1.55
        choice=min(unused,key=lambda n:(pts[n][0]-tx)**2+(pts[n][1]-ty)**2)
    order.append(choice);unused.remove(choice)
order+=sorted(unused,key=lambda n:(pts[n][1],pts[n][0]))
remap={old:new for new,old in enumerate(order)}
# A canonical edge cache bends each shared boundary identically on both sides.
edge_cache={}
def curved(a,b):
    a=tuple(round(float(c),3) for c in a);b=tuple(round(float(c),3) for c in b)
    reverse=a>b;key=(b,a) if reverse else (a,b)
    if key not in edge_cache:
        p,q=key;dx,dy=q[0]-p[0],q[1]-p[1];length=math.hypot(dx,dy)
        seed=int(hashlib.sha256(str(key).encode()).hexdigest()[:8],16);rr=random.Random(seed)
        amp=min(4.0,length*.065);phase=rr.uniform(-1,1);count=max(1,math.ceil(length/13));out=[]
        for j in range(count+1):
            t=j/count;offset=amp*math.sin(math.pi*t)*(math.sin(t*math.pi*2+phase)+.35*math.sin(t*math.pi*5))
            out.append((p[0]+dx*t-dy/max(1,length)*offset,p[1]+dy*t+dx/max(1,length)*offset))
        edge_cache[key]=out
    return list(reversed(edge_cache[key])) if reverse else edge_cache[key]
def path(poly):
    result=[]
    for shape in ([poly] if poly.geom_type=='Polygon' else list(poly.geoms)):
        if shape.geom_type!='Polygon':continue
        for ring in [shape.exterior,*shape.interiors]:
            coords=list(ring.coords);points=[]
            for a,b in zip(coords,coords[1:]):points+=curved(a,b)[:-1]
            result.append('M'+'L'.join(f'{x:.1f},{y:.1f}' for x,y in points)+'Z')
    return ''.join(result)
prefix=['Alder','Ash','Birch','Briar','Brook','Cedar','Copper','Crow','Dale','Dun','Elm','Ember','Fair','Falcon','Fern','Flint','Fox','Glen','Gold','Grey','Haven','Hawke','Hazel','High','Hollow','Iron','Juniper','Kings','Laurel','Linden','Marsh','Moss','Oak','Pine','Queens','Raven','Red','Ridge','River','Rose','Rowan','Russet','Silver','Stone','Storm','Sun','Thorn','Vale','West','Wild','Willow','Wind','Winter','Wood','Wren','Yarrow','Bracken','Sable','Ivory','Wolf']
suffix=['bank','barrow','bridge','brook','bury','cliff','combe','crest','dale','den','fall','field','ford','gate','grove','hall','haven','heath','hill','hold','hollow','hurst','keep','march','mead','mere','moor','mount','pass','port','rest','ridge','rock','stead','stone','vale','wall','watch','water','well','wick','wood']
names=[o['name'] for o in legacy];taken=set(names);candidates=[a+b for a in prefix for b in suffix];R.shuffle(candidates)
for name in candidates:
    if len(names)>=N:break
    if name not in taken:names.append(name);taken.add(name)
provinces=[]
for i,old in enumerate(order):
    x,y=pts[old];poly=cells[old];label=poly.representative_point();
    ridge=math.sin(x*.0028+y*.0011)+.48*math.sin(x*.006-y*.002)
    terrain='Mountains' if ridge>1.02 else 'Hills' if ridge>.51 else 'Forest' if math.sin(x*.004-y*.003)>.3 else 'Farmland' if math.cos(x*.004+y*.004)>.25 else 'Plains'
    if i<120:terrain=legacy[i]['terrain']
    provinces.append(dict(id=i,name=names[i],terrain=terrain,x=round(label.x,2),y=round(label.y,2),d=path(poly),neighbors=sorted(remap[n] for n in neighbors[old]),area=round(poly.area,2),owner='free'))
# Empires grow along actual neighbors with uneven travel costs, producing connected, organic outlines.
for owner,target,count in [('frost',(1800,430),105),('varyn',(2720,1320),110),('sun',(2000,2070),100)]:
    seed=min(range(N),key=lambda i:(provinces[i]['x']-target[0])**2+(provinces[i]['y']-target[1])**2)
    queue=[(0,seed)];claimed=0;seen=set()
    while queue and claimed<count:
        cost,i=heapq.heappop(queue)
        if i in seen:continue
        seen.add(i)
        if i in (13,19) or provinces[i]['owner']!='free':continue
        provinces[i]['owner']=owner;claimed+=1
        for n in provinces[i]['neighbors']:
            q=provinces[n];terrain_cost=1.8 if q['terrain']=='Mountains' else 1
            wobble=1.4+.9*math.sin(q['x']*.012+q['y']*.006)
            heapq.heappush(queue,(cost+R.uniform(.35,2.9)*terrain_cost*wobble,n))
provinces[13]['owner']=provinces[19]['owner']='player'
# Store shared boundary paths for thick, changing empire frontiers.
for old in range(N):
    for other in neighbors[old]:
        if old>=other:continue
        # Recover the common segment with rounding of Voronoi polygon vertices.
        aa=list(cells[old].exterior.coords) if cells[old].geom_type=='Polygon' else []
        bb=list(cells[other].exterior.coords) if cells[other].geom_type=='Polygon' else []
        matches=[]
        for a,b in zip(aa,aa[1:]):
            for c,d in zip(bb,bb[1:]):
                if math.dist(a,d)<.01 and math.dist(b,c)<.01 or math.dist(a,c)<.01 and math.dist(b,d)<.01:
                    points=curved(a,b);matches.append('M'+'L'.join(f'{x:.1f},{y:.1f}' for x,y in points))
        if matches:edges.append(dict(a=remap[old],b=remap[other],d=''.join(matches)))
# Static terrain strokes are combined into five paths instead of thousands of elements.
decor={t:[] for t in ['Forest','Hills','Mountains','Farmland','Plains']}
for i,p in enumerate(provinces):
    poly=cells[order[i]];minx,miny,maxx,maxy=poly.bounds
    for _ in range(7):
        x,y=R.uniform(minx,maxx),R.uniform(miny,maxy)
        if not poly.buffer(-9).contains(Point(x,y)) or math.hypot(x-p['x'],y-p['y'])<13:continue
        t=p['terrain']
        if t=='Forest':d=f'M{x-4:.1f},{y+4:.1f}l4,-10 4,10Z M{x:.1f},{y+4:.1f}v4'
        elif t=='Mountains':d=f'M{x-9:.1f},{y+5:.1f}l9,-17 10,17 M{x-3:.1f},{y-6:.1f}l3,-6 4,7'
        elif t=='Hills':d=f'M{x-8:.1f},{y+3:.1f}q8,-11 16,0'
        elif t=='Farmland':d=f'M{x-6:.1f},{y:.1f}l12,3 m-13,1 l12,3 m-13,1 l12,3'
        else:d=f'M{x-5:.1f},{y:.1f}q5,-3 10,0'
        decor[t].append(d)
# Geometry invariants catch holes, invalid adjacencies, or disconnected movement before publishing.
assert len(provinces)==N and len(set(p['name'] for p in provinces))==N
assert sum(p['owner']=='player' for p in provinces)==2
assert 19 in provinces[13]['neighbors']
assert all(p['area']>50 and p['neighbors'] for p in provinces)
seen={0};queue=[0]
while queue:
    for n in provinces[queue.pop()]['neighbors']:
        if n not in seen:seen.add(n);queue.append(n)
assert len(seen)==N
for f in ['player','frost','varyn','sun']:
    members={p['id'] for p in provinces if p['owner']==f};seen={next(iter(members))};queue=list(seen)
    while queue:
        for n in provinces[queue.pop()]['neighbors']:
            if n in members and n not in seen:seen.add(n);queue.append(n)
    assert seen==members,(f,len(seen),len(members))
result=dict(width=W,height=H,outline='M'+'L'.join(f'{x:.1f},{y:.1f}' for x,y in coast)+'Z',provinces=provinces,edges=edges,decor={k:''.join(v) for k,v in decor.items()})
Path('dist/world.js').write_text('const WORLD_MAP='+json.dumps(result,separators=(',',':'))+';\n')
print(f'Generated {N} connected irregular provinces; {len(edges)} shared frontier segments; {land.area:,.0f} land area.')
print('Starting empires:',{f:sum(p['owner']==f for p in provinces) for f in ['player','free','frost','varyn','sun']})

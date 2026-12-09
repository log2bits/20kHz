import math, random
random.seed(3)
W, H = 1046, 640   # graph area
def x_of(f): return (math.log10(f) - math.log10(20)) / 3 * W
def y_of(db): return H/2 - db * (H/2) / 20
def room(f, seat):
    db = 6 / (1 + (f/60)**4) * 0  # base
    db += 4 * math.exp(-((math.log2(f/45))**2)/0.02) + 3*math.exp(-((math.log2(f/118))**2)/0.01)*(1+seat*0.3)
    db -= 9 * math.exp(-((math.log2(f/(86+seat*6)))**2)/0.004)
    db -= 6 * math.exp(-((math.log2(f/230))**2)/0.01)
    db += -0.8 * math.log2(f/1000)
    db += -18 / (1 + (f/35)**-4) + 18 if f < 35 else 0
    db += 1.2*math.sin(math.log2(f)*7+seat) * (f>800)
    db += -6/(1+(16000/f)**4)
    return db
def path(fn):
    pts = []
    for i in range(300):
        f = 20 * 1000 ** (i/299)
        pts.append(f"{x_of(f):.1f},{y_of(fn(f)):.1f}")
    return "M" + " L".join(pts)
def rta(f):
    return room(f,0) + random.uniform(-1.5,1.5) - 3
grid = ""
for f in [20,30,40,50,60,70,80,90,100,200,300,400,500,600,700,800,900,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000,20000]:
    major = f in (100,1000,10000)
    grid += f'<line x1="{x_of(f):.1f}" x2="{x_of(f):.1f}" y1="0" y2="{H}" stroke="var(--{"grid-major" if major else "grid"})"/>'
for db in range(-20, 21, 5):
    grid += f'<line x1="0" x2="{W}" y1="{y_of(db):.1f}" y2="{y_of(db):.1f}" stroke="var(--grid)"/><text x="8" y="{y_of(db)-4:.1f}" class="axis">{db}</text>'
for f,label in [(50,"50"),(100,"100"),(200,"200"),(500,"500"),(1000,"1k"),(2000,"2k"),(5000,"5k"),(10000,"10k"),(20000,"20k")]:
    grid += f'<text x="{x_of(f):.1f}" y="{H-6}" class="axis" text-anchor="middle">{label}</text>'
target = "M" + " L".join(f"{x_of(20*1000**(i/99)):.1f},{y_of(-0.8*math.log2((20*1000**(i/99))/1000) + 3/(1+((20*1000**(i/99))/120)**3)):.1f}" for i in range(100))
curves = {
 "seat1": path(lambda f: room(f,0)),
 "seat2": path(lambda f: room(f,1)+0.6),
 "seat3": path(lambda f: room(f,2)-0.5),
 "avg": path(lambda f: (room(f,0)+room(f,1)+0.6+room(f,2)-0.5)/3),
 "rta": path(rta),
 "target": target,
}
open("graph.py.out","w").write(repr((grid,curves)))

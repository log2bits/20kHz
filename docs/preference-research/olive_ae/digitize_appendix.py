import sys, json, numpy as np
from PIL import Image
from gridlines import lines

FREQS = [20,30,50,70,100,150,200,300,500,700,1000,1500,2000,3000,4000,5000,6000,7000,8000,10000,12000,15000,20000]
GRID_FREQS = [m*10**e for e in range(1,5) for m in range(1,10)] + [20000]

def fit_x(vlines):
    best = None
    for s in np.arange(100, 170, 0.25):
        for x0 in np.arange(-10, 80, 0.25):
            exp = x0 + s*np.log10(np.array(GRID_FREQS)/10)
            score = sum(np.min(np.abs(exp - v)) < 1.6 for v in vlines)
            err = sum(min(np.min(np.abs(exp - v)), 1.6) for v in vlines)
            key = (score, -err)
            if best is None or key > best[0]: best = (key, s, x0)
    return best

def fit_y(hlines, height):
    inner = [y for y in hlines if 2 <= y <= height-3]
    diffs = np.diff(inner)
    spacing = np.median(diffs)
    return inner[0], spacing, inner

def mask(im, kind):
    r,g,b = im[...,0], im[...,1], im[...,2]
    if kind == 'red': return (r>190)&(g<110)&(b<110)
    return (b>140)&(r<150)&(b-r>50)&(g<190)

def trace(im, m, xfit, yfit, xmin=0):
    s, x0 = xfit; y0, sp = yfit
    out = {}
    H,W = m.shape
    for x in range(W):
        ys = np.nonzero(m[:,x])[0]
        if len(ys)==0: continue
        f = 10*10**((x - x0)/s)
        db = 10 - (np.mean(ys) - y0)/sp*10
        out[f] = (db, len(ys))
    return out

def sample(curve, f):
    fs = np.array(sorted(curve)); 
    if len(fs)==0 or f < fs[0]*0.97 or f > fs[-1]*1.03: return None
    # average over +-1/24 octave
    lo, hi = f*2**(-1/24), f*2**(1/24)
    sel = [curve[k][0] for k in fs if lo <= k <= hi]
    if sel: return float(np.mean(sel))
    i = np.argmin(np.abs(np.log(fs/f)))
    return float(curve[fs[i]][0])

if __name__ == '__main__':
    res = {}
    for item in sys.argv[1:]:
        name, path = item.split('=')
        v,h,im = lines(path)
        (score, nerr), s, x0 = fit_x(v)
        y0, sp, inner = fit_y(h, im.shape[0])
        red = trace(im, mask(im,'red'), (s,x0), (y0,sp))
        blue = trace(im, mask(im,'blue'), (s,x0), (y0,sp))
        res[name] = dict(score=int(score), nlines=len(v), s=float(s), x0=float(x0), y0=float(y0), sp=float(sp), nh=len(inner),
            red=[sample(red,f) for f in FREQS], blue=[sample(blue,f) for f in FREQS],
            red_raw={float(k):v[0] for k,v in red.items()}, blue_raw={float(k):v[0] for k,v in blue.items()})
        print(name, 'x fit', score, '/', len(v), 's', s, 'x0', x0, '| y top', y0, 'sp', round(sp,2), 'n', len(inner))
    json.dump(res, open('digitized.json','w'))

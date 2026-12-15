# Traces the red error curve and blue response in each Appendix 2 plot of Part 1.
# Run with system python3 (numpy, PIL): digitize_appendix.py <imgdir> <out.json>
import sys, json, numpy as np
from PIL import Image
from gridlines import lines

FREQS = [20,30,50,70,100,150,200,300,500,700,1000,1500,2000,3000,4000,5000,6000,7000,8000,10000,12000,15000,20000]
GRID_FREQS = [m*10**e for e in range(1,5) for m in range(1,10)] + [20000]
NAMES = ['Target','Target2','LA'] + [f'HP{i}' for i in range(1,30)]
TOP_LABEL_DB = {'HP3': 20}  # every other plot's top gridline is +10 dB
GRID_STEP_DB = 10

def fit_x(vlines):
    # grid search over scale and offset, scored by how many detected lines sit on a log-frequency gridline
    vlines = np.array(vlines)
    log_grid = np.log10(np.array(GRID_FREQS)/10)
    best = None
    for px_per_decade in np.arange(60, 140, 0.25):
        x10 = np.arange(-10, 80, 0.25)[:, None, None]
        expected = x10 + px_per_decade*log_grid[None, None, :]
        distance = np.abs(expected - vlines[None, :, None]).min(2)
        score = (distance < 1.6).sum(1); err = np.minimum(distance, 1.6).sum(1)
        i = np.lexsort((err, -score))[0]
        key = (int(score[i]), -float(err[i]))
        if best is None or key > best[0]: best = (key, px_per_decade, float(x10[i,0,0]))
    return best

def fit_y(hlines, height):
    # drop the image border rows, then fit line positions to whole multiples of one spacing
    inner = np.array([y for y in hlines if 3 <= y <= height-4])
    rough = np.median(np.diff(inner))
    index = np.round((inner - inner[0])/rough)
    spacing, top = np.polyfit(index, inner, 1)
    return top, spacing, len(inner)

def mask(im, kind):
    r, g, b = im[...,0], im[...,1], im[...,2]
    if kind == 'red': return (r>190)&(g<120)&(b<120)
    # the curve is steel blue near (79,129,189); the HPn labels are navy (0,62,145), so keep r and g up
    return (b>140)&(r>45)&(r<150)&(b-r>50)&(g>95)&(g<190)

def trace(m, xfit, yfit, top_db):
    # per column, follow the run of curve pixels nearest the last one, so stray marks can't pull the mean
    px_per_decade, x10 = xfit; y_top, spacing = yfit
    out = {}; last = None
    for x in range(m.shape[1]):
        ys = np.nonzero(m[:,x])[0]
        if len(ys) == 0: continue
        runs = np.split(ys, np.nonzero(np.diff(ys) > 2)[0] + 1)
        run = runs[0] if last is None else min(runs, key=lambda run: abs(np.mean(run) - last))
        last = np.mean(run)
        freq = 10*10**((x - x10)/px_per_decade)
        out[freq] = top_db - (last - y_top)/spacing*GRID_STEP_DB
    return out

def sample(curve, f):
    fs = np.array(sorted(curve))
    if len(fs) == 0 or f < fs[0]*0.97 or f > fs[-1]*1.03: return None
    lo, hi = f*2**(-1/24), f*2**(1/24)  # average over +-1/24 octave
    sel = [curve[k] for k in fs if lo <= k <= hi]
    if sel: return float(np.mean(sel))
    return float(curve[fs[np.argmin(np.abs(np.log(fs/f)))]])

if __name__ == '__main__':
    imgdir, out_path = sys.argv[1], sys.argv[2]
    res = {}
    for name in NAMES:
        v, h, im = lines(f'{imgdir}/app_{name}.png')
        (score, _), px_per_decade, x10 = fit_x(v)
        y_top, spacing, n_h = fit_y(h, im.shape[0])
        top_db = TOP_LABEL_DB.get(name, 10)
        red = trace(mask(im,'red'), (px_per_decade,x10), (y_top,spacing), top_db)
        blue = trace(mask(im,'blue'), (px_per_decade,x10), (y_top,spacing), top_db)
        res[name] = dict(x_lines_matched=int(score), x_lines=len(v), px_per_decade=float(px_per_decade), x10=float(x10),
            y_top=float(y_top), px_per_10db=float(spacing), y_lines=n_h,
            red=[sample(red,f) for f in FREQS], blue=[sample(blue,f) for f in FREQS],
            red_raw={float(k): v for k, v in red.items()}, blue_raw={float(k): v for k, v in blue.items()})
        print(f'{name:8s} x {score}/{len(v)} {px_per_decade:.2f}px/dec x10={x10:.2f} | y top {y_top:.2f} {spacing:.2f}px/10dB n={n_h} | red {min(red):.0f}-{max(red):.0f} Hz')
    json.dump(res, open(out_path,'w'))

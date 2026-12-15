import numpy as np
from PIL import Image
labels = {'Test1':[69.4,55.0,54.2,49.4,38.1,36.2,36.1,20.2],'Test2':[71.2,63.9,55.0,46.9,43.4,34.8,33.5,20.5],
'Test3':[67.3,64.0,62.0,54.9,50.0,32.1,20.1,16.4],'Test4':[63.5,63.8,54.3,53.0,43.9,42.7,37.7,17.2],'Test5':[64.7,62.7,62.4,54.2,47.5,43.6,30.5,17.1]}
for name, vals in labels.items():
    im = np.asarray(Image.open(f'img/fig2_{name}.png').convert('RGB')).astype(int)
    r,g,b = im[...,0],im[...,1],im[...,2]
    H,W = r.shape
    blue = (b>200)&(r<120)&(g>120)&(g<200)
    # bars: columns where blue present near bottom
    base = max(y for y in range(H) if blue[:,W//2-200:W//2+200].any(axis=1)[y]) if False else None
    colblue = blue.sum(0)
    xs = [x for x in range(W) if colblue[x]>20]
    groups=[];cur=[]
    for x in xs:
        if cur and x-cur[-1]>1: groups.append(cur);cur=[]
        cur.append(x)
    groups.append(cur)
    bars=[]
    for gcols in groups:
        cx = int(np.mean(gcols))
        rows = np.nonzero(blue[:,cx-10])[0]
        bars.append((cx, rows.min(), rows.max()))
    bottom = np.median([bb[2] for bb in bars])
    # scale from bar tops vs labels (least squares)
    tops = np.array([bb[1] for bb in bars]); v = np.array(vals)
    A = np.vstack([v, np.ones_like(v)]).T
    k, c = np.linalg.lstsq(A, tops, rcond=None)[0]
    out=[]
    for (cx,t,bt),val in zip(bars,vals):
        dark = (r[:,cx-1:cx+2]<90).all(axis=1)&(g[:,cx-1:cx+2]<90).all(axis=1)
        rr = [y for y in range(int(t)-30, int(t)+30) if 0<=y<H and dark[y]]
        if rr:
            hi = (min(rr)-c)/k; lo = (max(rr)-c)/k
            out.append(f"{val}:[{lo:.1f},{hi:.1f}] hw={(hi-lo)/2:.1f}")
        else: out.append(f"{val}:none")
    print(name, f'px/unit={-k:.2f}', ' | '.join(out))

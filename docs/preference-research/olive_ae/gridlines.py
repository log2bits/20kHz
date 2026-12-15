import numpy as np
from PIL import Image
def lines(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(int)
    r,g,b = im[...,0], im[...,1], im[...,2]
    gray = (abs(r-g)<12)&(abs(g-b)<12)&(r<235)&(r>60)
    H,W = gray.shape
    colfrac = gray.sum(0)/H; rowfrac = gray.sum(1)/W
    vc = [x for x in range(W) if colfrac[x]>0.35]
    hr = [y for y in range(H) if rowfrac[y]>0.35]
    def group(v):
        out=[];cur=[]
        for x in v:
            if cur and x-cur[-1]>1: out.append(float(np.mean(cur))); cur=[]
            cur.append(x)
        if cur: out.append(float(np.mean(cur)))
        return out
    return group(vc), group(hr), im

import numpy as np
from PIL import Image
cats = {'Test1':['Target','HP1','HP2','HP3','HP4','HP5','HP6','LA'],'Test2':['Target','HP7','HP8','HP9','HP10','HP11','HP12','LA'],
'Test3':['Target','HP13','HP14','HP15','HP16','HP17','LA','HP18'],'Test4':['Target','HP19','HP20','HP21','HP22','HP23','HP24','LA'],
'Test5':['Target','HP25','HP26','HP27','HP28','HP29','HP30','LA']}
for name, names in cats.items():
    im = np.asarray(Image.open(f'img/fig3_{name}.png').convert('RGB')).astype(int)
    r,g,b = im[...,0],im[...,1],im[...,2]; H,W = r.shape
    def val(row): return 80 - (row-17)/62*20
    masks = {'T': (abs(r-71)<40)&(abs(g-159)<40)&(b>200)&(r<140), 'U': (abs(r-129)<40)&(g>170)&(b<150)&(r<190)}
    white = (r>235)&(g>235)&(b>235)
    res = {}
    for k,m in masks.items():
        cands=[]
        for y in range(10,H-10):
            for x in range(40,W-30):
                if not white[y,x]: continue
                ok=True
                for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
                    hit=False
                    for s in range(2,10):
                        if m[y+dy*s,x+dx*s]: hit=True;break
                        if not white[y+dy*s,x+dx*s] and not m[y+dy*s,x+dx*s]: pass
                    if not hit: ok=False;break
                if ok: cands.append((x,y))
        # cluster
        cl=[]
        for x,y in cands:
            for c in cl:
                if abs(c[0][0]-x)<10 and abs(c[0][1]-y)<10: c.append((x,y)); break
            else: cl.append([(x,y)])
        cl=[c for c in cl if len(c)>=4]
        res[k]=sorted([(np.mean([p[0] for p in c]), np.mean([p[1] for p in c]), len(c)) for c in cl])
    print(name)
    for k in res: print('  ',k, [(round(x), round(val(y),1), n) for x,y,n in res[k]])

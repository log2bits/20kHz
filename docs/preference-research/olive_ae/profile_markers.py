import numpy as np, json
from PIL import Image
im=np.asarray(Image.open('img/p2_p5_x55.png').convert('RGB')).astype(int)
r,g,b=im[...,0],im[...,1],im[...,2]
masks={'C1':(r>200)&(g<60)&(b<60),'C2':(b>200)&(r<60)&(g<60),'C3':(g>90)&(r<60)&(b<60)}
names=['Target']+[f'HP{i}' for i in range(1,31)]+['LA']
def val(row): return 100-(row-119)/(788-119)*100
out={}
for i,n in enumerate(names):
    cx=191+i*(2321-191)/31
    out[n]={}
    for k,m in masks.items():
        win=m[100:800,int(cx)-14:int(cx)+15]
        cnt=win.sum(1)
        rows=np.nonzero(cnt>=13)[0]
        if len(rows)==0: out[n][k]=None; continue
        cl=[];cur=[rows[0]]
        for y in rows[1:]:
            if y-cur[-1]<=3: cur.append(y)
            else: cl.append(cur);cur=[y]
        cl.append(cur)
        best=max(cl,key=lambda c:(len(c), sum(cnt[c])))
        out[n][k]=(round(val(100+(min(best)+max(best))/2),1), len(best))
    print(n, out[n])
json.dump(out,open('profile.json','w'))

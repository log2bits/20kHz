import numpy as np, json
from PIL import Image
FREQS=[20,30,50,70,100,150,200,300,500,700,1000,1500,2000,3000,4000,5000,6000,7000,8000,10000]
cfg={'top5':('img/p2_p8_x79.png',411.0,34.25,(670,1290,75,195)),'bottom5':('img/p2_p8_x81.png',409.0,34.3,(670,1290,70,195))}
res={}
for key,(path,zero,pxdb,legend) in cfg.items():
    im=np.asarray(Image.open(path).convert('RGB')).astype(int)
    r,g,b=im[...,0],im[...,1],im[...,2]; H,W=r.shape
    masks={'C1':(r>220)&(g<60)&(b<60),'C2':(abs(r-65)<30)&(abs(g-111)<30)&(abs(b-166)<35),'C3':(g>100)&(r<90)&(b<90)&(g-r>50)}
    lx0,lx1,ly0,ly1=legend
    res[key]={}
    for c,m in masks.items():
        m=m.copy(); m[ly0:ly1,lx0:lx1]=False; m[:, :136]=False; m[:, 1300:]=False
        pts=[]
        for x in range(W):
            ys=np.nonzero(m[:,x])[0]
            if len(ys)==0: continue
            # take the largest contiguous run
            runs=np.split(ys, np.nonzero(np.diff(ys)>2)[0]+1)
            run=max(runs,key=len)
            f=10*10**((x-134)/356.67); db=(zero-run.mean())/pxdb
            pts.append((f,db))
        pts=np.array(pts)
        vals=[]
        for f in FREQS:
            sel=(pts[:,0]>=f*2**(-1/24))&(pts[:,0]<=f*2**(1/24))
            if sel.sum()>0: vals.append(round(float(pts[sel,1].mean()),1))
            else:
                if f<pts[:,0].min()*0.97 or f>pts[:,0].max()*1.03: vals.append(None)
                else: vals.append(round(float(np.interp(np.log(f),np.log(pts[:,0]),pts[:,1])),1))
        res[key][c]=vals
        print(key,c,vals)
json.dump(res,open('fig6_classes.json','w'))

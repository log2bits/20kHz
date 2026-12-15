import numpy as np
from PIL import Image
cats = {'Test1':['Target','HP1','HP2','HP3','HP4','HP5','HP6','LA'],'Test2':['Target','HP7','HP8','HP9','HP10','HP11','HP12','LA'],
'Test3':['Target','HP13','HP14','HP15','HP16','HP17','LA','HP18'],'Test4':['Target','HP19','HP20','HP21','HP22','HP23','HP24','LA'],
'Test5':['Target','HP25','HP26','HP27','HP28','HP29','HP30','LA']}
for name, names in cats.items():
    im = np.asarray(Image.open(f'img/fig3_{name}.png').convert('RGB')).astype(int)
    r,g,b = im[...,0],im[...,1],im[...,2]; H,W = r.shape
    gray=(abs(r-g)<6)&(abs(g-b)<6)&(r<235)&(r>150)
    grid=[y for y in range(H) if gray[y].mean()>0.5]
    grid=[float(np.mean([y for y in grid if abs(y-gy)<=1])) for gy in sorted(set(grid)) if not any(0<gy-z<=1 for z in grid)]
    sp = np.median(np.diff(grid))  # per 20 units
    top = grid[0]  # 80
    def val(row): return 80 - (row-top)/sp*20
    masks = {'trained': (abs(r-71)<30)&(abs(g-159)<30)&(abs(b-248)<20), 'untrained': (abs(r-129)<30)&(abs(g-214)<25)&(abs(b-83)<35)}
    tb = masks['trained'].sum(0)
    left = int(np.argmax(tb[:W//6])); right = W*5//6 + int(np.argmax(tb[W*5//6:]))
    out=[]
    for i,n in enumerate(names):
        cx = left + i*(right-left)/7
        res={}
        for k,m in masks.items():
            win = m[:, int(cx)-9:int(cx)+10]
            cnt = win.sum(1)
            rows = np.nonzero(cnt>=11)[0]
            if len(rows)==0: res[k]=None; continue
            # cluster rows, take cluster with most pixels
            cl=[];cur=[rows[0]]
            for y in rows[1:]:
                if y-cur[-1]<=20: cur.append(y)
                else: cl.append(cur);cur=[y]
            cl.append(cur)
            best=max(cl,key=lambda c: sum(cnt[c]))
            res[k]=round(val((min(best)+max(best))/2),1)
        out.append(f"{n}: T {res['trained']} U {res['untrained']}")
    print(name, f'grid {grid} sp {sp:.2f} left {left} right {right}'); print('   ', ' | '.join(out))

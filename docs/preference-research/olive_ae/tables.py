import json, numpy as np
d=json.load(open('digitized.json')); prof=json.load(open('profile.json')); f6=json.load(open('fig6_classes.json'))
F=[20,30,50,70,100,150,200,300,500,700,1000,1500,2000,3000,4000,5000,6000,7000,8000,10000,12000,15000,20000]
def fl(f): return f'{f//1000}k' if f>=1000 and f%1000==0 else (f'{f/1000:g}k' if f>=1000 else str(f))
test={**{f'HP{i}':'1' for i in range(1,7)},**{f'HP{i}':'2' for i in range(7,13)},**{f'HP{i}':'3' for i in range(13,19)},**{f'HP{i}':'4' for i in range(19,25)},**{f'HP{i}':'5' for i in range(25,31)}}
mean={'HP1':55.0,'HP2':54.2,'HP3':49.4,'HP4':38.1,'HP5':36.2,'HP6':36.1,'HP7':63.9,'HP8':55.0,'HP9':46.9,'HP10':43.4,'HP11':34.8,'HP12':33.5,'HP13':64.0,'HP14':62.0,'HP15':54.9,'HP16':50.0,'HP17':32.1,'HP18':16.4,'HP19':63.8,'HP20':54.3,'HP21':53.0,'HP22':43.9,'HP23':42.7,'HP24':37.7,'HP25':62.7,'HP26':62.4,'HP27':54.2,'HP28':47.5,'HP29':43.6,'HP30':30.5}
ci={'HP1':1.6,'HP2':1.9,'HP3':1.4,'HP4':1.6,'HP5':1.9,'HP6':1.7,'HP7':1.6,'HP8':1.4,'HP9':1.4,'HP10':1.9,'HP11':1.6,'HP12':1.4,'HP13':1.8,'HP14':1.4,'HP15':1.4,'HP16':1.4,'HP17':1.4,'HP18':1.1,'HP19':1.4,'HP20':1.4,'HP21':1.4,'HP22':2.1,'HP23':1.6,'HP24':1.4,'HP25':1.4,'HP26':1.7,'HP27':1.7,'HP28':1.6,'HP29':1.4,'HP30':1.4}
tu={'HP1':(46.5,57.4),'HP2':(40.6,58.1),'HP3':(43.5,51.1),'HP4':(32.4,39.9),'HP5':(20.6,40.7),'HP6':(23.7,39.7),'HP7':(53.9,66.9),'HP8':(48.7,56.8),'HP9':(35.2,50.1),'HP10':(24.4,49.0),'HP11':(22.6,38.1),'HP12':(29.0,34.5),'HP13':(52.4,67.4),'HP14':(55.2,64.1),'HP15':(45.8,57.7),'HP16':(41.9,53.6),'HP17':(25.2,34.4),'HP18':(12,18),'HP19':(52.9,66.7),'HP20':(46.8,56.3),'HP21':(49.4,54.0),'HP22':(23.9,49.4),'HP23':(32.4,45.6),'HP24':(31.8,39.4),'HP25':(59.7,63.8),'HP26':(50.6,65.8),'HP27':(41.6,57.8),'HP28':(41.6,49.4),'HP29':(37.4,45.6),'HP30':(18.4,34.1)}
scat={'HP13':(93.5,92.2),'HP7':(93.5,69.9),'HP19':(93.1,76.3),'HP25':(91.2,72.1),'HP26':(90.8,87.4),'HP14':(90.0,85.5),'HP1':(76.0,64.8),'HP8':(76.0,55.6),'HP15':(76.0,74.0),'HP20':(74.5,69.6),'HP2':(74.5,73.1),'HP27':(74.5,75.6),'HP21':(72.2,64.8),'HP16':(67.9,75.0),'HP3':(65.2,61.9),'HP28':(61.3,59.4),'HP9':(60.1,47.3),'HP22':(54.3,66.1),'HP29':(53.5,58.8),'HP10':(53.2,42.5),'HP23':(52.0,65.8),'HP4':(42.7,35.2),'HP24':(41.9,47.0),'HP5':(39.2,58.4),'HP6':(38.8,68.0),'HP11':(36.1,33.3),'HP12':(33.7,26.9),'HP17':(31.0,29.1),'HP30':(27.9,59.4),'LA':(5.4,12.3),'HP18':(0.0,14.2),'Target':(100.1,114.5)}
def metrics(name, lo=50, hi=10000):
    raw=d[name]['red_raw']; f=np.array([float(k) for k in raw]); y=np.array(list(raw.values())); o=np.argsort(f); f,y=f[o],y[o]
    s=(f>=lo)&(f<=hi); f,y=f[s],y[s]; g=lo*2**(np.arange(0,np.log2(hi/lo)*24+1)/24); yy=np.interp(np.log(g),np.log(f),y)
    lx=np.log(g); sl=np.sum((lx-lx.mean())*(yy-yy.mean()))/np.sum((lx-lx.mean())**2)
    return np.std(yy,ddof=1), sl, np.mean(np.abs(yy))
# profile with fixes: C3 +0.55 bias, missing filled by eye
def pv(n,c):
    v=prof[n][c]
    if v is None: return None
    v=v[0]
    if c=='C3': v+=0.55
    return round(v,1)
manual={('HP18','C2'):26.0,('HP23','C1'):39.0,('HP30','C1'):24.0}
rows=[]
lines=['| Code | Test | Mean (Fig 2) | 95% CI half-width | Trained | Untrained | Rescaled 0-100 (Fig 5 y) | Predicted (Fig 5 x) | SD (dig.) | Slope dB/ln(Hz) (dig.) | Pred. from dig. | Class 1 | Class 2 | Class 3 |','|---|---|---|---|---|---|---|---|---|---|---|---|---|---|']
names=['Target']+[f'HP{i}' for i in range(1,31)]+['LA']
pred_err=[]; ys=[]; xs=[]
for n in names:
    key='HA' if n=='Target' else n
    sd,sl,me=metrics(key); p=114.49-12.62*sd-15.52*abs(sl)
    cls=[]
    for c in ('C1','C2','C3'):
        v=manual.get((n,c), pv(n,c)); cls.append(f'{v}' + ('*' if (n,c) in manual else ''))
    if n=='Target': m,cih,t,u,tst='67.2 (69.4/71.2/67.3/63.5/64.7)','~1.4','70.0/71.9/68.7/62.5/68.1','~69/~71/~67/~64/64.0','all'
    elif n=='LA': m,cih,t,u,tst='19.0 (20.2/20.5/20.1/17.2/17.1)','~1.4','15.2/18.1/13.9/12.7/13.2','22.0/~21/22.3/18.7/18.6','all'
    else: m,cih,t,u,tst=f'{mean[n]}',f'{ci[n]}',f'{tu[n][0]}',f'{tu[n][1]}',test[n]
    sy,sx=scat[n]
    xs.append(sx); ys.append(sy)
    if n not in ('Target',): pred_err.append(p-sx)
    lines.append(f'| {n} | {tst} | {m} | {cih} | {t} | {u} | {sy} | {sx} | {sd:.2f} | {sl:+.2f} | {p:.1f} | '+' | '.join(cls)+' |')
open('table_ratings.md','w').write('\n'.join(lines)+'\n')
xs=np.array(xs); ys=np.array(ys)
print('r scatter', np.corrcoef(xs,ys)[0,1], 'rms dig-pred vs paper-pred', np.sqrt(np.mean(np.array(pred_err)**2)), 'max', np.max(np.abs(pred_err)))
# error curves table
T=np.array(d['HA']['blue'],dtype=float)
hdr='| Code | '+' | '.join(fl(f) for f in F)+' |'; sep='|---'*(len(F)+1)+'|'
L=[hdr,sep]
ext={}
for n in ['LA']+[f'HP{i}' for i in range(1,31)]:
    red=d[n]['red']; blue=np.array([np.nan if v is None else v for v in d[n]['blue']])
    vals=[]
    for i,f in enumerate(F):
        if f<=10000: vals.append('' if red[i] is None else f'{red[i]:.1f}')
        else:
            v=blue[i]-T[i]-0.35  # 0.35 dB = measured digitizer bias between blue and red traces
            vals.append(f'({v:.0f})'); 
    ext[n]=[blue[i]-T[i]-0.35 for i in range(len(F))]
    L.append(f'| {n} | '+' | '.join(vals)+' |')
open('table_errors.md','w').write('\n'.join(L)+'\n')
# target
tgt=['| Freq | '+' | '.join(fl(f) for f in F)+' |', sep,
 '| As plotted (dB) | '+' | '.join(f'{v:.1f}' for v in T)+' |',
 '| Re 1 kHz (dB) | '+' | '.join(f'{v-T[10]:+.1f}' for v in T)+' |',
 '| Re 500 Hz (dB) | '+' | '.join(f'{v-T[8]:+.1f}' for v in T)+' |']
open('table_target.md','w').write('\n'.join(tgt)+'\n')
# class curves with extension
members={'top5':{'C1':['HA','HP13','HP7','HP19','HP25'],'C2':['HA','HP24','HP28','HP4','HP17'],'C3':['HP13','HP7','HP26','HP2','HP22']},
'bottom5':{'C1':['HP12','HP17','HP30','LA','HP18'],'C2':['HP5','HP2','HP30','HP6','HP22'],'C3':['HP12','HP4','HP17','HP18','LA']}}
C=[hdr.replace('Code','Curve'),sep]
for k in ('top5','bottom5'):
    for c in ('C1','C2','C3'):
        e=[np.mean([0.0 if n=='HA' else ext[n][i] for n in members[k][c]]) for i in range(20,23)]
        C.append(f'| {c} {k} | '+' | '.join('' if v is None else f'{v:.1f}' for v in f6[k][c])+' | '+' | '.join(f'({v:.0f})' for v in e)+' |')
open('table_classes.md','w').write('\n'.join(C)+'\n')

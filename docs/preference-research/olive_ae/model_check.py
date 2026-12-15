import json, numpy as np
d = json.load(open('digitized.json'))
scatter_pred = {'HP13/HP7a':69.9,'HP7/HP13b':92.2,'HP19':76.3,'HP25':72.1,'HP26':87.4,'HP14':85.5,'HP1/8/15':(64.8,74.0,55.6),
 'HP20/2/27':(73.1,75.6,69.6),'HP21':64.8,'HP16':75.0,'HP3':61.9,'HP28':59.4,'HP9':47.3,'HP22':66.1,'HP29':58.8,'HP10':42.5,'HP23':65.8,
 'HP4':35.2,'HP24':47.0,'HP5':58.4,'HP6':68.0,'HP11':33.3,'HP12':26.9,'HP17':29.1,'HP30':59.4,'LA':12.3,'HP18':14.2}
def metrics(name, lo=50, hi=10000):
    raw = d[name]['red_raw']
    f = np.array([float(k) for k in raw]); y = np.array(list(raw.values()))
    o = np.argsort(f); f, y = f[o], y[o]
    sel = (f>=lo)&(f<=hi); f, y = f[sel], y[sel]
    # resample to 1/24 octave log grid
    grid = lo*2**(np.arange(0, np.log2(hi/lo)*24+1)/24)
    yy = np.interp(np.log(grid), np.log(f), y)
    sd = np.std(yy, ddof=1)
    lx = np.log(grid)
    slope = np.sum((lx-lx.mean())*(yy-yy.mean()))/np.sum((lx-lx.mean())**2)
    me = np.mean(np.abs(yy))
    return sd, slope, me
print(f"{'name':6s} {'SD':>6s} {'slope/ln':>8s} {'ME':>6s} {'pred':>6s} {'pred_sqrt':>9s}")
for n in ['HA','LA']+[f'HP{i}' for i in range(1,31)]:
    sd, sl, me = metrics(n)
    print(f"{n:6s} {sd:6.2f} {sl:8.3f} {me:6.2f} {114.49-12.62*sd-15.52*abs(sl):6.1f} {114.49-12.62*sd-15.52*np.sqrt(abs(sl)):9.1f}")

import json, numpy as np
d = json.load(open('digitized.json'))
F = [20,30,50,70,100,150,200,300,500,700,1000,1500,2000,3000,4000,5000,6000,7000,8000,10000,12000,15000,20000]
T = np.array([np.nan if v is None else v for v in d['HA']['blue']])
print('target', np.round(T,1))
for n in ['LA']+[f'HP{i}' for i in range(1,31)]:
    b = np.array([np.nan if v is None else v for v in d[n]['blue']]); r = np.array([np.nan if v is None else v for v in d[n]['red']])
    diff = b - T - r
    print(f"{n:5s}", ' '.join(f"{x:5.1f}" for x in diff[:20]))

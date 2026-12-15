import numpy as np
from PIL import Image
im = np.asarray(Image.open('img/p2_p5_x55.png').convert('RGB')).astype(int)
r,g,b = im[...,0], im[...,1], im[...,2]
H,W = r.shape
# axis calibration: find dark axis line rows/cols
dark = (r<90)&(g<90)&(b<90)
rows = [y for y in range(H) if dark[y,200:2300].mean()>0.9]
cols = [x for x in range(W) if dark[130:780,x].mean()>0.9]
print('dark rows', rows, 'dark cols', cols)

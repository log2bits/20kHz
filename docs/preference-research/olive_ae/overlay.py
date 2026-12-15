import json, sys, numpy as np
from PIL import Image, ImageDraw
d = json.load(open('digitized.json'))
args = dict(a.split('=') for a in open('args.txt').read().split())
FREQS = [20,30,50,70,100,150,200,300,500,700,1000,1500,2000,3000,4000,5000,6000,7000,8000,10000,12000,15000,20000]
names = sys.argv[2:]
tiles = []
for n in names:
    e = d[n]; im = Image.open(args[n]).convert('RGB'); dr = ImageDraw.Draw(im)
    for key, col in (('red',(0,0,0)),('blue',(0,160,0))):
        for f, v in zip(FREQS, e[key]):
            if v is None: continue
            x = e['x0'] + e['s']*np.log10(f/10); y = e['y0'] + (10-v)/10*e['sp']
            dr.line([x-4,y,x+4,y], fill=col, width=2); dr.line([x,y-4,x,y+4], fill=col, width=2)
    # draw expected gridlines for 0 dB and 1 kHz in magenta
    y0db = e['y0'] + e['sp']; x1k = e['x0'] + e['s']*2
    dr.line([0,y0db,im.width,y0db], fill=(255,0,255)); dr.line([x1k,0,x1k,im.height], fill=(255,0,255))
    dr.text((im.width-60, 20), n, fill=(0,0,0))
    tiles.append(im.resize((470,290)))
cols = 3; rows = (len(tiles)+cols-1)//cols
out = Image.new('RGB', (470*cols, 290*rows), 'white')
for i,t in enumerate(tiles): out.paste(t, ((i%cols)*470, (i//cols)*290))
out.save(sys.argv[1])

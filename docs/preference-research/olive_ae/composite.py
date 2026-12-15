import numpy as np, pymupdf, re, sys
from PIL import Image
doc = pymupdf.open(sys.argv[1])
for item in sys.argv[2:]:
    xref, name = item.split('=')
    xref = int(xref)
    pix = pymupdf.Pixmap(doc, xref)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)[...,:3].astype(float)
    m = re.search(r'/SMask (\d+)', doc.xref_object(xref))
    if m:
        sm = pymupdf.Pixmap(doc, int(m.group(1)))
        a = np.frombuffer(sm.samples, dtype=np.uint8).reshape(sm.height, sm.width)[...,None]/255.0
        rgb = rgb*a + 255*(1-a)
    Image.fromarray(rgb.astype(np.uint8)).save(f'img/{name}.png')

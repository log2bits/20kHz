import numpy as np, pymupdf
from PIL import Image
doc = pymupdf.open("/home/logan/dev/20kHz/docs/papers/A_Statistical_Model_that_Predicts_Listeners’_Preference_Ratings_of_Around-Ear_and_On-Ear_Headphones.pdf")
tests = [(48,'Test1'),(50,'Test2'),(52,'Test3'),(54,'Test4'),(56,'Test5')]
for xref, name in tests:
    pix = pymupdf.Pixmap(doc, xref)
    print(name, pix.n, pix.alpha, 'smask' in doc.xref_object(xref).lower())
    obj = doc.xref_object(xref)
    import re
    m = re.search(r'/SMask (\d+)', obj)
    a = None
    if m:
        sm = pymupdf.Pixmap(doc, int(m.group(1)))
        a = np.frombuffer(sm.samples, dtype=np.uint8).reshape(sm.height, sm.width)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)[...,:3].astype(float)
    if a is not None:
        al = a[...,None]/255.0
        rgb = rgb*al + 255*(1-al)
    Image.fromarray(rgb.astype(np.uint8)).save(f'img/fig2_{name}.png')

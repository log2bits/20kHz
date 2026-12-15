import pymupdf, sys
path, prefix = sys.argv[1], sys.argv[2]
doc = pymupdf.open(path)
for i, page in enumerate(doc):
    for img in page.get_images(full=True):
        xref = img[0]
        if img[2] < 100: continue
        pix = pymupdf.Pixmap(doc, xref)
        if pix.n - pix.alpha >= 4: pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        pix.save(f"img/{prefix}_p{i+1}_x{xref}.png")

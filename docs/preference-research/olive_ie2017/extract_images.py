# Pulls the Appendix 2 plots and the Fig. 2 bar charts out of Part 1, named by their place on the page.
# Run with the rig-labels venv (pymupdf): extract_images.py <part1.pdf> <outdir>
import pymupdf, sys
path, out = sys.argv[1], sys.argv[2]
doc = pymupdf.open(path)
APPENDIX = {10: ['Target','HP1','HP2','HP3','HP4','HP5','LA','HP6','HP7','HP8','HP9','HP10'],
            11: ['HP11','HP12','HP13','HP14','HP15','HP16','HP17','HP18','HP19','HP20','HP21','HP22','HP23','HP24','Target2'],
            12: ['HP25','HP26','HP27','HP28','HP29']}
def save(xref, name):
    pix = pymupdf.Pixmap(doc, xref)
    if pix.n - pix.alpha >= 4: pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
    pix.save(f'{out}/{name}.png')
for page_number, names in APPENDIX.items():
    infos = [i for i in doc[page_number-1].get_image_info(xrefs=True) if i['xref']]
    infos.sort(key=lambda i: (round(i['bbox'][1]/20), i['bbox'][0]))
    assert len(infos) == len(names)
    for name, info in zip(names, infos): save(info['xref'], f'app_{name}')
# Fig. 2 bar charts on page 4: Tests One and Two in the left column, Three to Five in the right.
# Rendered from the page, since the raw images keep their black axes and error bars in a separate mask.
FIG2_DPI = 600
bars = sorted(doc[3].get_image_info(xrefs=True), key=lambda i: (i['bbox'][0] > 300, i['bbox'][1]))
for test, info in enumerate(bars, 1):
    doc[3].get_pixmap(clip=pymupdf.Rect(info['bbox']), dpi=FIG2_DPI).save(f'{out}/fig2_test{test}.png')

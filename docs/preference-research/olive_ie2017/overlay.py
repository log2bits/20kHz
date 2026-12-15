# Draws the traced curves back onto each Appendix 2 plot, 3x size, to eyeball the trace.
# Run with system python3: overlay.py <imgdir> <digitized.json> <outdir> NAME...
import sys, json, numpy as np
from PIL import Image, ImageDraw
from digitize_appendix import TOP_LABEL_DB, GRID_STEP_DB
imgdir, digitized_path, outdir = sys.argv[1:4]
digitized = json.load(open(digitized_path))
SCALE = 3
for name in sys.argv[4:]:
    fit = digitized[name]
    im = Image.open(f'{imgdir}/app_{name}.png').convert('RGB')
    im = im.resize((im.width*SCALE, im.height*SCALE), Image.LANCZOS); draw = ImageDraw.Draw(im)
    top_db = TOP_LABEL_DB.get(name, 10)
    def to_px(freq, db):
        x = fit['x10'] + fit['px_per_decade']*np.log10(freq/10)
        y = fit['y_top'] + (top_db - db)/GRID_STEP_DB*fit['px_per_10db']
        return x*SCALE, y*SCALE
    for curve, color in (('red_raw', (0,160,0)), ('blue_raw', (255,0,255))):
        for freq, db in fit[curve].items():
            x, y = to_px(float(freq), db); draw.ellipse((x-1, y-1, x+1, y+1), fill=color)
    for db in range(-70, 30, 10):  # fitted gridlines, to check the y calibration
        _, y = to_px(1000, db); draw.line((0, y, 12, y), fill=(0,200,0))
    im.save(f'{outdir}/overlay_{name}.png')

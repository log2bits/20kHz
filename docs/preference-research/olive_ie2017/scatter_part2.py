# Reads the 32 points of Part 2's Fig. 2 (measured vs predicted preference) from the PDF's vector layout.
# Each marker is a small placed image; axes are calibrated from the tick labels' centers.
# Run with the rig-labels venv (pymupdf): scatter_part2.py <part2.pdf> <out.json>
import pymupdf, sys, json, numpy as np
MARKER_MIN_SIZE, MARKER_MAX_SIZE = 2, 3   # the inner dot of each marker, in points
page = pymupdf.open(sys.argv[1])[5]
y_ticks, x_ticks = {}, {}
for block in page.get_text('dict')['blocks']:
    for line in block.get('lines', []):
        for span in line['spans']:
            text = span['text'].strip(); x0, y0, x1, y1 = span['bbox']
            if not (text.isdigit() and 420 < y0 < 560): continue
            if x0 < 95: y_ticks[int(text)] = (y0 + y1)/2
            elif y0 > 545: x_ticks[int(text)] = (x0 + x1)/2
y_fit = np.polyfit(list(y_ticks.values()), list(y_ticks.keys()), 1)
x_fit = np.polyfit(list(x_ticks.values()), list(x_ticks.keys()), 1)
points = []
for info in page.get_image_info(xrefs=True):
    x0, y0, x1, y1 = info['bbox']
    if MARKER_MIN_SIZE < x1 - x0 < MARKER_MAX_SIZE and 420 < y0 < 545 and x0 < 300:
        points.append(dict(measured=float(np.polyval(y_fit, (y0+y1)/2)), predicted=float(np.polyval(x_fit, (x0+x1)/2))))
points.sort(key=lambda p: -p['measured'])
measured = np.array([p['measured'] for p in points]); predicted = np.array([p['predicted'] for p in points])
print(len(points), 'points, r', round(np.corrcoef(measured, predicted)[0,1], 4), 'rmse', round(float(np.sqrt(np.mean((measured-predicted)**2))), 3))
json.dump(points, open(sys.argv[2], 'w'), indent=1)

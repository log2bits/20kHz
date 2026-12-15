# Measures the upper 95% CI whisker on each Fig. 2 bar, scaled by fitting bar tops to the printed means.
# Run with system python3: ci_measure.py <imgdir>
import sys, json, numpy as np
from PIL import Image
from ratings import TESTS

imgdir = sys.argv[1]
out = {}
for test, items in TESTS.items():
    im = np.asarray(Image.open(f'{imgdir}/fig2_test{test}.png').convert('RGB')).astype(int)
    r, g, b = im[...,0], im[...,1], im[...,2]
    blue = (b > 180) & (r < 140) & (b - r > 60)
    columns = np.nonzero(blue.sum(0) > 40)[0]
    groups = np.split(columns, np.nonzero(np.diff(columns) > 1)[0] + 1)
    groups = [grp for grp in groups if len(grp) > 30]
    assert len(groups) == len(items), (test, len(groups))
    tops, centers = [], []
    for grp in groups:
        center = int(np.mean(grp)); centers.append(center)
        tops.append(np.nonzero(blue[:, grp[len(grp)//4]:grp[3*len(grp)//4]].any(1))[0].min())
    means = np.array([mean for _, mean in items])
    px_per_point, zero_row = np.polyfit(means, tops, 1)
    for (name, mean), center, top in zip(items, centers, tops):
        dark = (r[:, center-3:center+4].max(1) < 110) & (b[:, center-3:center+4].max(1) < 110)
        rows = [y for y in range(top-120, top) if dark[y]]
        cap = [y for y in rows if y - rows[0] < 15 and all(dark[rows[0]:y+1])]  # the cap stroke, read at its middle
        whisker = (np.mean(cap) - zero_row)/px_per_point if rows else None
        out[f'{test}:{name}'] = None if whisker is None else round(whisker - mean, 2)
        print(test, name, mean, f'bar top reads {(top-zero_row)/px_per_point:.2f}', 'CI half-width', out[f'{test}:{name}'])
json.dump(out, open(f'{imgdir}/ci.json', 'w'), indent=1)

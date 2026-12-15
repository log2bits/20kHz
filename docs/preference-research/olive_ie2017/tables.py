# Writes table_ratings.md, table_errors.md and table_target.md from the digitized data.
# Run with system python3: tables.py <digitized.json> <scatter.json> <ci.json>
import sys, json, numpy as np
from ratings import TESTS
from digitize_appendix import FREQS
import model_check

digitized = json.load(open(sys.argv[1])); scatter = json.load(open(sys.argv[2])); ci = json.load(open(sys.argv[3]))
ERROR_TOP_HZ = 10000         # the red error curves stop here
RED_MINUS_BLUE_BIAS = 0.1    # median dB by which the red trace sits above (blue - Target blue), 20 Hz to 8 kHz
CLIPPED = {('HP25', 10000)}  # HP25's error runs off the top of its plot from 9.2 to 9.9 kHz

def label(f): return f'{f//1000}k' if f >= 1000 and f % 1000 == 0 else (f'{f/1000:g}k' if f >= 1000 else str(f))
def row(cells): return '| ' + ' | '.join(cells) + ' |'
header = ['Code'] + [label(f) for f in FREQS]
separator = '|---' * len(header) + '|'

values = {name: model_check.predictors(digitized[name]['red_raw']) for name in digitized}
predicted = {name: model_check.predict(*v) for name, v in values.items()}
matched = model_check.match_scatter(scatter, predicted)

lines = [row(['Code','Test','Mean (Fig 2)','95% CI half-width','Predicted in paper (Part 2 Fig 2)','SD (dig.)','AS (dig.)','ME (dig.)','Predicted from dig.']),
         '|---'*9 + '|']
for test, items in TESTS.items():
    for name, mean in items:
        sd, abs_slope, mean_abs = values[name]
        point = matched.get((test, name))
        lines.append(row([name, str(test), f'{mean:.1f}', f"{ci[f'{test}:{name}']:.1f}",
                          f"{point['predicted']:.1f}" if point else '', f'{sd:.2f}', f'{abs_slope:.2f}', f'{mean_abs:.2f}',
                          f'{predicted[name]:.1f}']))
open('table_ratings.md', 'w').write('\n'.join(lines) + '\n')

target_blue = [np.nan if v is None else v for v in digitized['Target']['blue']]
lines = [row(header), separator]
for name in ['Target', 'Target2', 'LA'] + [f'HP{i}' for i in range(1, 30)]:
    cells = []
    for i, f in enumerate(FREQS):
        if f <= ERROR_TOP_HZ:
            v = digitized[name]['red'][i]
            cells.append(f'({v:.0f})' if (name, f) in CLIPPED else f'{v:.1f}')
        else:
            blue = digitized[name]['blue'][i]
            guess = np.nan if blue is None else blue - target_blue[i] + RED_MINUS_BLUE_BIAS
            cells.append('' if np.isnan(guess) else f'({guess:.0f})')
    lines.append(row([name] + cells))
open('table_errors.md', 'w').write('\n'.join(lines) + '\n')

target = np.array(target_blue)
lines = [row(['Freq'] + header[1:]), separator,
         row(['As plotted (dB)'] + [f'{v:.1f}' if f <= ERROR_TOP_HZ else ('' if np.isnan(v) else f'({v:.1f})') for f, v in zip(FREQS, target)]),
         row(['Re 1 kHz (dB)'] + [f'{v - target[FREQS.index(1000)]:+.1f}' if f <= ERROR_TOP_HZ else '' for f, v in zip(FREQS, target)])]
open('table_target.md', 'w').write('\n'.join(lines) + '\n')

# Runs Part 2's model (eq. 4) on the digitized error curves and checks it against the mean ratings
# and against the predictions the paper plots in its Fig. 2. Run with system python3:
# model_check.py <digitized.json> <scatter.json> [grid: log24 | log48 | log12 | linear]
import sys, json, numpy as np
from scipy.optimize import linear_sum_assignment
from ratings import TESTS

INTERCEPT, SD_WEIGHT, AS_WEIGHT, ME_WEIGHT = 68.685, 3.238, 4.473, 2.658
SD_AS_RANGE = (20, 10000)   # SD and AS: 20 Hz to 10 kHz
ME_RANGE = (40, 10000)      # ME: 40 Hz to 10 kHz
PAPER_R, PAPER_RMSE = 0.91, 5.505

def grid(lo, hi, kind):
    if kind == 'linear': return np.arange(lo, hi + 1, 2.0)
    per_octave = int(kind[3:])
    return lo*2**(np.arange(0, np.log2(hi/lo)*per_octave + 1e-9)/per_octave)

def error_curve(raw, lo, hi, kind):
    freqs = np.array([float(k) for k in raw]); levels = np.array(list(raw.values()))
    order = np.argsort(freqs); freqs, levels = freqs[order], levels[order]
    f = grid(lo, hi, kind)
    return f, np.interp(np.log(f), np.log(freqs), levels)

def predictors(raw, kind='log24'):
    f, y = error_curve(raw, *SD_AS_RANGE, kind)
    sd = np.std(y, ddof=1)
    lx = np.log(f)
    slope = np.sum((lx - lx.mean())*(y - y.mean()))/np.sum((lx - lx.mean())**2)
    _, y_me = error_curve(raw, *ME_RANGE, kind)
    return sd, abs(slope), np.mean(np.abs(y_me))

def predict(sd, abs_slope, mean_abs):
    return INTERCEPT - SD_WEIGHT*sd - AS_WEIGHT*abs_slope - ME_WEIGHT*mean_abs

def match_scatter(scatter, predicted):
    # pair each plotted point with a rated item by its measured value, using our prediction to break ties
    items = [(test, name, mean) for test, rows in TESTS.items() for name, mean in rows]
    offset = np.median([min(abs(p['measured'] - m) for _, _, m in items) for p in scatter])
    cost = np.array([[((p['measured'] - offset - m)/0.3)**2 + ((p['predicted'] - predicted[name])/6)**2
                      for test, name, m in items] for p in scatter])
    rows, cols = linear_sum_assignment(cost)
    return {items[c][:2]: scatter[r] for r, c in zip(rows, cols)}

if __name__ == '__main__':
    digitized = json.load(open(sys.argv[1])); scatter = json.load(open(sys.argv[2]))
    kind = sys.argv[3] if len(sys.argv) > 3 else 'log24'
    values = {name: predictors(digitized[name]['red_raw'], kind) for name in digitized}
    predicted = {name: predict(*v) for name, v in values.items()}
    matched = match_scatter(scatter, predicted)
    print(f'grid {kind}')
    print(f"{'test':4s} {'item':8s} {'mean':>5s} {'SD':>5s} {'AS':>5s} {'ME':>5s} {'ours':>6s} {'paper':>6s} {'diff':>5s}")
    ours, paper, means, test_rows = [], [], [], {}
    for test, rows in TESTS.items():
        for name, mean in rows:
            sd, abs_slope, mean_abs = values[name]
            point = matched.get((test, name))
            paper_pred = point['predicted'] if point else None
            if point: ours.append(predicted[name]); paper.append(paper_pred); means.append(mean)
            test_rows.setdefault(test, []).append((mean, predicted[name]))
            print(f"{test:<4d} {name:8s} {mean:5.1f} {sd:5.2f} {abs_slope:5.2f} {mean_abs:5.2f} {predicted[name]:6.1f} "
                  + (f"{paper_pred:6.1f} {predicted[name]-paper_pred:+5.1f}" if point else '     -     -'))
    ours, paper, means = map(np.array, (ours, paper, means))
    print(f'\nthe 32 items in the paper fit: r ours vs mean {np.corrcoef(ours, means)[0,1]:.3f} (paper {PAPER_R}, '
          f'its plotted points give {np.corrcoef(paper, means)[0,1]:.3f}), RMSE {np.sqrt(np.mean((ours-means)**2)):.2f} (paper {PAPER_RMSE})')
    print(f'ours vs paper prediction: r {np.corrcoef(ours, paper)[0,1]:.4f}, mean diff {np.mean(ours-paper):+.2f}, '
          f'RMS diff {np.sqrt(np.mean((ours-paper)**2)):.2f}, max {np.max(np.abs(ours-paper)):.2f}')
    for test, pairs in test_rows.items():
        m, p = np.array(pairs).T
        print(f'test {test}: r {np.corrcoef(m, p)[0,1]:.3f} RMSE {np.sqrt(np.mean((m-p)**2)):.2f}')

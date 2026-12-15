"""Fits the preference model and writes the targets and bounds, on a 5128 with the database's DF off.

    python build.py

Writes out/*.txt and out/compare.png, which draws them over today's bounds. See README.md.
"""

from pathlib import Path

import numpy as np
from scipy.optimize import brentq

import baselines
import data
import filters
import model

OUT = Path(__file__).resolve().parent / "out"
# The bounds go where crates/eq-db-pack/targets.json lists them, as fixtures/data/<prefix>bound_upper.txt.
FIXTURE_PREFIXES = {"over-ear": "20khz_", "iem": "20khz_iem_"}
NAMES = {"over-ear": "over-ear", "iem": "in-ear"}
DFS = {"over-ear": "5128 DF", "iem": "5128 IEM DF"}
OUTPUT_GRID_HZ = np.geomspace(20, 20000, 200)

# Olive's 2025 IEM study: the filters each listener set, on top of the 5128 DF.
BASS_SHELF_HZ, BASS_SHELF_Q = 164, 0.4
TREBLE_SHELF_HZ, TREBLE_SHELF_Q = 4304, 0.41
PRESENCE_HZ, PRESENCE_Q = 3000, 2
# The bounds hold the middle 80% of listeners' preferred curves at each frequency.
LOWER_PERCENTILE, UPPER_PERCENTILE = 10, 90
# SenseLab's Harman adaptation was made with a 1/3-octave graphic EQ and zigzags from band to band.
# Olive and Clark smooth their 5128 targets this much.
TARGET_SMOOTHING_OCTAVES = 0.5
# A mean rating in these studies is good to about 1.5 to 2 points either way, so a curve that
# rates 3 points lower isn't reliably worse. A miss that costs less than that stays in bounds.
UNHEARD_RATING_DROP = 3.0
# The miss each bound is tested with: a bump about an octave wide.
MISS_WIDTH_OCTAVES = 1.0
LARGEST_MISS_DB = 40.0


def listener_curve(settings, frequencies_hz):
    return (filters.low_shelf_db(frequencies_hz, BASS_SHELF_HZ, settings.bass_db, BASS_SHELF_Q)
            + filters.high_shelf_db(frequencies_hz, TREBLE_SHELF_HZ, settings.treble_db, TREBLE_SHELF_Q)
            + filters.peak_db(frequencies_hz, PRESENCE_HZ, settings.presence_db, PRESENCE_Q))


def listener_spread(frequencies_hz):
    """Each listener's preferred curve minus the average listener's, from Olive's 2025 IEM study.

    It's the only study with every listener's settings. Its 36 listeners are mostly trained Harman
    staff, so the over-ear bounds borrow their spread too. Over-ear studies agree on treble (an SD of
    2.9 dB in 2013 against 2.8 here) and found a little more spread in bass (4.7 against 3.1).
    """
    curves = np.array([listener_curve(settings, frequencies_hz) for settings in data.olive_2025_iem_listeners()])
    return curves - curves.mean(axis=0)


def unheard_miss_db(fitted, frequencies_hz):
    """How big a one-octave bump can get at each frequency before the model rates it
    UNHEARD_RATING_DROP lower. It uses the smaller of the two studies' rating scales, which gives
    the wider bounds."""
    grid = data.GRID_HZ
    every_band = np.ones(len(grid), dtype=bool)
    scale = min(fitted.scale_by_dataset.values())
    ideal = fitted.ideal()

    def rating_drop(center_hz, size_db):
        bump = size_db * np.exp(-0.5 * (np.log2(grid / center_hz) / (MISS_WIDTH_OCTAVES / 2)) ** 2)
        return scale * (fitted.distance(ideal + bump, every_band) - fitted.distance(ideal, every_band))

    sizes = [brentq(lambda size: rating_drop(center, size) - UNHEARD_RATING_DROP, 0.0, LARGEST_MISS_DB) for center in grid]
    return data.on_grid(grid, np.array(sizes), frequencies_hz)


def bounds_around(low, high, fitted, frequencies_hz):
    """The middle 80% of listeners' preferred curves either side of the band from `low` to `high`,
    widened to where a miss starts to cost."""
    spread = listener_spread(frequencies_hz)
    unheard = unheard_miss_db(fitted, frequencies_hz)
    return (high + np.maximum(np.percentile(spread, UPPER_PERCENTILE, axis=0), unheard),
            low + np.minimum(np.percentile(spread, LOWER_PERCENTILE, axis=0), -unheard))


def over_ear_curves(rated):
    """The over-ear target and bounds, fit to `rated`. The bounds hold the listener spread around
    wherever the two studies put the ideal, and the target is their middle, since that's what the
    app scores against and EQs to."""
    fitted, _ = model.fit(rated)
    low, high = model.disagreement_band(fitted.ideal(), model.study_ideals(rated))
    base = data.harman_2018_on_5128()

    def on_output_grid(curve):
        return smoothed(data.on_grid(data.GRID_HZ, base + curve, OUTPUT_GRID_HZ), OUTPUT_GRID_HZ, TARGET_SMOOTHING_OCTAVES)

    upper, lower = bounds_around(on_output_grid(low), on_output_grid(high), fitted, OUTPUT_GRID_HZ)
    middle = (upper + lower) / 2
    offset = np.interp(np.log(1000), np.log(OUTPUT_GRID_HZ), middle)
    return fitted, middle - offset, upper - offset, lower - offset


def level_at_1khz(curve, frequencies_hz):
    return curve - np.interp(np.log(1000), np.log(frequencies_hz), curve)


def smoothed(curve, frequencies_hz, octaves):
    """Each point averaged with its neighbors within half of `octaves` either side."""
    log2 = np.log2(frequencies_hz)
    return np.array([curve[np.abs(log2 - center) <= octaves / 2].mean() for center in log2])


def iem_target():
    """Olive's 2025 average listener: the over-ear 5128 DF plus their mean settings, with the IEM DF off."""
    listeners = data.olive_2025_iem_listeners()
    mean = data.ListenerSettings(0, "all", *(np.mean([getattr(each, field) for each in listeners])
                                             for field in ("bass_db", "treble_db", "presence_db")))
    dfs_gap = data.over_ear_5128_df(OUTPUT_GRID_HZ) - data.iem_5128_df(OUTPUT_GRID_HZ)
    # The two DFs' gap zigzags by 2 dB past 8 kHz, so it's smoothed like the over-ear target.
    target = smoothed(dfs_gap + listener_curve(mean, OUTPUT_GRID_HZ), OUTPUT_GRID_HZ, TARGET_SMOOTHING_OCTAVES)
    return level_at_1khz(target, OUTPUT_GRID_HZ)


def write_curve(path, curve, note):
    lines = [f"* {note}"] + [f"{frequency:.2f}, {value:.3f}" for frequency, value in zip(OUTPUT_GRID_HZ, curve)]
    path.write_text("\n".join(lines) + "\n")


def todays_bounds(kind):
    upper, lower = baselines.headphones_com_bounds(kind)
    upper = data.on_grid(data.GRID_HZ, upper, OUTPUT_GRID_HZ)
    lower = data.on_grid(data.GRID_HZ, lower, OUTPUT_GRID_HZ)
    middle_at_1khz = np.interp(np.log(1000), np.log(OUTPUT_GRID_HZ), (upper + lower) / 2)
    return upper - middle_at_1khz, lower - middle_at_1khz


def plot(curves, fitted):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    figure, axes = plt.subplots(3, 1, figsize=(10, 12), sharex=True)
    for axis, kind in zip(axes[:2], ("over-ear", "iem")):
        target, upper, lower = curves[kind]
        old_upper, old_lower = todays_bounds(kind)
        axis.fill_between(OUTPUT_GRID_HZ, old_lower, old_upper, color="0.85", label="Today's bounds (Headphones.com)")
        axis.plot(OUTPUT_GRID_HZ, (old_upper + old_lower) / 2, color="0.5", linestyle="--", label="Today's target (middle)")
        axis.plot(OUTPUT_GRID_HZ, upper, color="tab:blue", linewidth=1)
        axis.plot(OUTPUT_GRID_HZ, lower, color="tab:blue", linewidth=1, label="New bounds (80% of listeners, or a miss under 3 points)")
        axis.plot(OUTPUT_GRID_HZ, target, color="tab:orange", linewidth=2, label="New target")
        axis.set_title(f"{kind}, 5128 with the database's DF off, 0 dB at 1 kHz")
        axis.set_ylabel("dB")
        axis.grid(True, which="both", alpha=0.3)
        axis.legend(loc="lower left", fontsize=8)
    axes[2].plot(data.GRID_HZ, fitted.weights(), color="tab:green")
    axes[2].set_title("How much a miss costs at each frequency (1 is average)")
    axes[2].grid(True, which="both", alpha=0.3)
    axes[2].set_xscale("log")
    axes[2].set_xlabel("Hz")
    figure.tight_layout()
    figure.savefig(OUT / "compare.png", dpi=110)


def main():
    OUT.mkdir(exist_ok=True)
    rated = data.harman_2018_rated() + data.senselab_rated()
    fitted, *over_ear = over_ear_curves(rated)
    iem = iem_target()
    curves = {"over-ear": tuple(over_ear), "iem": (iem, *bounds_around(iem, iem, fitted, OUTPUT_GRID_HZ))}
    for kind, (target, upper, lower) in curves.items():
        write_curve(OUT / f"{kind}_target.txt", target, f"20kHz {kind} preference target. DF-compensated.")
        for side, bound in (("upper", upper), ("lower", lower)):
            note = f"20kHz {NAMES[kind]} preference bounds, {side}. On a B&K 5128 with Headphones.com's {DFS[kind]} off. Made by tools/preference-fit."
            write_curve(data.REPO / "fixtures" / "data" / f"{FIXTURE_PREFIXES[kind]}bound_{side}.txt", bound, note)
    weights = ["* How much a miss costs at each frequency, 1 on average."]
    weights += [f"{frequency:g}, {weight:.3f}" for frequency, weight in zip(data.GRID_HZ, fitted.weights())]
    (OUT / "weights.txt").write_text("\n".join(weights) + "\n")
    plot(curves, fitted)

    print("ideal against Harman 2018, dB:", dict(zip(data.GRID_HZ.tolist(), np.round(fitted.ideal(), 1).tolist())))
    print("weights:", dict(zip(data.GRID_HZ.tolist(), np.round(fitted.weights(), 2).tolist())))
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

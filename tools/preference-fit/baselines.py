"""The scores the new model has to beat, on the same rated curves."""

import numpy as np

from data import GRID_HZ, REPO, harman_2018_on_5128, read_curve_file, on_grid

FIXTURES = REPO / "fixtures" / "data"
# The edge of the bounds sits this far from the middle, in dB, at the least.
JUST_NOTICEABLE_DB = 1.0
VOLUME_STEPS = 50


def headphones_com_bounds(kind="over-ear"):
    prefix = "" if kind == "over-ear" else "iem_"
    upper = on_grid(*read_curve_file(FIXTURES / f"{prefix}bound_upper.txt"))
    lower = on_grid(*read_curve_file(FIXTURES / f"{prefix}bound_lower.txt"))
    return upper, lower


def in_database_frame(curve):
    """A rated curve as the database would show it: on a 5128 with its DF off."""
    return harman_2018_on_5128() + curve.error_db


def todays_distance(values, upper, lower, trusted):
    """web/src/lib/soundPercentile.ts distanceFromMiddle, without its ear-shift averaging."""
    middle = (upper + lower) / 2
    half_width = np.maximum(JUST_NOTICEABLE_DB, np.abs(upper - lower) / 2)
    gap = (middle - values)[trusted]
    half_width = half_width[trusted]

    def shift_with(closeness):
        precision = closeness / half_width ** 2
        return np.sum(precision * gap) / np.sum(precision)

    shift = shift_with(np.ones(len(gap)))
    for _ in range(VOLUME_STEPS):
        shift = shift_with(1 / (1 + ((gap - shift) / half_width) ** 2 / 2))
    return np.mean(np.log(1 + ((gap - shift) / half_width) ** 2 / 2))


def harman_predicted_preference(error_db, trusted):
    """Olive, Welti and Khonsaripour's 2018 over-ear model, over 50 Hz to 10 kHz."""
    in_range = (GRID_HZ >= 50) & (GRID_HZ <= 10000) & trusted
    error = error_db[in_range]
    slope = np.polyfit(np.log(GRID_HZ[in_range]), error, 1)[0]
    return 114.49 - 12.62 * np.std(error) - 15.52 * abs(slope)


def olive_iem_predicted_preference(error_db, trusted):
    """Olive, Welti and Khonsaripour's 2017 in-ear model (Part 2, Eq. 4): SD and slope against
    ln Hz from 20 Hz, and mean absolute error from 40 Hz, up to 10 kHz."""
    band = trusted & (GRID_HZ >= 20)
    error_band = trusted & (GRID_HZ >= 40)
    slope = np.polyfit(np.log(GRID_HZ[band]), error_db[band], 1)[0]
    return 68.685 - 3.238 * np.std(error_db[band], ddof=1) - 4.473 * abs(slope) - 2.658 * np.mean(np.abs(error_db[error_band]))

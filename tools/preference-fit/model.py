"""A preference model with a weight and an ideal level per frequency, fit to listener ratings.

A curve's predicted rating is its group's best rating minus a scale times its distance from the
ideal: the weighted RMS of (error - ideal - level), with the level that makes it smallest. That's
Harman's SD term, with a weight per frequency instead of one flat weight, and with the ideal
fit from the ratings instead of fixed at Harman's target.
"""

from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass

import numpy as np
from scipy.optimize import least_squares

from data import GRID_HZ

LOG_GRID = np.log(GRID_HZ)
IDEAL_KNOTS_HZ = np.array([31.5, 63, 125, 250, 500, 1000, 2000, 3150, 5000, 8000, 12500, 20000])
WEIGHT_KNOTS_HZ = np.array([31.5, 100, 315, 1000, 3150, 6300, 10000, 20000])
ANCHOR_KNOT = int(np.flatnonzero(IDEAL_KNOTS_HZ == 1000)[0])
# Past 10 kHz the fitted weights are near zero, so the ratings can't place the ideal there, and it
# stays at Harman's. Holding the deep bass there too, since Harman's model leaves out below 50 Hz,
# bent the mids by up to 2.2 dB and cut held-out r from 0.81 and 0.87 to 0.75 and 0.81.
UNRATED_ABOVE_HZ = 10000
# Keeps a weight between 1/150 and 150 times the typical one, so a fit can't run off to infinity.
LOG_WEIGHT_LIMIT = 5.0
ROBUST_LEVEL_STEPS = 20
FROZEN = 1e-9
# Below this, Harman's model doesn't look and an over-ear's seal varies most. The best-rated group
# in Harman's test rolls off here, and the ones matched to products are mostly open-backs, so the
# ratings tie good sound to missing deep bass. The bounds reach up to Harman's level here too.
DEEP_BASS_BELOW_HZ = 50


def knots_to_grid(knots_hz, values):
    return np.interp(LOG_GRID, np.log(knots_hz), values)


@dataclass
class Model:
    ideal_knots: np.ndarray  # dB against Harman 2018
    log_weight_knots: np.ndarray
    best_by_group: dict
    scale_by_dataset: dict
    robust_db: float | None = None
    # When set, the ideal on the grid, in place of the knots.
    fixed_ideal: np.ndarray | None = None

    def ideal(self):
        if self.fixed_ideal is not None:
            return self.fixed_ideal
        # Volume is free, so only the ideal's shape counts. It's held at Harman's level at 1 kHz.
        return knots_to_grid(IDEAL_KNOTS_HZ, self.ideal_knots - self.ideal_knots[ANCHOR_KNOT])

    def weights(self):
        weights = np.exp(knots_to_grid(WEIGHT_KNOTS_HZ, self.log_weight_knots))
        return weights / weights.mean()

    def distances(self, errors_db, trusted):
        """Each row's distance from the ideal. Rows are curves, columns the grid."""
        weights = self.weights() * trusted
        weight_sums = weights.sum(axis=1, keepdims=True)
        miss = errors_db - self.ideal()
        level = np.sum(weights * miss, axis=1, keepdims=True) / weight_sums
        if self.robust_db is None:
            return np.sqrt(np.sum(weights * (miss - level) ** 2, axis=1) / weight_sums[:, 0])
        # Like the app's score: about the square near the ideal, growing slowly far from it.
        for _ in range(ROBUST_LEVEL_STEPS):
            closeness = weights / (1 + ((miss - level) / self.robust_db) ** 2 / 2)
            level = np.sum(closeness * miss, axis=1, keepdims=True) / closeness.sum(axis=1, keepdims=True)
        return np.sum(weights * np.log(1 + ((miss - level) / self.robust_db) ** 2 / 2), axis=1) / weight_sums[:, 0]

    def distance(self, error_db, trusted):
        return self.distances(error_db[None, :], trusted[None, :])[0]

    def predict_all(self, curves):
        best = np.array([self.best_by_group[curve.group] for curve in curves])
        scale = np.array([self.scale_by_dataset[curve.dataset] for curve in curves])
        errors = np.array([curve.error_db for curve in curves])
        trusted = np.array([curve.trusted for curve in curves])
        return best - scale * self.distances(errors, trusted)

    def predict(self, curve):
        return self.predict_all([curve])[0]


@dataclass
class Settings:
    # How hard the ideal is pulled toward Harman 2018, per dB at each knot. Held out, 0.15 to 1
    # predict about as well, and 1 moves the ideal least from Harman's.
    ideal_pull: float = 1.0
    # How hard it's held at Harman's where the ratings can't place it.
    unrated_ideal_pull: float = 5.0
    # How hard neighboring knots are pulled toward a straight line, for the ideal and the weights.
    ideal_smoothness: float = 1.0
    weight_smoothness: float = 4.0
    # How hard each weight is pulled toward the average, per unit of log weight.
    weight_pull: float = 1.0
    # A miss this many dB from the ideal costs ln(1.5), and past it each doubling adds about 1.4.
    # None costs misses by their square, as Harman's model does.
    robust_db: float | None = 2.0


def fit(curves, settings=Settings(), start=None, fixed_ideal=None):
    """Fits the model to `curves`. With `fixed_ideal`, only the weights and the rating scales are fit."""
    groups = sorted({curve.group for curve in curves})
    datasets = sorted({curve.dataset for curve in curves})
    ideal_count, weight_count = len(IDEAL_KNOTS_HZ), len(WEIGHT_KNOTS_HZ)

    def unpack(parameters):
        ideal = parameters[:ideal_count]
        log_weights = parameters[ideal_count:ideal_count + weight_count]
        rest = parameters[ideal_count + weight_count:]
        best = dict(zip(groups, rest[:len(groups)]))
        scale = dict(zip(datasets, rest[len(groups):]))
        return Model(ideal, log_weights, best, scale, settings.robust_db, fixed_ideal)

    errors = np.array([curve.error_db for curve in curves])
    trusted = np.array([curve.trusted for curve in curves])
    ratings = np.array([curve.rating for curve in curves])
    standard_errors = np.array([curve.standard_error for curve in curves])
    group_index = np.array([groups.index(curve.group) for curve in curves])
    dataset_index = np.array([datasets.index(curve.dataset) for curve in curves])

    def residuals(parameters):
        model = unpack(parameters)
        best = parameters[ideal_count + weight_count:][:len(groups)][group_index]
        scale = parameters[ideal_count + weight_count + len(groups):][dataset_index]
        misses = (ratings - (best - scale * model.distances(errors, trusted))) / standard_errors
        anchored = model.ideal_knots - model.ideal_knots[ANCHOR_KNOT]
        pull = np.where(IDEAL_KNOTS_HZ > UNRATED_ABOVE_HZ, settings.unrated_ideal_pull, settings.ideal_pull) * anchored
        ideal_bend = settings.ideal_smoothness * np.diff(anchored, 2)
        weight_bend = settings.weight_smoothness * np.diff(model.log_weight_knots, 2)
        weight_pull = settings.weight_pull * (model.log_weight_knots - model.log_weight_knots.mean())
        return np.concatenate([misses, pull, ideal_bend, weight_bend, weight_pull])

    if start is None:
        best = [max(curve.rating for curve in curves if curve.group == group) for group in groups]
        start = np.concatenate([np.zeros(ideal_count), np.zeros(weight_count), best, np.full(len(datasets), 10.0)])
    lower = np.full(len(start), -np.inf)
    upper = np.full(len(start), np.inf)
    lower[ideal_count:ideal_count + weight_count] = -LOG_WEIGHT_LIMIT
    upper[ideal_count:ideal_count + weight_count] = LOG_WEIGHT_LIMIT
    if fixed_ideal is not None:
        # The knots go unused. A fit needs some room, so they get a sliver around 0.
        start[:ideal_count] = 0.0
        lower[:ideal_count], upper[:ideal_count] = -FROZEN, FROZEN
    result = least_squares(residuals, np.clip(start, lower, upper), bounds=(lower, upper), method="trf")
    return unpack(result.x), result.x


def study_ideals(curves, settings=Settings()):
    """Each study's ideal, fit on its own ratings. Each study alone has 30 to 42 curves, too few to
    fit a model to score with: held out, scoring with the band between these cut r to 0.4. They
    only say where the studies disagree."""
    studies = sorted({curve.dataset for curve in curves})
    return {study: fit([curve for curve in curves if curve.dataset == study], settings)[0].ideal() for study in studies}


def disagreement_band(joint_ideal, ideals):
    """The range the joint ideal and each study's own span at each frequency, reaching up to
    Harman's level in the deep bass."""
    stacked = np.array([joint_ideal, *ideals.values()])
    low, high = stacked.min(axis=0), stacked.max(axis=0)
    deep = GRID_HZ < DEEP_BASS_BELOW_HZ
    low[deep] = np.minimum(low[deep], 0.0)
    high[deep] = np.maximum(high[deep], 0.0)
    return low, high


def predict_held_out(curves, index, settings, fitter):
    model, _ = fitter(curves[:index] + curves[index + 1:], settings)
    return model.predict(curves[index])


def leave_one_out(curves, settings=Settings(), fitter=fit):
    """Each curve's rating predicted by a model fit without it. Every fit starts from the same
    neutral point: starting from a fit that saw the held-out curve made these look far better."""
    with ProcessPoolExecutor() as pool:
        jobs = [pool.submit(predict_held_out, curves, index, settings, fitter) for index in range(len(curves))]
        return np.array([job.result() for job in jobs])

"""Held-out accuracy: each rated product's rating predicted by a model fit without it, against
today's score and Harman's model on the same curves. Also the app's own score with the new bounds,
built again in each fold without the curve it scores. Then the in-ears Olive rated in 2017, scored
with the over-ear fit, which never sees them, against Olive's in-ear model fit on them.

    python3 held_out.py
"""

from concurrent.futures import ProcessPoolExecutor

import numpy as np

import baselines
import build
import data
import model

PRODUCT_DATASETS = ("harman-2018", "senselab")


def is_product(curve):
    return not curve.name.startswith(("Target", "Low anchor"))


def correlation_by_dataset(curves, scores):
    results = {}
    for dataset in PRODUCT_DATASETS:
        rows = [index for index, curve in enumerate(curves) if curve.dataset == dataset and is_product(curve)]
        results[dataset] = np.corrcoef([curves[index].rating for index in rows], np.asarray(scores)[rows])[0, 1]
    return results


def app_score_with_new_bounds(curves, index):
    """The app's score of curve `index`, with over-ear bounds built without it."""
    _, _, upper, lower = build.over_ear_curves(curves[:index] + curves[index + 1:])
    curve = curves[index]
    upper, lower = (data.on_grid(build.OUTPUT_GRID_HZ, bound) for bound in (upper, lower))
    return -baselines.todays_distance(baselines.in_database_frame(curve), upper, lower, curve.trusted)


def held_out_app_scores(curves):
    with ProcessPoolExecutor() as pool:
        jobs = [pool.submit(app_score_with_new_bounds, curves, index) for index in range(len(curves))]
        return [job.result() for job in jobs]


def within_test_correlation(curves, scores):
    """r over products, each rating and score taken against the mean of its own listening test."""
    scores = np.asarray(scores, dtype=float)
    ratings = np.array([curve.rating for curve in curves])
    groups = np.array([curve.group for curve in curves])
    centered_ratings = ratings - np.array([ratings[groups == group].mean() for group in groups])
    centered_scores = scores - np.array([scores[groups == group].mean() for group in groups])
    products = [index for index, curve in enumerate(curves) if curve.name.startswith("HP")]
    return np.corrcoef(centered_ratings[products], centered_scores[products])[0, 1]


def in_ears(over_ear_model):
    curves = data.olive_2017_iem_rated()
    errors = np.array([np.nan_to_num(curve.error_db) for curve in curves])
    trusted = np.array([curve.trusted for curve in curves])

    def app_score(upper, lower):
        # Errors here are against Harman's in-ear target, so only the bounds' widths carry over.
        half_width = (upper - lower) / 2
        return [-baselines.todays_distance(error, half_width, -half_width, known) for error, known in zip(errors, trusted)]

    target = build.iem_target()
    new_upper, new_lower = (data.on_grid(build.OUTPUT_GRID_HZ, bound) for bound in build.bounds_around(target, target, over_ear_model, build.OUTPUT_GRID_HZ))
    rows = {
        "today's score, Headphones.com widths": app_score(*baselines.headphones_com_bounds("iem")),
        "today's score, 20kHz widths": app_score(new_upper, new_lower),
        "Olive's in-ear model (fit on this data)": [baselines.olive_iem_predicted_preference(error, known) for error, known in zip(errors, trusted)],
        "new model, fit only on over-ears": -over_ear_model.distances(errors, trusted),
    }
    print(f"\n{'in-ears, Olive 2017':40s} {'r':>9s}")
    for label, scores in rows.items():
        print(f"{label:40s} {within_test_correlation(curves, scores):9.3f}")


def main():
    curves = data.harman_2018_rated() + data.senselab_rated()
    upper, lower = baselines.headphones_com_bounds("over-ear")
    rows = {
        "today's score, Headphones.com bounds": [-baselines.todays_distance(baselines.in_database_frame(curve), upper, lower, curve.trusted) for curve in curves],
        "Harman's model (fit on Harman's data)": [baselines.harman_predicted_preference(curve.error_db, curve.trusted) for curve in curves],
        "new model, held out": model.leave_one_out(curves),
        "today's score, 20kHz bounds, held out": held_out_app_scores(curves),
    }
    print(f"{'':40s} {'Harman r':>9s} {'SenseLab r':>11s}")
    for label, scores in rows.items():
        result = correlation_by_dataset(curves, scores)
        print(f"{label:40s} {result['harman-2018']:9.3f} {result['senselab']:11.3f}")
    in_ears(model.fit(curves)[0])


if __name__ == "__main__":
    main()

"""Held-out accuracy: each rated product's rating predicted by a model fit without it, against
today's score and Harman's model on the same curves. Also the app's own score with the new bounds,
built again in each fold without the curve it scores.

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


def main():
    curves = data.harman_2018_rated() + data.senselab_rated()
    upper, lower = baselines.headphones_com_bounds("over-ear")
    rows = {
        "today's score": [-baselines.todays_distance(baselines.in_database_frame(curve), upper, lower, curve.trusted) for curve in curves],
        "Harman's model (fit on Harman's data)": [baselines.harman_predicted_preference(curve.error_db, curve.trusted) for curve in curves],
        "new model, held out": model.leave_one_out(curves),
        "app's score with new bounds, held out": held_out_app_scores(curves),
    }
    print(f"{'':40s} {'Harman r':>9s} {'SenseLab r':>11s}")
    for label, scores in rows.items():
        result = correlation_by_dataset(curves, scores)
        print(f"{label:40s} {result['harman-2018']:9.3f} {result['senselab']:11.3f}")


if __name__ == "__main__":
    main()

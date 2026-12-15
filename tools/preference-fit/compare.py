"""Ranks every product in the database by today's score and by the new model, and lists who moves.

    node dump-averages.mjs && python compare.py

Each product is the curve the app scores, its average averaged over how ears move peaks, put into
SenseLab's 1/3-octave bands, since that's what the model was fit on.
"""

import dataclasses
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.stats import spearmanr

import baselines
import build
import data
import model

AVERAGES = Path(__file__).resolve().parent / "data" / "averages.json"
SHOWN = 12
KINDS = {"over_ear": "over-ear", "iem": "iem"}
# Below this, a band has too few points of the product's curve to average.
FEWEST_BAND_POINTS = 1
# The over-ears in Harman's 2018 test that the database has, as it names them. The paper lists the
# models but not which code is which. The K845BT, PM-1 and MDR-100ABN aren't in the database.
HARMAN_2018_MODELS = [
    "Akg K712", "Akg K812", "Akg N90Q", "Akg Y50BT", "Audeze LCD-4", "AudioQuest NightOwl", "Beats Solo2",
    "Beyerdynamic DT 990 Pro", "Bose QuietComfort 35", "Dan Clark Audio Ether Flow", "Focal Utopia (2016)",
    "Grado SR325e", "Hifiman HE400S", "JBL E55BT", "JBL Everest 710", "JBL Everest Elite 750NC", "JBL T450BT",
    "Meze 99 Classics", "Oppo PM-3", "Philips Fidelio X1", "Pioneer SE-Master1", "Sennheiser HD 25",
    "Sennheiser HD650", "Sennheiser HD800S", "Shure SRH1540", "Shure SRH840", "Sony MDR-1000X", "Sony MDR-7506",
]
# A code and a product match when their curves agree within this, in dB RMS from 50 Hz to 10 kHz with
# volume free. The matches this keeps include both pairs Headphones.com named: HP19 is the SRH840
# and HP25 the Fidelio X1.
SURE_MATCH_DB = 2.0
MATCH_FROM_HZ, MATCH_TO_HZ = 50, 10000


def band_means(frequencies_hz, values):
    """Each 1/3-octave band of the grid, averaged in dB."""
    edges_low = data.GRID_HZ / 2 ** (1 / 6)
    edges_high = data.GRID_HZ * 2 ** (1 / 6)
    known = ~np.isnan(values)
    means = np.full(len(data.GRID_HZ), np.nan)
    for index, (low, high) in enumerate(zip(edges_low, edges_high)):
        inside = known & (frequencies_hz >= low) & (frequencies_hz < high)
        if inside.sum() >= FEWEST_BAND_POINTS:
            means[index] = values[inside].mean()
    return means


def ranks(values):
    """1 for the smallest. Ties don't matter at this many products."""
    order = np.argsort(values)
    ranked = np.empty(len(values))
    ranked[order] = np.arange(1, len(values) + 1)
    return ranked


def percentiles(values):
    return np.floor(100 * (1 - ranks(values) / len(values))).astype(int)


def harman_products(products, frequencies):
    """Harman's rated codes matched to database products by curve, one to one. Returns
    (code, product) pairs for the sure matches."""
    by_name = {product["name"]: product for product in products}
    names = [name for name in HARMAN_2018_MODELS if name in by_name]
    codes = [curve for curve in data.harman_2018_rated() if curve.name.startswith("HP")]
    in_range = (data.GRID_HZ >= MATCH_FROM_HZ) & (data.GRID_HZ <= MATCH_TO_HZ)
    against_harman = {name: band_means(frequencies, curve_values(by_name[name], "average")) - data.harman_2018_on_5128() for name in names}

    def gap(code, name):
        difference = (code.error_db - against_harman[name])[in_range]
        return np.sqrt(np.mean((difference - difference.mean()) ** 2))

    gaps = np.array([[gap(code, name) for name in names] for code in codes])
    rows, columns = linear_sum_assignment(gaps)
    return [(codes[row], by_name[names[column]]) for row, column in zip(rows, columns) if gaps[row, column] < SURE_MATCH_DB]


def curve_values(product, key):
    return np.array([np.nan if value is None else value for value in product[key]], dtype=float)


def distances_from(scorer, products, frequencies, reference, key):
    """Each product's distance under `scorer`, its curve taken as error against `reference`."""
    errors = np.array([band_means(frequencies, curve_values(product, key)) - reference for product in products])
    known = ~np.isnan(errors)
    return scorer.distances(np.where(known, errors, 0.0), known)


def check_against_harman_ratings(products, frequencies, fitted):
    """How well each score, run on the database's own measurements, ranks the products Harman's
    listeners rated. Harman's model and the new one see the curve as measured, like the curves
    they were fit on, and today's score as most ears hear it, like the app."""
    pairs = harman_products(products, frequencies)
    ratings = [code.rating for code, _ in pairs]
    matched = [product for _, product in pairs]
    harman_base = data.harman_2018_on_5128()
    new = -distances_from(fitted, matched, frequencies, harman_base, "average")
    today = [-product["today"] for product in matched]
    harman = [baselines.harman_predicted_preference(band_means(frequencies, curve_values(product, "average")) - harman_base, np.ones(len(data.GRID_HZ), dtype=bool)) for product in matched]
    print(f"  Against Harman's 2018 ratings, on the database's measurements of the {len(pairs)} products matched to their codes (Spearman):")
    for label, scores in (("today's score", today), ("Harman's model", harman), ("new model", new)):
        print(f"    {label:15s} {spearmanr(scores, ratings)[0]:.3f}")


def main():
    if not AVERAGES.exists():
        sys.exit(f"{AVERAGES} is missing. Run dump-averages.mjs with the dev server up first.")
    dumped = json.loads(AVERAGES.read_text())
    frequencies = np.array(dumped["frequencies"])
    fitted, _ = model.fit(data.harman_2018_rated() + data.senselab_rated())
    # The model's ideal is against Harman's target, so over-ears are scored against that. IEMs have
    # their own target, so they're scored against it with the over-ear weights.
    references = {"over-ear": data.harman_2018_on_5128(), "iem": data.on_grid(build.OUTPUT_GRID_HZ, build.iem_target())}
    scorers = {"over-ear": fitted, "iem": dataclasses.replace(fitted, fixed_ideal=np.zeros(len(data.GRID_HZ)))}

    for kind, label in KINDS.items():
        products = [product for product in dumped["products"] if product["kind"] == kind]
        kept = [product for product in products if np.sum(~np.isnan(band_means(frequencies, curve_values(product, "heard")))) >= len(data.GRID_HZ) // 2]
        new = distances_from(scorers[label], kept, frequencies, references[label], "heard")
        today = np.array([product["today"] for product in kept])
        new_percentile, today_percentile = percentiles(new), percentiles(today)
        agreement = np.corrcoef(ranks(new), ranks(today))[0, 1]
        print(f"\n{label}: {len(kept)} products. Rank agreement with today's score (Spearman) {agreement:.3f}")

        def show(title, order):
            print(f"  {title}")
            for index in order[:SHOWN]:
                product = kept[index]
                print(f"    new {new_percentile[index]:3d}  today {today_percentile[index]:3d}  {product['name']} ({product['measurements']} measured)")

        well_measured = [index for index, product in enumerate(kept) if product["measurements"] >= 3]
        show("Best by the new model, of products measured 3+ times:", sorted(well_measured, key=lambda index: new[index]))
        moves = new_percentile - today_percentile
        show("Moved up most:", sorted(well_measured, key=lambda index: -moves[index]))
        show("Moved down most:", sorted(well_measured, key=lambda index: moves[index]))
        if kind == "over_ear":
            check_against_harman_ratings(products, frequencies, fitted)


if __name__ == "__main__":
    main()

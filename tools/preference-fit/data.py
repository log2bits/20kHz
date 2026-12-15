"""Loads the listener-rated curves and the 5128 diffuse fields onto one 1/3-octave grid.

Every rated curve comes back as its error against Harman's 2018 over-ear target, so Harman's
ratings (GRAS 45CA) and SenseLab's (B&K 5128) can share one fit. See README.md.
"""

import csv
import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[2]
RESEARCH = REPO / "docs" / "preference-research"
SENSELAB = RESEARCH / "senselab-2023"
HARMAN_2018 = RESEARCH / "olive_ae"
OLIVE_2017_IEM = RESEARCH / "olive_ie2017"
COMPENSATION = REPO / "crates" / "eq-core" / "assets" / "compensation"

# SenseLab's graphic EQ bands, 31 Hz to 20 kHz. Their 25 kHz band is past what anyone rated.
GRID_HZ = np.array([31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250,
                    1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000])
HARMAN_TABLE_HZ = np.array([20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 4000,
                            5000, 6000, 7000, 8000, 10000, 12000, 15000, 20000], dtype=float)
# Harman's virtual headphones matched the real ones within 1 dB only up to 12 kHz, and above that
# listeners heard the replicator, not the headphone. Their model stops at 10 kHz, and so does trust.
HARMAN_TRUSTED_UP_TO_HZ = 10000
# Each 2018 test had its own hidden Harman target and low anchor, rated by the same listeners.
HARMAN_TARGET_BY_TEST = {1: 69.4, 2: 71.2, 3: 67.3, 4: 63.5, 5: 64.7}
HARMAN_ANCHOR_BY_TEST = {1: 20.2, 2: 20.5, 3: 20.1, 4: 17.2, 5: 17.1}
# A 95% interval's half-width is about two standard errors.
CI_TO_STANDARD_ERROR = 1 / 1.96


@dataclass
class RatedCurve:
    name: str
    dataset: str
    group: str  # curves rated against each other in one session
    error_db: np.ndarray  # on GRID_HZ, against Harman 2018
    trusted: np.ndarray  # bool per grid point
    rating: float
    standard_error: float


def on_grid(frequencies_hz, values_db, grid_hz=GRID_HZ):
    return np.interp(np.log(grid_hz), np.log(frequencies_hz), values_db)


def read_curve_file(path):
    frequencies, values = [], []
    for line in Path(path).read_text().splitlines():
        fields = line.replace(",", " ").replace("\t", " ").split()
        if len(fields) < 2:
            continue
        try:
            frequencies.append(float(fields[0]))
            values.append(float(fields[1]))
        except ValueError:
            continue
    return np.array(frequencies), np.array(values)


def diffuse_field(file_name, grid_hz=GRID_HZ):
    return on_grid(*read_curve_file(COMPENSATION / file_name), grid_hz)


def over_ear_5128_df(grid_hz=GRID_HZ):
    """The DF the database takes off 5128 headphones. Olive's 2025 IEM study used this one too."""
    return diffuse_field("headphones_com_5128.txt", grid_hz)


def iem_5128_df(grid_hz=GRID_HZ):
    """The DF the database takes off 5128 IEMs."""
    return diffuse_field("headphones_com_iem_5128.txt", grid_hz)


def senselab_curves():
    """SenseLab's 32 stimuli as 5128 eardrum responses, each scaled to a 0 dB peak, by name."""
    rows = list(csv.reader((SENSELAB / "MagnitudeFrequencyResponses.csv").open(), delimiter=";"))
    band_hz = np.array([float(value) for value in rows[0][1:]])
    curves = {}
    for row in rows[1:]:
        values = np.array([float(value) for value in row[1:]])
        if row[0].startswith("HP6"):
            # HP6 and its two variants read +17.3 at 20 kHz where every band past 16 kHz reads -17.3.
            values[band_hz == 20000] = -17.3
        curves[row[0]] = on_grid(band_hz, values)
    # The ratings file spells this one AvgAllmeas.
    curves["AvgAllmeas"] = curves.pop("AVGAllMeas")
    return curves


def senselab_ratings():
    """Each listener's mean rating of each curve, over programs and repeats."""
    sums = {}
    with (SENSELAB / "PreferenceRatings.csv").open() as file:
        for row in csv.DictReader(file, delimiter=";"):
            key = (row["AssessorID"], row["HeadphoneCurve"])
            total, count = sums.get(key, (0.0, 0))
            sums[key] = (total + float(row["Rating"]), count + 1)
    return {key: total / count for key, (total, count) in sums.items()}


def senselab_rated():
    """SenseLab's curves as the database would show them, against Harman 2018 on the 5128."""
    curves = senselab_curves()
    harman = harman_2018_on_5128()
    per_listener = senselab_ratings()
    rated = []
    for name, curve in curves.items():
        listener_means = np.array([rating for (_, curve_name), rating in per_listener.items() if curve_name == name])
        rated.append(RatedCurve(
            name=name,
            dataset="senselab",
            group="senselab",
            error_db=curve - over_ear_5128_df() - harman,
            trusted=np.ones(len(GRID_HZ), dtype=bool),
            rating=float(listener_means.mean()),
            standard_error=float(listener_means.std(ddof=1) / np.sqrt(len(listener_means))),
        ))
    return rated


def markdown_rows(path):
    return markdown_rows_from_text(Path(path).read_text())


def table_number(cell):
    """Reads a digitized value. Parentheses mark guesses and an empty cell a value nobody could read."""
    cell = cell.strip("() ")
    return float(cell) if cell else np.nan


def harman_2018_rated():
    errors = {}
    for row in markdown_rows(HARMAN_2018 / "table_errors.md"):
        if re.fullmatch(r"HP\d+|LA", row[0]):
            errors[row[0]] = np.array([table_number(cell) for cell in row[1:]])

    rated = []
    trusted = GRID_HZ <= HARMAN_TRUSTED_UP_TO_HZ
    for row in markdown_rows(HARMAN_2018 / "table_ratings.md"):
        code = row[0]
        if not re.fullmatch(r"HP\d+", code) or code not in errors:
            continue
        test = int(row[1])
        error = errors[code]
        known = ~np.isnan(error)
        rated.append(RatedCurve(
            name=code,
            dataset="harman-2018",
            group=f"harman-2018-test-{test}",
            error_db=on_grid(HARMAN_TABLE_HZ[known], error[known]),
            trusted=trusted,
            rating=float(row[2]),
            standard_error=float(row[3]) * CI_TO_STANDARD_ERROR,
        ))

    for test, rating in HARMAN_TARGET_BY_TEST.items():
        rated.append(RatedCurve(
            name=f"Target (test {test})",
            dataset="harman-2018",
            group=f"harman-2018-test-{test}",
            error_db=np.zeros(len(GRID_HZ)),
            trusted=trusted,
            rating=rating,
            standard_error=1.4 * CI_TO_STANDARD_ERROR,
        ))
    anchor = errors["LA"]
    known = ~np.isnan(anchor)
    for test, rating in HARMAN_ANCHOR_BY_TEST.items():
        rated.append(RatedCurve(
            name=f"Low anchor (test {test})",
            dataset="harman-2018",
            group=f"harman-2018-test-{test}",
            error_db=on_grid(HARMAN_TABLE_HZ[known], anchor[known]),
            trusted=trusted,
            rating=rating,
            standard_error=1.4 * CI_TO_STANDARD_ERROR,
        ))
    return rated


def olive_2017_iem_rated():
    """Olive, Welti and Khonsaripour's 2017 in-ear test: 29 in-ears, each test's hidden target and
    low anchor, rated in five tests by 71 listeners. Errors are against Harman's 2017 in-ear target
    on a 711 coupler, digitized from the paper and read to 10 kHz, where its plots stop."""
    errors = {}
    for row in markdown_rows(OLIVE_2017_IEM / "table_errors.md"):
        if re.fullmatch(r"HP\d+|LA|Target2?", row[0]):
            errors[row[0]] = np.array([table_number(cell) for cell in row[1:]])
    trusted = GRID_HZ <= HARMAN_TRUSTED_UP_TO_HZ
    rated = []
    for row in markdown_rows(OLIVE_2017_IEM / "table_ratings.md"):
        code = row[0]
        if code not in errors:
            continue
        test = int(row[1])
        error = errors[code]
        known = ~np.isnan(error) & (HARMAN_TABLE_HZ <= HARMAN_TRUSTED_UP_TO_HZ)
        rated.append(RatedCurve(
            name=code if code.startswith("HP") else f"{code} (test {test})",
            dataset="olive-2017-iem",
            group=f"olive-2017-iem-test-{test}",
            error_db=on_grid(HARMAN_TABLE_HZ[known], error[known]),
            trusted=trusted,
            rating=float(row[2]),
            standard_error=float(row[3]) * CI_TO_STANDARD_ERROR,
        ))
    return rated


# Olive and Clark's 2025 version of Harman's 2018 over-ear target on a 5128, from seven headphones
# measured on both rigs (their 5128_7, Fig 2), raw dB SPL, 1/2-octave smoothed, digitized.
OLIVE_CLARK_HZ = HARMAN_TABLE_HZ
OLIVE_CLARK_HARMAN_5128_DB = np.array([82.1, 82.4, 81.9, 81.3, 79.9, 77.9, 77.0, 77.2, 78.5, 79.6, 80.0, 83.0, 85.8,
                                       88.2, 89.0, 88.9, 88.8, 88.2, 87.1, 83.4, 80.7, 78.2, 72.2])


def harman_2018_on_5128(grid_hz=GRID_HZ):
    """Harman's 2018 over-ear target as Harman moved it to the 5128, with the database's DF off.

    SenseLab made their own version for their test, but it sits 2.3 dB under this one at 2 kHz and
    1.5 dB over it in the bass, so SenseLab's curves are taken as measured instead of against it.
    """
    return on_grid(OLIVE_CLARK_HZ, OLIVE_CLARK_HARMAN_5128_DB, grid_hz) - over_ear_5128_df(grid_hz)


@dataclass
class ListenerSettings:
    listener: int
    cluster: str
    bass_db: float
    treble_db: float
    presence_db: float  # the 3 kHz peak


def olive_2025_iem_listeners():
    """Each of the 36 listeners' mean settings in Olive's 2025 IEM study, over their 12 trials.

    Read off Fig 7. Each row of the notes' table holds two listeners.
    """
    notes = (RESEARCH / "olive-2025-5128-and-iem-moa.md").read_text()
    table = notes.split("Per-listener data I digitized")[1].split("###")[0]
    listeners = []
    for row in markdown_rows_from_text(table):
        for start in (0, 5):
            cells = row[start:start + 5]
            if len(cells) == 5 and cells[0].isdigit():
                listeners.append(ListenerSettings(int(cells[0]), cells[1], *(float(cell) for cell in cells[2:])))
    return sorted(listeners, key=lambda settings: settings.listener)


def markdown_rows_from_text(text):
    for line in text.splitlines():
        if line.startswith("|") and not line.startswith("|---"):
            yield [cell.strip() for cell in line.strip("|").split("|")]

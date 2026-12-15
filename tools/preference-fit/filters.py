"""Magnitude responses of the RBJ cookbook biquads, which Olive's 2025 IEM study used."""

import numpy as np

SAMPLE_RATE_HZ = 48000


def magnitude_db(b, a, frequencies_hz):
    z = np.exp(-1j * 2 * np.pi * np.asarray(frequencies_hz) / SAMPLE_RATE_HZ)
    numerator = b[0] + b[1] * z + b[2] * z ** 2
    denominator = a[0] + a[1] * z + a[2] * z ** 2
    return 20 * np.log10(np.abs(numerator / denominator))


def low_shelf_db(frequencies_hz, corner_hz, gain_db, q):
    amplitude = 10 ** (gain_db / 40)
    omega = 2 * np.pi * corner_hz / SAMPLE_RATE_HZ
    alpha = np.sin(omega) / (2 * q)
    cos, root = np.cos(omega), 2 * np.sqrt(amplitude) * alpha
    b = [amplitude * ((amplitude + 1) - (amplitude - 1) * cos + root),
         2 * amplitude * ((amplitude - 1) - (amplitude + 1) * cos),
         amplitude * ((amplitude + 1) - (amplitude - 1) * cos - root)]
    a = [(amplitude + 1) + (amplitude - 1) * cos + root,
         -2 * ((amplitude - 1) + (amplitude + 1) * cos),
         (amplitude + 1) + (amplitude - 1) * cos - root]
    return magnitude_db(b, a, frequencies_hz)


def high_shelf_db(frequencies_hz, corner_hz, gain_db, q):
    amplitude = 10 ** (gain_db / 40)
    omega = 2 * np.pi * corner_hz / SAMPLE_RATE_HZ
    alpha = np.sin(omega) / (2 * q)
    cos, root = np.cos(omega), 2 * np.sqrt(amplitude) * alpha
    b = [amplitude * ((amplitude + 1) + (amplitude - 1) * cos + root),
         -2 * amplitude * ((amplitude - 1) + (amplitude + 1) * cos),
         amplitude * ((amplitude + 1) + (amplitude - 1) * cos - root)]
    a = [(amplitude + 1) - (amplitude - 1) * cos + root,
         2 * ((amplitude - 1) - (amplitude + 1) * cos),
         (amplitude + 1) - (amplitude - 1) * cos - root]
    return magnitude_db(b, a, frequencies_hz)


def peak_db(frequencies_hz, center_hz, gain_db, q):
    amplitude = 10 ** (gain_db / 40)
    omega = 2 * np.pi * center_hz / SAMPLE_RATE_HZ
    alpha = np.sin(omega) / (2 * q)
    cos = np.cos(omega)
    b = [1 + alpha * amplitude, -2 * cos, 1 - alpha * amplitude]
    a = [1 + alpha / amplitude, -2 * cos, 1 - alpha / amplitude]
    return magnitude_db(b, a, frequencies_hz)

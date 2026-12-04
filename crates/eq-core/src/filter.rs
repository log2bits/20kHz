//! RBJ cookbook biquads (the same math Equalizer APO and Web Audio use) and their magnitude.

use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

pub const DEFAULT_SAMPLE_RATE: f64 = 48000.0;
/// Q for shelves and pass filters when a preset leaves it out (Butterworth).
pub const DEFAULT_Q: f64 = std::f64::consts::FRAC_1_SQRT_2;
/// Step for differencing the power terms. Small enough that truncation error is about 1e-10,
/// big enough that rounding error is too.
const TERM_STEP: f64 = 1e-5;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FilterType {
	Peak,
	LowShelf,
	HighShelf,
	LowPass,
	HighPass,
}

impl FilterType {
	/// Equalizer APO's name for the filter type.
	pub fn apo_code(self) -> &'static str {
		match self {
			FilterType::Peak => "PK",
			FilterType::LowShelf => "LSC",
			FilterType::HighShelf => "HSC",
			FilterType::LowPass => "LP",
			FilterType::HighPass => "HP",
		}
	}

	pub fn has_gain(self) -> bool {
		matches!(self, FilterType::Peak | FilterType::LowShelf | FilterType::HighShelf)
	}
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Filter {
	#[serde(rename = "type")]
	pub filter_type: FilterType,
	/// Center or corner frequency in Hz.
	pub frequency: f64,
	/// dB. Ignored by pass filters.
	#[serde(default)]
	pub gain: f64,
	pub q: f64,
}

impl Filter {
	pub fn peak(frequency: f64, gain: f64, q: f64) -> Filter {
		Filter { filter_type: FilterType::Peak, frequency, gain, q }
	}

	pub fn coefficients(&self, sample_rate: f64) -> Coefficients {
		Coefficients::new(self.filter_type, self.frequency, self.gain, self.q, sample_rate)
	}
}

/// Normalized biquad coefficients, `b` over `a`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Coefficients {
	pub b: [f64; 3],
	pub a: [f64; 3],
}

impl Coefficients {
	pub fn new(filter_type: FilterType, frequency: f64, gain: f64, q: f64, sample_rate: f64) -> Coefficients {
		let amplitude = 10f64.powf(gain / 40.0);
		let w0 = 2.0 * PI * frequency / sample_rate;
		let (sin_w0, cos_w0) = w0.sin_cos();
		let alpha = sin_w0 / (2.0 * q);
		let shelf_term = 2.0 * amplitude.sqrt() * alpha;
		let (b, a) = match filter_type {
			FilterType::Peak => (
				[1.0 + alpha * amplitude, -2.0 * cos_w0, 1.0 - alpha * amplitude],
				[1.0 + alpha / amplitude, -2.0 * cos_w0, 1.0 - alpha / amplitude],
			),
			FilterType::LowShelf => {
				let (plus, minus) = (amplitude + 1.0, amplitude - 1.0);
				(
					[
						amplitude * (plus - minus * cos_w0 + shelf_term),
						2.0 * amplitude * (minus - plus * cos_w0),
						amplitude * (plus - minus * cos_w0 - shelf_term),
					],
					[plus + minus * cos_w0 + shelf_term, -2.0 * (minus + plus * cos_w0), plus + minus * cos_w0 - shelf_term],
				)
			}
			FilterType::HighShelf => {
				let (plus, minus) = (amplitude + 1.0, amplitude - 1.0);
				(
					[
						amplitude * (plus + minus * cos_w0 + shelf_term),
						-2.0 * amplitude * (minus + plus * cos_w0),
						amplitude * (plus + minus * cos_w0 - shelf_term),
					],
					[plus - minus * cos_w0 + shelf_term, 2.0 * (minus - plus * cos_w0), plus - minus * cos_w0 - shelf_term],
				)
			}
			FilterType::LowPass => ([(1.0 - cos_w0) / 2.0, 1.0 - cos_w0, (1.0 - cos_w0) / 2.0], [1.0 + alpha, -2.0 * cos_w0, 1.0 - alpha]),
			FilterType::HighPass => {
				([(1.0 + cos_w0) / 2.0, -(1.0 + cos_w0), (1.0 + cos_w0) / 2.0], [1.0 + alpha, -2.0 * cos_w0, 1.0 - alpha])
			}
		};
		let a0 = a[0];
		Coefficients { b: b.map(|x| x / a0), a: a.map(|x| x / a0) }
	}
}

/// sin^2(w/2) at each frequency, precomputed so magnitude needs no trig or complex math.
#[derive(Clone, Debug)]
pub struct FrequencyBasis {
	pub frequencies: Vec<f64>,
	pub sample_rate: f64,
	phi: Vec<f64>,
}

impl FrequencyBasis {
	pub fn new(frequencies: &[f64], sample_rate: f64) -> FrequencyBasis {
		let phi = frequencies.iter().map(|f| (PI * f / sample_rate).sin().powi(2)).collect();
		FrequencyBasis { frequencies: frequencies.to_vec(), sample_rate, phi }
	}

	pub fn len(&self) -> usize {
		self.frequencies.len()
	}

	pub fn is_empty(&self) -> bool {
		self.frequencies.is_empty()
	}

	/// Writes the filter's magnitude in dB at every frequency into `out`. Uses the RBJ
	/// cookbook's form in phi = sin^2(w/2), which stays accurate near DC where the
	/// cos(w) form cancels out.
	pub fn magnitude_db_into(&self, filter_type: FilterType, frequency: f64, gain: f64, q: f64, out: &mut [f64]) {
		let Coefficients { b, a } = Coefficients::new(filter_type, frequency, gain, q, self.sample_rate);
		let numerator = power_terms(b);
		let denominator = power_terms(a);
		for (value, &phi) in out.iter_mut().zip(&self.phi) {
			let num = numerator[0] + phi * (numerator[1] + phi * numerator[2]);
			let den = denominator[0] + phi * (denominator[1] + phi * denominator[2]);
			*value = 10.0 * (num / den).log10();
		}
	}

	/// The derivative of the filter's dB magnitude with respect to log10 frequency, gain in
	/// dB and log10 Q at every point. The power terms are only three
	/// numbers each, so their derivatives come from central differences, and the rest is exact:
	/// d/dx 10 log10(N/D) = 10 / ln 10 * (N'/N - D'/D).
	pub fn magnitude_gradient_into(&self, filter_type: FilterType, [log_frequency, gain, log_q]: [f64; 3], gradient: &mut [Vec<f64>; 3]) {
		let terms = |log_frequency: f64, gain: f64, log_q: f64| {
			let Coefficients { b, a } =
				Coefficients::new(filter_type, 10f64.powf(log_frequency), gain, 10f64.powf(log_q), self.sample_rate);
			(power_terms(b), power_terms(a))
		};
		let (numerator, denominator) = terms(log_frequency, gain, log_q);
		let derivative = |plus: ([f64; 3], [f64; 3]), minus: ([f64; 3], [f64; 3])| {
			let slope = |p: [f64; 3], m: [f64; 3]| [0, 1, 2].map(|k| (p[k] - m[k]) / (2.0 * TERM_STEP));
			(slope(plus.0, minus.0), slope(plus.1, minus.1))
		};
		let slopes = [
			derivative(terms(log_frequency + TERM_STEP, gain, log_q), terms(log_frequency - TERM_STEP, gain, log_q)),
			derivative(terms(log_frequency, gain + TERM_STEP, log_q), terms(log_frequency, gain - TERM_STEP, log_q)),
			derivative(terms(log_frequency, gain, log_q + TERM_STEP), terms(log_frequency, gain, log_q - TERM_STEP)),
		];
		let db_per_ln = 10.0 / std::f64::consts::LN_10;
		let polynomial = |t: &[f64; 3], phi: f64| t[0] + phi * (t[1] + phi * t[2]);
		for (i, &phi) in self.phi.iter().enumerate() {
			let num = polynomial(&numerator, phi);
			let den = polynomial(&denominator, phi);
			for (column, (d_num, d_den)) in gradient.iter_mut().zip(&slopes) {
				column[i] = db_per_ln * (polynomial(d_num, phi) / num - polynomial(d_den, phi) / den);
			}
		}
	}

	pub fn magnitude_db(&self, filter: &Filter) -> Vec<f64> {
		let mut out = vec![0.0; self.len()];
		self.magnitude_db_into(filter.filter_type, filter.frequency, filter.gain, filter.q, &mut out);
		out
	}

	/// Summed magnitude in dB of filters given as (type, frequency, gain, Q). Multiplies the
	/// power ratios and takes one log per point, instead of one per filter per point.
	pub fn chain_db_into(&self, filters: impl Iterator<Item = (FilterType, f64, f64, f64)>, out: &mut [f64]) {
		out.fill(1.0);
		for (filter_type, frequency, gain, q) in filters {
			let Coefficients { b, a } = Coefficients::new(filter_type, frequency, gain, q, self.sample_rate);
			let (numerator, denominator) = (power_terms(b), power_terms(a));
			for (product, &phi) in out.iter_mut().zip(&self.phi) {
				*product *= (numerator[0] + phi * (numerator[1] + phi * numerator[2]))
					/ (denominator[0] + phi * (denominator[1] + phi * denominator[2]));
			}
		}
		for value in out.iter_mut() {
			*value = 10.0 * value.log10();
		}
	}

	/// Summed magnitude of a filter chain, in dB.
	pub fn chain_db(&self, filters: &[Filter]) -> Vec<f64> {
		let mut total = vec![0.0; self.len()];
		self.chain_db_into(filters.iter().map(|f| (f.filter_type, f.frequency, f.gain, f.q)), &mut total);
		total
	}
}

/// |c0 + c1 z^-1 + c2 z^-2|^2 = T0 + T1 phi + T2 phi^2 on the unit circle.
fn power_terms(c: [f64; 3]) -> [f64; 3] {
	let sum = c[0] + c[1] + c[2];
	[sum * sum, -4.0 * (c[0] * c[1] + 4.0 * c[0] * c[2] + c[1] * c[2]), 16.0 * c[0] * c[2]]
}

/// Bandwidth in octaves of an RBJ peaking filter.
pub fn bandwidth_octaves(q: f64) -> f64 {
	2.0 / std::f64::consts::LN_2 * (1.0 / (2.0 * q)).asinh()
}

#[cfg(test)]
mod tests {
	use super::*;

	/// Magnitude from the transfer function with complex math, as a reference.
	fn reference_db(filter: &Filter, frequency: f64) -> f64 {
		let Coefficients { b, a } = filter.coefficients(DEFAULT_SAMPLE_RATE);
		let w = 2.0 * PI * frequency / DEFAULT_SAMPLE_RATE;
		let evaluate = |c: [f64; 3]| {
			let re = c[0] + c[1] * (-w).cos() + c[2] * (-2.0 * w).cos();
			let im = c[1] * (-w).sin() + c[2] * (-2.0 * w).sin();
			(re * re + im * im).sqrt()
		};
		20.0 * (evaluate(b) / evaluate(a)).log10()
	}

	#[test]
	fn closed_form_matches_complex_evaluation() {
		let frequencies = crate::grid::log_grid(200, 20.0, 20000.0);
		let basis = FrequencyBasis::new(&frequencies, DEFAULT_SAMPLE_RATE);
		let filters = [
			Filter::peak(1000.0, 6.0, 1.4),
			Filter { filter_type: FilterType::LowShelf, frequency: 105.0, gain: -10.6, q: 0.48 },
			Filter { filter_type: FilterType::HighShelf, frequency: 3000.0, gain: 5.0, q: 0.4 },
			Filter { filter_type: FilterType::LowPass, frequency: 12000.0, gain: 0.0, q: DEFAULT_Q },
			Filter { filter_type: FilterType::HighPass, frequency: 30.0, gain: 0.0, q: DEFAULT_Q },
		];
		for filter in &filters {
			let closed = basis.magnitude_db(filter);
			for (frequency, value) in frequencies.iter().zip(&closed) {
				assert!((value - reference_db(filter, *frequency)).abs() < 1e-9, "{filter:?} at {frequency}");
			}
		}
	}

	#[test]
	fn peak_hits_its_gain_and_shelves_reach_theirs() {
		let basis = FrequencyBasis::new(&[20.0, 1000.0, 19000.0], DEFAULT_SAMPLE_RATE);
		let peak = basis.magnitude_db(&Filter::peak(1000.0, -4.5, 2.0));
		assert!((peak[1] + 4.5).abs() < 1e-9);
		let low_shelf = basis.magnitude_db(&Filter { filter_type: FilterType::LowShelf, frequency: 1000.0, gain: 6.0, q: DEFAULT_Q });
		assert!((low_shelf[0] - 6.0).abs() < 0.05 && low_shelf[2].abs() < 0.05);
	}

	#[test]
	fn gradient_matches_finite_differences() {
		let frequencies = crate::grid::log_grid(100, 20.0, 20000.0);
		let basis = FrequencyBasis::new(&frequencies, DEFAULT_SAMPLE_RATE);
		let points = frequencies.len();
		for (filter_type, params) in [
			(FilterType::Peak, [3.0, -5.0, 0.3]),
			(FilterType::LowShelf, [2.0, 7.0, -0.15]),
			(FilterType::HighShelf, [3.7, -3.0, -0.4]),
			(FilterType::Peak, [1.4, 0.0, 0.9]),
		] {
			let mut gradient = [vec![0.0; points], vec![0.0; points], vec![0.0; points]];
			basis.magnitude_gradient_into(filter_type, params, &mut gradient);
			let at = |params: [f64; 3]| {
				basis.magnitude_db(&Filter { filter_type, frequency: 10f64.powf(params[0]), gain: params[1], q: 10f64.powf(params[2]) })
			};
			for k in 0..3 {
				let step = 1e-4;
				let (mut plus, mut minus) = (params, params);
				plus[k] += step;
				minus[k] -= step;
				let (high, low) = (at(plus), at(minus));
				for i in 0..points {
					let numeric = (high[i] - low[i]) / (2.0 * step);
					// A Q 8 peak near DC loses about 1e-4 of precision either way, which LM never notices.
					assert!(
						(numeric - gradient[k][i]).abs() < 1e-3 * numeric.abs().max(1.0),
						"{filter_type:?} param {k} at {i}: {numeric} vs {}",
						gradient[k][i]
					);
				}
			}
		}
	}

	#[test]
	fn bandwidth_of_q_1_4_is_about_one_octave() {
		assert!((bandwidth_octaves(1.414) - 1.0).abs() < 0.01);
	}
}

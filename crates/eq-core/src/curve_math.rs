//! Curve arithmetic. Every function returns a new curve with one more history step.

use crate::curve::{Channel, Curve};
use crate::grid::interp_log;
use crate::smoothing::{db_to_power, power_to_db, Averaging};

pub const REFERENCE_HZ: f64 = 1000.0;

/// Average of several curves on the first curve's frequencies.
pub fn average(curves: &[&Curve], averaging: Averaging) -> Curve {
	assert!(!curves.is_empty(), "averaging no curves");
	let frequencies = &curves[0].frequencies;
	let resampled: Vec<Vec<f64>> = curves.iter().map(|c| interp_log(frequencies, &c.frequencies, &c.values)).collect();
	let count = curves.len() as f64;
	let values = (0..frequencies.len())
		.map(|i| match averaging {
			Averaging::Db => resampled.iter().map(|v| v[i]).sum::<f64>() / count,
			Averaging::Power => power_to_db(resampled.iter().map(|v| db_to_power(v[i])).sum::<f64>() / count),
		})
		.collect();
	let names: Vec<&str> = curves.iter().map(|c| c.meta.name.as_str()).collect();
	let mut out = curves[0].derived(values, format!("{averaging:?} average of {}", names.join(", ")).to_lowercase());
	out.meta.channel = Channel::Average;
	out
}

/// `a - b` on a's frequencies.
pub fn subtract(a: &Curve, b: &Curve) -> Curve {
	let b_values = interp_log(&a.frequencies, &b.frequencies, &b.values);
	let values = a.values.iter().zip(&b_values).map(|(x, y)| x - y).collect();
	a.derived(values, format!("minus {}", b.meta.name))
}

/// `a + b` on a's frequencies.
pub fn add(a: &Curve, b: &Curve) -> Curve {
	let b_values = interp_log(&a.frequencies, &b.frequencies, &b.values);
	let values = a.values.iter().zip(&b_values).map(|(x, y)| x + y).collect();
	a.derived(values, format!("plus {}", b.meta.name))
}

pub fn offset(curve: &Curve, db: f64) -> Curve {
	curve.derived(curve.values.iter().map(|v| v + db).collect(), format!("{db:+.2} dB"))
}

/// Shifts the curve so it reads 0 dB at `frequency`.
pub fn normalize_at(curve: &Curve, frequency: f64) -> Curve {
	let shift = -curve.value_at(frequency);
	let mut out = offset(curve, shift);
	*out.history.last_mut().unwrap() = format!("normalized to 0 dB at {frequency} Hz");
	out
}

/// Shifts the curve so its average over `low..=high` Hz is 0 dB.
pub fn normalize_mean(curve: &Curve, low: f64, high: f64) -> Curve {
	let shift = -mean_level(curve, low, high);
	let mut out = offset(curve, shift);
	*out.history.last_mut().unwrap() = format!("normalized to 0 dB average over {low} to {high} Hz");
	out
}

/// Tilts by `db_per_octave` around `pivot` Hz (positive raises the treble).
pub fn tilt(curve: &Curve, db_per_octave: f64, pivot: f64) -> Curve {
	let values = curve.frequencies.iter().zip(&curve.values).map(|(f, v)| v + db_per_octave * (f / pivot).log2()).collect();
	curve.derived(values, format!("tilted {db_per_octave:+.2} dB/octave"))
}

/// Average level over `low..=high` Hz, weighting each point by the log-frequency span it covers.
pub fn mean_level(curve: &Curve, low: f64, high: f64) -> f64 {
	let grid = crate::grid::log_grid(256, low, high);
	let values = interp_log(&grid, &curve.frequencies, &curve.values);
	values.iter().sum::<f64>() / values.len() as f64
}

/// Shifts `curve` so its average over `low..=high` Hz matches `reference`.
pub fn align_to(curve: &Curve, reference: &Curve, low: f64, high: f64) -> Curve {
	let shift = mean_level(reference, low, high) - mean_level(curve, low, high);
	let mut out = offset(curve, shift);
	*out.history.last_mut().unwrap() = format!("aligned to {} over {low} to {high} Hz", reference.meta.name);
	out
}

/// Left minus right, the channel imbalance.
pub fn imbalance(left: &Curve, right: &Curve) -> Curve {
	let mut out = subtract(left, right);
	*out.history.last_mut().unwrap() = "left minus right".into();
	out.meta.name = format!("{} imbalance", left.meta.name);
	out
}

#[cfg(test)]
mod tests {
	use super::*;

	fn line(name: &str, slope_per_octave: f64, level: f64) -> Curve {
		let frequencies = crate::grid::log_grid(200, 20.0, 20000.0);
		Curve::from_pairs(name, frequencies.iter().map(|f| (*f, level + slope_per_octave * (f / REFERENCE_HZ).log2())).collect())
	}

	#[test]
	fn tilt_then_untilt_round_trips() {
		let curve = line("a", 0.0, 3.0);
		let back = tilt(&tilt(&curve, 1.0, REFERENCE_HZ), -1.0, REFERENCE_HZ);
		assert!(back.values.iter().all(|v| (v - 3.0).abs() < 1e-9));
		assert_eq!(back.history.len(), 2);
	}

	#[test]
	fn power_average_sits_above_db_average() {
		let (a, b) = (line("a", 0.0, 0.0), line("b", 0.0, -10.0));
		let db = average(&[&a, &b], Averaging::Db);
		let power = average(&[&a, &b], Averaging::Power);
		assert!((db.values[0] + 5.0).abs() < 1e-9);
		assert!((power.values[0] - power_to_db(0.55)).abs() < 1e-9);
	}

	#[test]
	fn normalize_and_align() {
		let curve = line("a", 0.5, 4.0);
		assert!(normalize_at(&curve, REFERENCE_HZ).value_at(REFERENCE_HZ).abs() < 1e-9);
		assert!(mean_level(&normalize_mean(&curve, 100.0, 10000.0), 100.0, 10000.0).abs() < 1e-9);
		let aligned = align_to(&line("b", 0.0, -7.0), &curve, 500.0, 2000.0);
		assert!((mean_level(&aligned, 500.0, 2000.0) - mean_level(&curve, 500.0, 2000.0)).abs() < 1e-9);
	}
}

//! Lets a fit ignore the likely ways a measurement is wrong. Measurements of one headphone
//! disagree in a few broad shapes (a seal leak lowers the whole bass, a rig tilts the treble),
//! so the miss at each point is modeled as some amount of each error shape plus independent
//! noise. Each shape's amount is fitted freely along with the EQ, priced by how unlikely it
//! is: an amount of 1 is a typical error. The per-point noise widens each point's half width.
//!
//! With the amounts priced at 1 each and every point missing by z costing z squared, the best
//! amounts leave the miss priced as the Gaussian with the noise and shapes as its covariance.
//! But the noise isn't independent from point to point. It's smooth over about
//! `NOISE_CORRELATION_OCTAVES`, so the points only count as that many independent ones, and
//! the price is set by those rather than by how fine the grid is.
//!
//! The amounts are linear in the miss, so for any EQ their best values have a closed form.
//! The solver only ever sees the misses left after them, plus one priced row per amount.

use super::lm::cholesky_solve;
use crate::curve::Curve;
use crate::grid::interp_log;

/// How far the leftover noise stays alike, in octaves. The database smooths it over about
/// 1/6 octave, so neighbors closer than that miss together.
const NOISE_CORRELATION_OCTAVES: f64 = 1.0 / 6.0;

#[derive(Clone)]
pub(crate) struct ErrorShapes {
	/// Each shape divided by each point's half width, `[shape][point]`.
	scaled: Vec<Vec<f64>>,
	/// Squared point weight times each scaled shape, `[shape][point]`.
	weighted: Vec<Vec<f64>>,
	/// `price` times the identity, plus the weighted products of the scaled shapes.
	gram: Vec<Vec<f64>>,
	/// Cost per unit of shape amount squared: one independent stretch's share of the weight,
	/// so a typical error shape costs about as much as one stretch missing by its half width.
	pub(crate) price: f64,
}

/// How far the response sits from the goal at each point in half widths, after the error
/// shapes, and how much of each shape that took.
pub(crate) struct Misses {
	pub(crate) z: Vec<f64>,
	pub(crate) shape_amounts: Vec<f64>,
}

impl ErrorShapes {
	/// `half_width` already includes the leftover spread. Each shape is scaled by
	/// `half_width_per_sd`, into the same units. `point_weights` are square roots, and
	/// `frequencies` are log spaced.
	pub(crate) fn new(shapes: &[Curve], half_width_per_sd: f64, frequencies: &[f64], half_width: &[f64], point_weights: &[f64]) -> ErrorShapes {
		let scaled: Vec<Vec<f64>> = shapes
			.iter()
			.map(|shape| {
				let values = interp_log(frequencies, &shape.frequencies, &shape.values);
				values.iter().zip(half_width).map(|(value, half)| value * half_width_per_sd / half).collect()
			})
			.collect();
		let weighted: Vec<Vec<f64>> =
			scaled.iter().map(|shape| shape.iter().zip(point_weights).map(|(value, weight)| value * weight * weight).collect()).collect();
		let price = 1.0 / independent_stretches(frequencies, point_weights);
		let gram = weighted
			.iter()
			.enumerate()
			.map(|(row, weighted_row)| {
				scaled
					.iter()
					.enumerate()
					.map(|(column, shape)| dot(weighted_row, shape) + if row == column { price } else { 0.0 })
					.collect()
			})
			.collect();
		ErrorShapes { scaled, weighted, gram, price }
	}

	/// Takes the best amount of each shape out of `z`, the plain misses in half widths.
	pub(crate) fn remove_from(&self, mut z: Vec<f64>) -> Misses {
		let projections: Vec<f64> = self.weighted.iter().map(|shape| dot(shape, &z)).collect();
		let shape_amounts = cholesky_solve(self.gram.clone(), projections).unwrap_or_else(|| vec![0.0; self.scaled.len()]);
		for (shape, amount) in self.scaled.iter().zip(&shape_amounts) {
			z.iter_mut().zip(shape).for_each(|(value, shape_value)| *value -= amount * shape_value);
		}
		Misses { z, shape_amounts }
	}

	/// The cost of the shape amounts, on the same scale as the summed squared point misses.
	pub(crate) fn amounts_cost(&self, shape_amounts: &[f64]) -> f64 {
		self.price * dot(shape_amounts, shape_amounts)
	}
}

/// How many independent stretches of noise the weighted points span. The weights' effective
/// count of points, 1 over the sum of the squared weights for weights that sum to 1, times
/// the octaves between points, over the octaves one stretch covers. At least one.
fn independent_stretches(frequencies: &[f64], point_weights: &[f64]) -> f64 {
	let [first, .., last] = frequencies else { return 1.0 };
	let octaves_per_step = (last / first).log2() / (frequencies.len() - 1) as f64;
	let squared: Vec<f64> = point_weights.iter().map(|weight| weight * weight).collect();
	let total: f64 = squared.iter().sum();
	let sum_of_squares: f64 = squared.iter().map(|weight| (weight / total).powi(2)).sum();
	(octaves_per_step / sum_of_squares / NOISE_CORRELATION_OCTAVES).max(1.0)
}

fn dot(a: &[f64], b: &[f64]) -> f64 {
	a.iter().zip(b).map(|(x, y)| x * y).sum()
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::grid::log_grid;

	/// A miss shaped like a known error costs far less than one the same size in a shape
	/// nobody's measurements disagree in.
	#[test]
	fn a_miss_like_a_known_error_costs_less() {
		let frequencies = log_grid(100, 20.0, 20000.0);
		let bass = |f: f64| if f < 200.0 { 2.0 } else { 0.0 };
		let treble = |f: f64| if f > 2000.0 { 2.0 } else { 0.0 };
		let shape = Curve::from_pairs("bass", frequencies.iter().map(|&f| (f, bass(f))).collect());
		let half_width = vec![1.0; frequencies.len()];
		let point_weights = vec![(1.0 / frequencies.len() as f64).sqrt(); frequencies.len()];
		let shapes = ErrorShapes::new(&[shape], 1.0, &frequencies, &half_width, &point_weights);
		let cost_of = |miss: &dyn Fn(f64) -> f64| {
			let misses = shapes.remove_from(frequencies.iter().map(|&f| miss(f)).collect());
			let points: f64 = misses.z.iter().zip(&point_weights).map(|(z, weight)| (weight * z).powi(2)).sum();
			points + shapes.amounts_cost(&misses.shape_amounts)
		};
		let (like_error, unlike) = (cost_of(&bass), cost_of(&treble));
		assert!(like_error < 0.1 * unlike, "{like_error} vs {unlike}");
	}

	/// A finer grid has more points but no more independent noise, so the price holds.
	#[test]
	fn the_price_doesnt_depend_on_the_grid() {
		let stretches = |points: usize| {
			let frequencies = log_grid(points, 20.0, 20000.0);
			independent_stretches(&frequencies, &vec![(1.0 / points as f64).sqrt(); points])
		};
		let ten_octaves = (20000.0f64 / 20.0).log2() / NOISE_CORRELATION_OCTAVES;
		for points in [100, 320, 1000] {
			assert!((stretches(points) - ten_octaves).abs() < 0.02 * ten_octaves, "{points} points: {}", stretches(points));
		}
	}
}

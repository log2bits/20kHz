//! The least squares residuals. The cost is half the sum of their squares.
//!
//! Residuals come in two groups. EQ terms depend on the summed EQ curve (and the level
//! offset), and each knows its slope, so the Jacobian follows from the filters' own
//! derivatives by the chain rule. Parameter terms (gain, Q, repulsion) depend only on the
//! filter parameters, are cheap, and get differenced.

use super::problem::{BandCost, Problem, PARAMS_PER_FILTER};
use crate::filter::bandwidth_octaves;

/// Gains are divided by this before costing, so weights read the same for any profile.
pub(crate) const GAIN_SCALE_DB: f64 = 6.0;
/// Keep-shape: weight on the part of |z| past the margin.
const KEEP_SHAPE_OUTSIDE_WEIGHT: f64 = 6.0;
/// Zero-mean: weight holding the ERB-weighted EQ average at 0 dB. Large, so it acts as a constraint.
pub(crate) const ZERO_MEAN_WEIGHT: f64 = 2000.0;
/// Weight on EQ above the profile's max boost. Large, so it acts as a constraint.
const MAX_BOOST_WEIGHT: f64 = 10.0;
/// Soft treble Q cap strength, and the log10 Q overshoot that counts as one unit.
const TREBLE_Q_CAP_WEIGHT: f64 = 0.01;
const TREBLE_Q_CAP_SCALE: f64 = 0.3;
/// A filter with |gain| under this (dB) counts as idle.
pub(crate) const IDLE_GAIN_DB: f64 = 1.0;
/// Any two active peaks must sit at least this far apart.
pub(crate) const MIN_SEPARATION_OCTAVES: f64 = 1.0 / 3.0;
/// Keeps |g|^p and |eq|^0.5 differentiable at zero.
const SMOOTHING_EPSILON: f64 = 1e-4;
/// Step for differencing the parameter terms.
const PARAMETER_STEP: f64 = 1e-7;

/// How an EQ residual moves when the EQ or the offset moves.
#[derive(Clone, Copy)]
pub(crate) enum Slope {
	/// Depends on the EQ at one point, and maybe on the offset.
	Point { point: usize, per_eq: f64, per_offset: f64 },
	/// `scale` times the ERB-weighted mean of the EQ.
	ErbMean { scale: f64 },
	/// Held still while the parameters move. A measurement error shape's priced amount is
	/// refitted to the EQ every time, so it has no slope of its own worth following.
	None,
}

/// The EQ residuals and their slopes, for scoring a change to the EQ before making it.
pub(crate) fn eq_linearization(problem: &Problem, eq: &[f64], offset: f64) -> (Vec<f64>, Vec<Slope>) {
	let (mut values, mut slopes) = (Vec::with_capacity(eq.len() * 2), Vec::with_capacity(eq.len() * 2));
	eq_terms(problem, eq, offset, &mut values, Some(&mut slopes));
	(values, slopes)
}

/// Fills `out` with residuals for `params`, where `eq` is the summed filter response in dB.
pub(crate) fn residuals(problem: &Problem, params: &[f64], eq: &[f64], out: &mut Vec<f64>) {
	out.clear();
	eq_terms(problem, eq, params[problem.offset_index()], out, None);
	parameter_terms(problem, params, out);
}

/// The residuals and the Jacobian, one column per parameter. `derivatives[slot][k]` is the
/// slot's curve differentiated by its k-th parameter.
pub(crate) fn residuals_and_jacobian(
	problem: &Problem,
	params: &[f64],
	eq: &[f64],
	derivatives: &[[Vec<f64>; 3]],
	values: &mut Vec<f64>,
	jacobian: &mut Vec<Vec<f64>>,
) {
	values.clear();
	let mut slopes = Vec::with_capacity(eq.len() * 2);
	eq_terms(problem, eq, params[problem.offset_index()], values, Some(&mut slopes));
	let eq_count = values.len();
	parameter_terms(problem, params, values);
	let total = values.len();

	jacobian.resize_with(params.len(), Vec::new);
	for (slot, slot_derivatives) in derivatives.iter().enumerate() {
		for (k, derivative) in slot_derivatives.iter().enumerate() {
			let column = &mut jacobian[slot * PARAMS_PER_FILTER + k];
			column.clear();
			column.extend(slopes.iter().map(|slope| match *slope {
				Slope::Point { point, per_eq, .. } => per_eq * derivative[point],
				Slope::ErbMean { scale } => scale * derivative.iter().zip(&problem.erb_weights).map(|(d, w)| d * w).sum::<f64>(),
				Slope::None => 0.0,
			}));
			column.resize(total, 0.0);
		}
	}
	let offset_column = &mut jacobian[problem.offset_index()];
	offset_column.clear();
	offset_column.extend(slopes.iter().map(|slope| match *slope {
		Slope::Point { per_offset, .. } => per_offset,
		Slope::ErbMean { .. } | Slope::None => 0.0,
	}));
	offset_column.resize(total, 0.0);

	// Each parameter only moves its own slot's terms and the pairs its slot is in.
	let per_slot = slot_term_count(problem);
	let pairs_start = eq_count + problem.filter_count() * per_slot;
	let mut nudged = params.to_vec();
	let mut nudged_values = Vec::with_capacity(per_slot);
	for j in 0..problem.offset_index() {
		let slot = j / PARAMS_PER_FILTER;
		nudged[j] = params[j] + PARAMETER_STEP;
		nudged_values.clear();
		slot_terms(problem, &nudged, slot, &mut nudged_values);
		let slot_start = eq_count + slot * per_slot;
		for (row, after) in nudged_values.iter().enumerate() {
			jacobian[j][slot_start + row] = (after - values[slot_start + row]) / PARAMETER_STEP;
		}
		if problem.regularization.repulsion > 0.0 {
			for (index, &pair) in problem.peak_pairs.iter().enumerate().filter(|(_, (a, b))| *a == slot || *b == slot) {
				let row = pairs_start + index;
				jacobian[j][row] = (pair_term(problem, &nudged, pair) - values[row]) / PARAMETER_STEP;
			}
		}
		nudged[j] = params[j];
	}
}

/// Pushes every EQ residual, and its slope when `slopes` is given.
fn eq_terms(problem: &Problem, eq: &[f64], offset: f64, out: &mut Vec<f64>, mut slopes: Option<&mut Vec<Slope>>) {
	let reg = &problem.regularization;
	let mut push = |value: f64, slope: Slope| {
		out.push(value);
		if let Some(slopes) = slopes.as_deref_mut() {
			slopes.push(slope);
		}
	};
	let point_slope = |point: usize, per_eq: f64, moves_with_offset: bool| Slope::Point {
		point,
		per_eq,
		per_offset: if moves_with_offset { per_eq } else { 0.0 },
	};

	let misses = problem.misses(eq, offset);
	match problem.band_cost {
		BandCost::Squared => {
			let scale = (reg.band * problem.band_weight).sqrt();
			for (i, (z, weight)) in misses.z.iter().zip(&problem.point_weights).enumerate() {
				let factor = weight * scale;
				push(factor * z, point_slope(i, factor / problem.half_width[i], true));
			}
			if let Some(shapes) = &problem.error_shapes {
				let amount_scale = scale * shapes.price.sqrt();
				for amount in &misses.shape_amounts {
					push(amount_scale * amount, Slope::None);
				}
			}
		}
		BandCost::KeepShape => {
			let outside_scale = (KEEP_SHAPE_OUTSIDE_WEIGHT * problem.band_weight).sqrt();
			for (i, (&z, weight)) in misses.z.iter().zip(&problem.point_weights).enumerate() {
				let past = z.abs() - reg.keep_shape_margin;
				let factor = weight * outside_scale;
				let slope = if past > 0.0 { factor * z.signum() / problem.half_width[i] } else { 0.0 };
				push(factor * past.max(0.0), point_slope(i, slope, true));
			}
			// Squared, this is about |eq|: every dB of EQ costs a little, so the smallest fix wins.
			let eq_scale = problem.uniform_weight * reg.keep_shape_eq.sqrt();
			for (i, value) in eq.iter().enumerate() {
				let scaled = value / GAIN_SCALE_DB;
				let inner = scaled * scaled + SMOOTHING_EPSILON;
				let slope = eq_scale * 0.5 * scaled / GAIN_SCALE_DB * inner.powf(-0.75);
				push(eq_scale * inner.powf(0.25), point_slope(i, slope, false));
			}
		}
	}

	if problem.zero_mean {
		let scale = ZERO_MEAN_WEIGHT.sqrt() / GAIN_SCALE_DB;
		let mean: f64 = eq.iter().zip(&problem.erb_weights).map(|(e, w)| e * w).sum();
		push(scale * mean, Slope::ErbMean { scale });
	}
	let mut hinge = |weight: f64, threshold: f64| {
		let scale = problem.uniform_weight * weight.sqrt() / GAIN_SCALE_DB;
		for (i, value) in eq.iter().enumerate() {
			let over = value - threshold;
			push(scale * over.max(0.0), point_slope(i, if over > 0.0 { scale } else { 0.0 }, false));
		}
	};
	if problem.boost_penalty > 0.0 {
		hinge(problem.boost_penalty, 0.0);
	}
	if let Some(max_boost) = problem.max_boost {
		hinge(MAX_BOOST_WEIGHT, max_boost);
	}
}

/// Pushes the residuals that depend only on the filter parameters: `slot_terms` for every
/// slot, then one repulsion term per pair of peaks.
fn parameter_terms(problem: &Problem, params: &[f64], out: &mut Vec<f64>) {
	for slot in 0..problem.filter_count() {
		slot_terms(problem, params, slot, out);
	}
	if problem.regularization.repulsion > 0.0 {
		out.extend(problem.peak_pairs.iter().map(|&pair| pair_term(problem, params, pair)));
	}
}

fn slot_term_count(problem: &Problem) -> usize {
	if problem.treble_q_cap.is_some() {
		3
	} else {
		2
	}
}

/// The gain cost, the pull toward low Q and the treble Q cap of one slot.
fn slot_terms(problem: &Problem, params: &[f64], slot: usize, out: &mut Vec<f64>) {
	let reg = &problem.regularization;
	let base = slot * PARAMS_PER_FILTER;
	let gain = params[base + 1] / GAIN_SCALE_DB;
	out.push(reg.gain.sqrt() * (gain * gain + SMOOTHING_EPSILON).powf(reg.gain_power / 4.0));
	out.push(reg.q.sqrt() * (params[base + 2] - problem.lower[base + 2]));
	if let Some(cap) = problem.treble_q_cap {
		// Smooth step: about 0 below the cap frequency, about 1 an octave above it.
		let octaves_above = (10f64.powf(params[base]) / cap.from_hz).log2();
		let step = 1.0 / (1.0 + (-4.0 * (octaves_above - 0.5)).exp());
		out.push(TREBLE_Q_CAP_WEIGHT.sqrt() * step * (params[base + 2] - cap.max_q.log10()).max(0.0) / TREBLE_Q_CAP_SCALE);
	}
}

/// Two same-sign peaks inside each other's width are one filter split in two, so same-sign
/// pairs must sit at least half the narrower bandwidth apart. Any pair needs 1/3 octave.
/// A filter near 0 dB does nothing, so it fades out of the repulsion below `IDLE_GAIN_DB`.
fn pair_term(problem: &Problem, params: &[f64], (i, j): (usize, usize)) -> f64 {
	let (a, b) = (i * PARAMS_PER_FILTER, j * PARAMS_PER_FILTER);
	let activity = |gain: f64| (gain.abs() / IDLE_GAIN_DB).min(1.0);
	let distance = ((params[a] - params[b]) / std::f64::consts::LOG10_2).abs();
	let same_sign = (params[a + 1] * params[b + 1]).clamp(0.0, 1.0);
	let narrower = bandwidth_octaves(10f64.powf(params[a + 2])).min(bandwidth_octaves(10f64.powf(params[b + 2])));
	let separation = MIN_SEPARATION_OCTAVES + same_sign * (0.5 * narrower - MIN_SEPARATION_OCTAVES).max(0.0);
	let strength = activity(params[a + 1]) * activity(params[b + 1]);
	strength * problem.regularization.repulsion.sqrt() * (separation - distance).max(0.0) / MIN_SEPARATION_OCTAVES
}

pub(crate) fn half_sum_of_squares(residuals: &[f64]) -> f64 {
	0.5 * residuals.iter().map(|r| r * r).sum::<f64>()
}

pub(crate) fn summed_eq(curves: &[Vec<f64>], points: usize) -> Vec<f64> {
	let mut eq = vec![0.0; points];
	for curve in curves {
		for (sum, value) in eq.iter_mut().zip(curve) {
			*sum += value;
		}
	}
	eq
}

pub(crate) fn cost_of(problem: &Problem, params: &[f64]) -> f64 {
	cost_with_eq(problem, params, &problem.eq_curve(params), &mut Vec::new())
}

pub(crate) fn cost_with_eq(problem: &Problem, params: &[f64], eq: &[f64], scratch: &mut Vec<f64>) -> f64 {
	residuals(problem, params, eq, scratch);
	half_sum_of_squares(scratch)
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::curve::{Curve, Domain};
	use crate::solver::tests::{example_params, small_problem, small_request};
	use crate::solver::MeasurementError;

	fn eq_of(problem: &Problem, params: &[f64]) -> Vec<f64> {
		summed_eq(&problem.filter_curves(params), problem.frequencies.len())
	}

	/// The residuals and the chain-rule Jacobian at `params`.
	fn jacobian_at(problem: &Problem, params: &[f64]) -> (Vec<f64>, Vec<Vec<f64>>) {
		let points = problem.frequencies.len();
		let mut derivatives = Vec::new();
		for slot in 0..problem.filter_count() {
			let mut gradient = [vec![0.0; points], vec![0.0; points], vec![0.0; points]];
			let base = slot * PARAMS_PER_FILTER;
			problem.basis.magnitude_gradient_into(
				problem.filter_types[slot],
				[params[base], params[base + 1], params[base + 2]],
				&mut gradient,
			);
			derivatives.push(gradient);
		}
		let (mut values, mut jacobian) = (Vec::new(), Vec::new());
		residuals_and_jacobian(problem, params, &eq_of(problem, params), &derivatives, &mut values, &mut jacobian);
		(values, jacobian)
	}

	/// The chain-rule Jacobian against plain forward differences of the whole cost.
	#[test]
	fn jacobian_matches_differences() {
		for problem in [small_problem(false), small_problem(true)] {
			let params = example_params(&problem);
			let eq_of = |params: &[f64]| eq_of(&problem, params);
			let (values, jacobian) = jacobian_at(&problem, &params);
			let mut plain = Vec::new();
			residuals(&problem, &params, &eq_of(&params), &mut plain);
			assert_eq!(values, plain);
			for j in 0..params.len() {
				// Smaller steps drown in the magnitude function's rounding.
				let step = 1e-4;
				let at = |delta: f64| {
					let mut nudged = params.clone();
					nudged[j] += delta;
					let mut out = Vec::new();
					residuals(&problem, &nudged, &eq_of(&nudged), &mut out);
					out
				};
				let (after, before) = (at(step), at(-step));
				for row in 0..values.len() {
					let numeric = (after[row] - before[row]) / (2.0 * step);
					let exact = jacobian[j][row];
					assert!((numeric - exact).abs() < 1e-4 * numeric.abs().max(1e-2), "param {j} row {row}: {numeric} vs {exact}");
				}
			}
		}
	}

	/// With error shapes the shape amounts are refitted on every call but held still in the
	/// Jacobian. Their best fit makes that exact for the gradient, though not row by row.
	#[test]
	fn gradient_is_exact_with_error_shapes() {
		let mut request = small_request(false);
		let frequencies = crate::grid::log_grid(60, 20.0, 20000.0);
		let curve = |value: &dyn Fn(f64) -> f64| {
			let mut curve = Curve::from_pairs("error", frequencies.iter().map(|&f| (f, value(f))).collect());
			curve.meta.domain = Domain::Compensated;
			curve
		};
		request.options.measurement_error = Some(MeasurementError {
			leftover: curve(&|_| 0.5),
			shapes: vec![curve(&|f| if f < 200.0 { 2.0 } else { 0.0 }), curve(&|f| (f / 1000.0).log2().max(0.0))],
		});
		let problem = Problem::new(&request).unwrap();
		let params = example_params(&problem);
		let (values, jacobian) = jacobian_at(&problem, &params);
		for (j, column) in jacobian.iter().enumerate() {
			let exact: f64 = column.iter().zip(&values).map(|(slope, value)| slope * value).sum();
			let step = 1e-5;
			let at = |delta: f64| {
				let mut nudged = params.clone();
				nudged[j] += delta;
				cost_of(&problem, &nudged)
			};
			let numeric = (at(step) - at(-step)) / (2.0 * step);
			assert!((numeric - exact).abs() < 1e-4 * numeric.abs().max(1e-3), "param {j}: {numeric} vs {exact}");
		}
	}
}

//! Bounded Levenberg-Marquardt. Parameters pinned at a bound with the gradient pushing outward
//! are frozen for that iteration, and steps are clipped to the box.

use super::cost::{half_sum_of_squares, residuals, residuals_and_jacobian};
use super::problem::{Problem, PARAMS_PER_FILTER};

const INITIAL_DAMPING: f64 = 1e-3;
const MAX_DAMPING: f64 = 1e12;
const MIN_DAMPING: f64 = 1e-12;
const DAMPING_DOWN: f64 = 3.0;
const DAMPING_UP: f64 = 4.0;
const GRADIENT_TOLERANCE: f64 = 1e-12;
/// Stop after this many accepted steps in a row that each improve the cost by less than
/// `TINY_STEP`, relative. Idle filters make the problem ill-conditioned, and tighter stops spent
/// 10 to 20 times the iterations creeping toward a cost within 1% of this one.
const TINY_STEPS_TO_STOP: usize = 3;
const TINY_STEP: f64 = 1e-5;

struct State {
	params: Vec<f64>,
	eq: Vec<f64>,
	residuals: Vec<f64>,
	cost: f64,
}

impl State {
	fn new(problem: &Problem, params: Vec<f64>) -> State {
		let eq = problem.eq_curve(&params);
		let mut values = Vec::new();
		residuals(problem, &params, &eq, &mut values);
		let cost = half_sum_of_squares(&values);
		State { params, eq, residuals: values, cost }
	}
}

/// Called with the cost and parameters after every accepted step. Returning false stops.
pub(crate) type Watch<'a> = &'a mut dyn FnMut(f64, &[f64]) -> bool;

/// Returns the final cost and parameters. Parameters marked false in `active` stay put.
pub(crate) fn minimize(
	problem: &Problem,
	start: &[f64],
	max_iterations: usize,
	active: Option<&[bool]>,
	mut watch: Option<Watch>,
) -> (f64, Vec<f64>) {
	let clamped: Vec<f64> = start.iter().enumerate().map(|(j, p)| p.clamp(problem.lower[j], problem.upper[j])).collect();
	let mut state = State::new(problem, clamped);
	let count = state.params.len();
	let mut damping = INITIAL_DAMPING;
	let mut tiny_steps = 0;
	let mut jacobian = Vec::new();
	for _ in 0..max_iterations {
		fill_jacobian(problem, &mut state, active, &mut jacobian);
		let gradient: Vec<f64> = jacobian.iter().map(|column| dot(column, &state.residuals)).collect();
		let free: Vec<usize> = (0..count)
			.filter(|&j| {
				if active.is_some_and(|active| !active[j]) {
					return false;
				}
				let pinned_low = state.params[j] <= problem.lower[j] + 1e-12 && gradient[j] > 0.0;
				let pinned_high = state.params[j] >= problem.upper[j] - 1e-12 && gradient[j] < 0.0;
				!(pinned_low || pinned_high)
			})
			.collect();
		if free.iter().map(|&j| gradient[j].abs()).fold(0.0, f64::max) < GRADIENT_TOLERANCE {
			break;
		}
		let normal = normal_matrix(&jacobian, &free);
		let rhs: Vec<f64> = free.iter().map(|&j| -gradient[j]).collect();
		let mut accepted = false;
		while damping < MAX_DAMPING {
			let mut damped = normal.clone();
			for (i, row) in damped.iter_mut().enumerate() {
				row[i] += damping * row[i].max(1e-9);
			}
			if let Some(step) = cholesky_solve(damped, rhs.clone()) {
				let mut params = state.params.clone();
				for (i, &j) in free.iter().enumerate() {
					params[j] = (params[j] + step[i]).clamp(problem.lower[j], problem.upper[j]);
				}
				let candidate = State::new(problem, params);
				if candidate.cost < state.cost {
					let improvement = (state.cost - candidate.cost) / state.cost;
					state = candidate;
					damping = (damping / DAMPING_DOWN).max(MIN_DAMPING);
					tiny_steps = if improvement < TINY_STEP { tiny_steps + 1 } else { 0 };
					accepted = true;
					break;
				}
			}
			damping *= DAMPING_UP;
		}
		if !accepted || tiny_steps >= TINY_STEPS_TO_STOP {
			break;
		}
		if let Some(watch) = watch.as_mut() {
			if !watch(state.cost, &state.params) {
				break;
			}
		}
	}
	(state.cost, state.params)
}

/// Exact Jacobian from each filter's derivatives. Also refreshes the residuals, which come
/// out of the same pass.
/// Slots that can't move get zero derivatives instead of computed ones.
fn fill_jacobian(problem: &Problem, state: &mut State, active: Option<&[bool]>, jacobian: &mut Vec<Vec<f64>>) {
	let points = problem.frequencies.len();
	let derivatives: Vec<[Vec<f64>; 3]> = (0..problem.filter_count())
		.map(|slot| {
			let base = slot * PARAMS_PER_FILTER;
			let mut gradient = [vec![0.0; points], vec![0.0; points], vec![0.0; points]];
			if active.is_some_and(|active| !active[base..base + PARAMS_PER_FILTER].contains(&true)) {
				return gradient;
			}
			let params = [state.params[base], state.params[base + 1], state.params[base + 2]];
			problem.basis.magnitude_gradient_into(problem.filter_types[slot], params, &mut gradient);
			gradient
		})
		.collect();
	residuals_and_jacobian(problem, &state.params, &state.eq, &derivatives, &mut state.residuals, jacobian);
}

/// J^T J over the free columns. Symmetric, so each pair is computed once.
fn normal_matrix(jacobian: &[Vec<f64>], free: &[usize]) -> Vec<Vec<f64>> {
	let mut normal = vec![vec![0.0; free.len()]; free.len()];
	for (row, &a) in free.iter().enumerate() {
		for (column, &b) in free.iter().enumerate().skip(row) {
			let value = dot(&jacobian[a], &jacobian[b]);
			normal[row][column] = value;
			normal[column][row] = value;
		}
	}
	normal
}

fn dot(a: &[f64], b: &[f64]) -> f64 {
	a.iter().zip(b).map(|(x, y)| x * y).sum()
}

/// Solves A x = b for symmetric positive definite A. None if A isn't positive definite.
#[allow(clippy::needless_range_loop)] // Index loops read like the textbook algorithm.
pub(crate) fn cholesky_solve(mut a: Vec<Vec<f64>>, mut b: Vec<f64>) -> Option<Vec<f64>> {
	let n = b.len();
	for j in 0..n {
		let mut diagonal = a[j][j];
		for k in 0..j {
			diagonal -= a[j][k] * a[j][k];
		}
		if diagonal <= 0.0 {
			return None;
		}
		a[j][j] = diagonal.sqrt();
		for i in j + 1..n {
			let mut sum = a[i][j];
			for k in 0..j {
				sum -= a[i][k] * a[j][k];
			}
			a[i][j] = sum / a[j][j];
		}
	}
	for i in 0..n {
		for k in 0..i {
			b[i] -= a[i][k] * b[k];
		}
		b[i] /= a[i][i];
	}
	for i in (0..n).rev() {
		for k in i + 1..n {
			b[i] -= a[k][i] * b[k];
		}
		b[i] /= a[i][i];
	}
	Some(b)
}

#[cfg(test)]
mod tests {
	use super::cholesky_solve;

	#[test]
	fn cholesky_solves_a_small_system() {
		let x = cholesky_solve(vec![vec![4.0, 2.0], vec![2.0, 3.0]], vec![2.0, 1.0]).unwrap();
		assert!((x[0] - 0.5).abs() < 1e-12 && x[1].abs() < 1e-12);
		assert!(cholesky_solve(vec![vec![-1.0]], vec![1.0]).is_none());
	}
}

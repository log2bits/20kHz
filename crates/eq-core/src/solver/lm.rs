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

/// LM that runs one iteration per `step`, so a caller can stop, report or yield between them.
pub(crate) struct Minimizer {
	state: State,
	active: Option<Vec<bool>>,
	damping: f64,
	tiny_steps: usize,
	iterations_left: usize,
	jacobian: Vec<Vec<f64>>,
	finished: bool,
}

impl Minimizer {
	/// Parameters marked false in `active`, or fixed by equal bounds, stay put.
	pub(crate) fn new(problem: &Problem, start: &[f64], max_iterations: usize, active: Option<Vec<bool>>) -> Minimizer {
		let clamped: Vec<f64> = start.iter().enumerate().map(|(j, p)| p.clamp(problem.lower[j], problem.upper[j])).collect();
		Minimizer {
			state: State::new(problem, clamped),
			active,
			damping: INITIAL_DAMPING,
			tiny_steps: 0,
			iterations_left: max_iterations,
			jacobian: Vec::new(),
			finished: max_iterations == 0,
		}
	}

	pub(crate) fn cost(&self) -> f64 {
		self.state.cost
	}

	pub(crate) fn params(&self) -> &[f64] {
		&self.state.params
	}

	pub(crate) fn is_finished(&self) -> bool {
		self.finished
	}

	pub(crate) fn into_result(self) -> (f64, Vec<f64>) {
		(self.state.cost, self.state.params)
	}

	/// One iteration. Returns whether the parameters moved.
	pub(crate) fn step(&mut self, problem: &Problem) -> bool {
		if self.finished {
			return false;
		}
		self.iterations_left -= 1;
		let active = self.active.as_deref();
		let state = &mut self.state;
		fill_jacobian(problem, state, active, &mut self.jacobian);
		let gradient: Vec<f64> = self.jacobian.iter().map(|column| dot(column, &state.residuals)).collect();
		let free: Vec<usize> = (0..state.params.len())
			.filter(|&j| {
				if active.is_some_and(|active| !active[j]) || problem.is_fixed(j) {
					return false;
				}
				let pinned_low = state.params[j] <= problem.lower[j] + 1e-12 && gradient[j] > 0.0;
				let pinned_high = state.params[j] >= problem.upper[j] - 1e-12 && gradient[j] < 0.0;
				!(pinned_low || pinned_high)
			})
			.collect();
		if free.iter().map(|&j| gradient[j].abs()).fold(0.0, f64::max) < GRADIENT_TOLERANCE {
			self.finished = true;
			return false;
		}
		let normal = normal_matrix(&self.jacobian, &free);
		let rhs: Vec<f64> = free.iter().map(|&j| -gradient[j]).collect();
		let mut accepted = false;
		while self.damping < MAX_DAMPING {
			let mut damped = normal.clone();
			for (i, row) in damped.iter_mut().enumerate() {
				row[i] += self.damping * row[i].max(1e-9);
			}
			if let Some(step) = cholesky_solve(damped, rhs.clone()) {
				let mut params = state.params.clone();
				for (i, &j) in free.iter().enumerate() {
					params[j] = (params[j] + step[i]).clamp(problem.lower[j], problem.upper[j]);
				}
				let candidate = State::new(problem, params);
				if candidate.cost < state.cost {
					let improvement = (state.cost - candidate.cost) / state.cost;
					*state = candidate;
					self.damping = (self.damping / DAMPING_DOWN).max(MIN_DAMPING);
					self.tiny_steps = if improvement < TINY_STEP { self.tiny_steps + 1 } else { 0 };
					accepted = true;
					break;
				}
			}
			self.damping *= DAMPING_UP;
		}
		self.finished = !accepted || self.tiny_steps >= TINY_STEPS_TO_STOP || self.iterations_left == 0;
		accepted
	}
}

/// Runs LM to the end. Returns the final cost and parameters.
pub(crate) fn minimize(problem: &Problem, start: &[f64], max_iterations: usize, active: Option<&[bool]>) -> (f64, Vec<f64>) {
	let mut minimizer = Minimizer::new(problem, start, max_iterations, active.map(<[bool]>::to_vec));
	while !minimizer.is_finished() {
		minimizer.step(problem);
	}
	minimizer.into_result()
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
			let moves = |j: usize| active.is_none_or(|active| active[j]) && !problem.is_fixed(j);
			if !(base..base + PARAMS_PER_FILTER).any(moves) {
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

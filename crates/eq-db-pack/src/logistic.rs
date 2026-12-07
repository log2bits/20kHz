//! Logistic regression by Newton's method, for turning evidence into a calibrated chance.

/// Newton steps, far more than a fit of a few weights needs to settle.
const NEWTON_STEPS: usize = 50;
/// A Newton step that makes the fit worse is halved up to this many times, since a full step
/// can overshoot from far away.
const STEP_HALVINGS: usize = 30;
/// Keeps the chance off exactly 0 or 1 when scoring.
const CHANCE_CLAMP: f64 = 1e-6;

/// One example: its features, and whether it's the positive case.
pub struct Point {
	pub features: Vec<f64>,
	pub positive: bool,
}

pub fn score(weights: &[f64], features: &[f64]) -> f64 {
	weights.iter().zip(features).map(|(weight, feature)| weight * feature).sum()
}

pub fn chance(weights: &[f64], features: &[f64]) -> f64 {
	1.0 / (1.0 + (-score(weights, features)).exp())
}

/// The mean negative log likelihood of these chances given what each really was.
pub fn mean_log_loss(chances: impl Iterator<Item = (f64, bool)>) -> f64 {
	let (total, count) = chances.fold((0.0, 0usize), |(total, count), (chance, positive)| {
		let chance = chance.clamp(CHANCE_CLAMP, 1.0 - CHANCE_CLAMP);
		(total - if positive { chance.ln() } else { (1.0 - chance).ln() }, count + 1)
	});
	total / count.max(1) as f64
}

/// The weights that make the points likeliest, starting from `start`.
pub fn fit(points: &[Point], start: Vec<f64>) -> Vec<f64> {
	let size = start.len();
	let total_loss = |weights: &[f64]| -> f64 {
		points
			.iter()
			.map(|point| {
				let score = score(weights, &point.features);
				// ln(1 + e^score) - truth * score, written to stay finite for big scores.
				score.max(0.0) + (-score.abs()).exp().ln_1p() - f64::from(u8::from(point.positive)) * score
			})
			.sum()
	};
	let mut weights = start;
	for _ in 0..NEWTON_STEPS {
		let mut gradient = vec![0.0; size];
		let mut hessian = vec![vec![0.0; size]; size];
		for point in points {
			let predicted = chance(&weights, &point.features);
			let error = predicted - f64::from(u8::from(point.positive));
			let curvature = predicted * (1.0 - predicted);
			for ((slope, curvatures), &feature) in gradient.iter_mut().zip(&mut hessian).zip(&point.features) {
				*slope += error * feature;
				curvatures.iter_mut().zip(&point.features).for_each(|(each, &other)| *each += curvature * feature * other);
			}
		}
		let Some(step) = solve(hessian, gradient) else { break };
		let before = total_loss(&weights);
		let moved = |length: f64| -> Vec<f64> { weights.iter().zip(&step).map(|(weight, step)| weight - length * step).collect() };
		let mut length = 1.0;
		for _ in 0..STEP_HALVINGS {
			if total_loss(&moved(length)) <= before {
				break;
			}
			length /= 2.0;
		}
		weights = moved(length);
	}
	weights
}

/// Solves `matrix * x = vector` by Gaussian elimination, or None when the matrix is singular.
fn solve(mut matrix: Vec<Vec<f64>>, mut vector: Vec<f64>) -> Option<Vec<f64>> {
	let size = vector.len();
	for column in 0..size {
		let pivot = (column..size).max_by(|&a, &b| matrix[a][column].abs().total_cmp(&matrix[b][column].abs()))?;
		if matrix[pivot][column].abs() < f64::MIN_POSITIVE {
			return None;
		}
		matrix.swap(column, pivot);
		vector.swap(column, pivot);
		let (pivot_row, pivot_value) = (matrix[column].clone(), vector[column]);
		for row in column + 1..size {
			let factor = matrix[row][column] / pivot_row[column];
			matrix[row].iter_mut().zip(&pivot_row).skip(column).for_each(|(each, pivot)| *each -= factor * pivot);
			vector[row] -= factor * pivot_value;
		}
	}
	let mut solution = vec![0.0; size];
	for row in (0..size).rev() {
		let known: f64 = (row + 1..size).map(|column| matrix[row][column] * solution[column]).sum();
		solution[row] = (vector[row] - known) / matrix[row][row];
	}
	Some(solution)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn two_features_get_the_weights_that_made_the_data() {
		// Positive 90% of the time when the first feature is 1, and 20% of the time when the
		// second is, with a constant third feature.
		let points: Vec<Point> = (0..1000)
			.map(|index| {
				let (first, second) = (index % 2, (index / 2) % 2);
				let positive_share = match (first, second) {
					(1, 0) => 0.9,
					(0, 1) => 0.2,
					_ => 0.5,
				};
				let positive = ((index / 4) % 10) as f64 / 10.0 < positive_share;
				Point { features: vec![f64::from(first as u8), f64::from(second as u8), 1.0], positive }
			})
			.collect();
		let weights = fit(&points, vec![0.0; 3]);
		assert!((chance(&weights, &[1.0, 0.0, 1.0]) - 0.9).abs() < 0.05, "{weights:?}");
		assert!((chance(&weights, &[0.0, 1.0, 1.0]) - 0.2).abs() < 0.05, "{weights:?}");
	}
}

//! The few shapes most of the measurement error comes in. Measurements of one headphone
//! don't disagree point by point: a seal leak lowers the whole bass, a rig tilts the whole
//! treble. The top eigenvectors of the error covariance are those shapes, each scaled by the
//! square root of its eigenvalue, so it's in dB and its square sums to the variance it explains.

/// Rounds of subspace iteration. Plenty for the top 10 of a 384 point covariance.
const ITERATIONS: usize = 300;
/// Jacobi sweeps for the small eigenproblem at the end.
const JACOBI_SWEEPS: usize = 50;
/// A vector shrunk below this share of its length by removing earlier ones has nothing new.
const NOTHING_NEW: f64 = 1e-10;

/// The `count` largest shapes of `covariance`, largest first, each signed so it sums positive.
pub fn top_shapes(covariance: &[Vec<f64>], count: usize) -> Vec<Vec<f64>> {
	let size = covariance.len();
	let count = count.min(size);
	// Cosines make a start that's the same every run and already smooth like the answer.
	let mut basis: Vec<Vec<f64>> = (0..count)
		.map(|k| (0..size).map(|i| (std::f64::consts::PI * (k as f64 + 1.0) * (i as f64 + 0.5) / size as f64).cos()).collect())
		.collect();
	orthonormalize(&mut basis);
	for _ in 0..ITERATIONS {
		basis = basis.iter().map(|vector| multiply(covariance, vector)).collect();
		orthonormalize(&mut basis);
	}
	let projected: Vec<Vec<f64>> =
		basis.iter().map(|row| basis.iter().map(|column| dot(row, &multiply(covariance, column))).collect()).collect();
	let (values, vectors) = symmetric_eigen(projected);
	let mut order: Vec<usize> = (0..count).collect();
	order.sort_by(|&a, &b| values[b].total_cmp(&values[a]));
	order
		.into_iter()
		.map(|k| {
			let scale = values[k].max(0.0).sqrt();
			let mut shape: Vec<f64> = (0..size).map(|i| scale * (0..count).map(|j| vectors[j][k] * basis[j][i]).sum::<f64>()).collect();
			if shape.iter().sum::<f64>() < 0.0 {
				shape.iter_mut().for_each(|value| *value = -*value);
			}
			shape
		})
		.collect()
}

fn multiply(matrix: &[Vec<f64>], vector: &[f64]) -> Vec<f64> {
	matrix.iter().map(|row| dot(row, vector)).collect()
}

fn dot(a: &[f64], b: &[f64]) -> f64 {
	a.iter().zip(b).map(|(x, y)| x * y).sum()
}

/// Modified Gram-Schmidt, run twice per vector, since one pass loses orthogonality when a
/// vector is mostly along earlier ones. A vector with almost nothing left after that has no
/// new direction in it, only rounding noise along the earlier ones, so it becomes zero.
fn orthonormalize(vectors: &mut [Vec<f64>]) {
	for k in 0..vectors.len() {
		let original_length = dot(&vectors[k], &vectors[k]).sqrt();
		for j in (0..k).chain(0..k) {
			let along = dot(&vectors[k], &vectors[j]);
			let (before, rest) = vectors.split_at_mut(k);
			rest[0].iter_mut().zip(&before[j]).for_each(|(value, basis)| *value -= along * basis);
		}
		let length = dot(&vectors[k], &vectors[k]).sqrt();
		let scale = if length > original_length * NOTHING_NEW { 1.0 / length } else { 0.0 };
		vectors[k].iter_mut().for_each(|value| *value *= scale);
	}
}

/// Cyclic Jacobi: eigenvalues, and eigenvectors as columns (`vectors[row][column]`).
#[allow(clippy::needless_range_loop)] // Index loops read like the textbook algorithm.
fn symmetric_eigen(mut matrix: Vec<Vec<f64>>) -> (Vec<f64>, Vec<Vec<f64>>) {
	let size = matrix.len();
	let mut vectors: Vec<Vec<f64>> = (0..size).map(|i| (0..size).map(|j| if i == j { 1.0 } else { 0.0 }).collect()).collect();
	for _ in 0..JACOBI_SWEEPS {
		for p in 0..size {
			for q in p + 1..size {
				if matrix[p][q].abs() < 1e-15 {
					continue;
				}
				let theta = (matrix[q][q] - matrix[p][p]) / (2.0 * matrix[p][q]);
				let tangent = theta.signum() / (theta.abs() + (theta * theta + 1.0).sqrt());
				let tangent = if theta == 0.0 { 1.0 } else { tangent };
				let cosine = 1.0 / (tangent * tangent + 1.0).sqrt();
				let sine = tangent * cosine;
				for k in 0..size {
					let (kp, kq) = (matrix[k][p], matrix[k][q]);
					matrix[k][p] = cosine * kp - sine * kq;
					matrix[k][q] = sine * kp + cosine * kq;
				}
				for k in 0..size {
					let (pk, qk) = (matrix[p][k], matrix[q][k]);
					matrix[p][k] = cosine * pk - sine * qk;
					matrix[q][k] = sine * pk + cosine * qk;
				}
				for row in vectors.iter_mut() {
					let (rp, rq) = (row[p], row[q]);
					row[p] = cosine * rp - sine * rq;
					row[q] = sine * rp + cosine * rq;
				}
			}
		}
	}
	((0..size).map(|i| matrix[i][i]).collect(), vectors)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn finds_the_shapes_a_covariance_is_built_from() {
		let size = 40;
		let bass: Vec<f64> = (0..size).map(|i| if i < 10 { 3.0 } else { 0.0 }).collect();
		let treble: Vec<f64> = (0..size).map(|i| if i >= 30 { 1.0 } else { 0.0 }).collect();
		let covariance: Vec<Vec<f64>> = (0..size).map(|i| (0..size).map(|j| bass[i] * bass[j] + treble[i] * treble[j]).collect()).collect();
		let shapes = top_shapes(&covariance, 2);
		for (shape, expected) in shapes.iter().zip([&bass, &treble]) {
			shape.iter().zip(expected).for_each(|(got, want)| assert!((got - want).abs() < 1e-6, "{got} vs {want}"));
		}
	}
}

//! An in-place radix-2 FFT, enough for measuring and small enough to keep eq-core free of
//! dependencies.

use std::f64::consts::PI;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Complex {
	pub re: f64,
	pub im: f64,
}

impl Complex {
	pub fn new(re: f64, im: f64) -> Self {
		Self { re, im }
	}
	pub fn times(self, other: Complex) -> Complex {
		Complex::new(self.re * other.re - self.im * other.im, self.re * other.im + self.im * other.re)
	}
	pub fn conjugate(self) -> Complex {
		Complex::new(self.re, -self.im)
	}
	pub fn power(self) -> f64 {
		self.re * self.re + self.im * self.im
	}
	pub fn scaled(self, factor: f64) -> Complex {
		Complex::new(self.re * factor, self.im * factor)
	}
}

/// The FFT of `values` in place. Its length has to be a power of two. The inverse leaves out
/// the 1/N, so `inverse` of `forward` is N times the input.
pub fn transform(values: &mut [Complex], inverse: bool) {
	let length = values.len();
	assert!(length.is_power_of_two(), "the FFT needs a power of two");
	let bits = length.trailing_zeros();
	if bits == 0 {
		return;
	}
	for index in 0..length {
		let reversed = index.reverse_bits() >> (usize::BITS - bits);
		if reversed > index {
			values.swap(index, reversed);
		}
	}
	let sign = if inverse { 1.0 } else { -1.0 };
	let mut size = 2;
	while size <= length {
		let angle = sign * 2.0 * PI / size as f64;
		let step = Complex::new(angle.cos(), angle.sin());
		let half = size / 2;
		for start in (0..length).step_by(size) {
			let mut twiddle = Complex::new(1.0, 0.0);
			for offset in 0..half {
				let even = values[start + offset];
				let odd = values[start + offset + half].times(twiddle);
				values[start + offset] = Complex::new(even.re + odd.re, even.im + odd.im);
				values[start + offset + half] = Complex::new(even.re - odd.re, even.im - odd.im);
				twiddle = twiddle.times(step);
			}
		}
		size *= 2;
	}
}

/// Real samples zero-padded to `length` and transformed.
pub fn of_real(samples: &[f64], length: usize) -> Vec<Complex> {
	let mut values = vec![Complex::default(); length];
	for (value, &sample) in values.iter_mut().zip(samples) {
		value.re = sample;
	}
	transform(&mut values, false);
	values
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_sine_lands_in_its_bin_and_comes_back() {
		let length = 64;
		let samples: Vec<f64> = (0..length).map(|index| (2.0 * PI * 5.0 * index as f64 / length as f64).sin()).collect();
		let mut spectrum = of_real(&samples, length);
		let loudest = (0..length / 2).max_by(|&a, &b| spectrum[a].power().total_cmp(&spectrum[b].power())).unwrap();
		assert_eq!(loudest, 5);
		transform(&mut spectrum, true);
		for (index, &sample) in samples.iter().enumerate() {
			assert!((spectrum[index].re / length as f64 - sample).abs() < 1e-9);
		}
	}
}

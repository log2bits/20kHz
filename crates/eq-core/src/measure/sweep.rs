//! The exponential sine sweep that measuring plays. It spends the same time on every octave, so
//! its spectrum falls like pink noise, and distortion lands before the response once it's
//! deconvolved, where it can be cut out and read on its own (Farina's method).

use std::f64::consts::PI;

/// Starts below the audible range, so 20 Hz is measured cleanly rather than on the fade-in.
pub const SWEEP_FROM_HZ: f64 = 10.0;
/// Stops here, or just under the sample rate's limit when that's lower.
const SWEEP_TO_HZ: f64 = 22000.0;
const HIGHEST_SHARE_OF_NYQUIST: f64 = 0.96;
/// The fade-in is long, since a step at the start would ring at every frequency. The fade-out
/// is short, since the top of the sweep is near the edge anyway.
const FADE_IN_SECONDS: f64 = 0.05;
const FADE_OUT_SECONDS: f64 = 0.005;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sweep {
	pub seconds: f64,
	pub sample_rate: f64,
}

impl Sweep {
	pub fn new(seconds: f64, sample_rate: f64) -> Self {
		Self { seconds, sample_rate }
	}

	pub fn from_hz(&self) -> f64 {
		SWEEP_FROM_HZ
	}

	pub fn to_hz(&self) -> f64 {
		SWEEP_TO_HZ.min(HIGHEST_SHARE_OF_NYQUIST * self.sample_rate / 2.0)
	}

	/// Seconds per e-fold of frequency. A harmonic k lands `rate * ln(k)` seconds early.
	pub fn rate(&self) -> f64 {
		self.seconds / (self.to_hz() / self.from_hz()).ln()
	}

	pub fn length(&self) -> usize {
		(self.seconds * self.sample_rate).round() as usize
	}

	/// The sweep at full scale.
	pub fn samples(&self) -> Vec<f64> {
		let (from, rate, sample_rate) = (self.from_hz(), self.rate(), self.sample_rate);
		let length = self.length();
		(0..length)
			.map(|index| {
				let time = index as f64 / sample_rate;
				// The phase is the integral of the exponentially rising frequency.
				let phase = 2.0 * PI * from * rate * ((time / rate).exp() - 1.0);
				phase.sin() * fade(index, length, sample_rate)
			})
			.collect()
	}
}

fn fade(index: usize, length: usize, sample_rate: f64) -> f64 {
	let raised_cosine = |share: f64| 0.5 - 0.5 * (PI * share.clamp(0.0, 1.0)).cos();
	let fade_in = raised_cosine(index as f64 / (FADE_IN_SECONDS * sample_rate));
	let fade_out = raised_cosine((length - 1 - index) as f64 / (FADE_OUT_SECONDS * sample_rate));
	fade_in * fade_out
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn the_sweep_fits_the_sample_rate_and_fades_at_both_ends() {
		let sweep = Sweep::new(1.0, 44100.0);
		assert!(sweep.to_hz() < 22050.0);
		let samples = sweep.samples();
		assert_eq!(samples.len(), 44100);
		assert!(samples[0].abs() < 1e-9 && samples[samples.len() - 1].abs() < 1e-9);
		assert!(samples.iter().all(|sample| sample.abs() <= 1.0));
	}
}

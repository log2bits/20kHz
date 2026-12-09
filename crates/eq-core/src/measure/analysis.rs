//! A recorded sweep turned into what was measured: the response, the distortion at each
//! harmonic, and the noise. The recording is divided by the sweep in frequency, which gives the
//! impulse response with each harmonic's own response sitting before it, then each is cut out
//! with a window and read on a log grid.

use serde::{Deserialize, Serialize};

use super::calibration::MicCalibration;
use super::fft::{of_real, transform, Complex};
use super::sweep::Sweep;
use crate::grid::{interp_log_one, log_grid, AUDIBLE_MAX_HZ, AUDIBLE_MIN_HZ};

/// Points on the grid results come back on, 1/96 octave apart.
const GRID_POINTS: usize = 960;
/// The window starts this long before the impulse peak, to keep what leads it. A harmonic's
/// low end spreads out ahead of its spot, so its window starts earlier.
const LEAD_SECONDS: f64 = 0.001;
const HARMONIC_LEAD_SECONDS: f64 = 0.010;
/// The last share of the window fades out, so its edge doesn't ring.
const TAIL_FADE_SHARE: f64 = 0.2;
/// How hard dividing by the sweep is held back where the sweep has little energy, against the
/// sweep's peak power, inside its range and well outside it.
const IN_BAND_REGULARIZATION: f64 = 1e-6;
const OUT_OF_BAND_REGULARIZATION: f64 = 1.0;
/// How far past the sweep's ends, in octaves, regularization rises to its out of band level.
const BAND_EDGE_OCTAVES: f64 = 0.5;
/// Harmonics read, from the 2nd up to this one.
pub const HIGHEST_HARMONIC: usize = 5;
/// A harmonic's window stops short of the next one by this share of the gap.
const HARMONIC_GAP_SHARE: f64 = 0.8;
/// Noise is read from the quiet before the sweep, at most this long.
const NOISE_SECONDS: f64 = 0.25;
/// Noise stops this long before the sweep shows up, so the fade-in isn't counted.
const NOISE_MARGIN_SECONDS: f64 = 0.05;
const PERCENT: f64 = 100.0;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Measured {
	pub frequencies: Vec<f64>,
	/// dBFS the mic read for a full-scale sweep, or dB SPL with a calibration that gives the
	/// mic's sensitivity. NaN outside the sweep's range.
	pub response: Vec<f64>,
	/// Each harmonic's level against the response, in dB, from the 2nd on. NaN where the
	/// harmonic is past the sweep's top.
	pub harmonics: Vec<Vec<f64>>,
	/// All the harmonics together, as a percent of the response.
	pub distortion_percent: Vec<f64>,
	/// RMS levels in dBFS, of the quiet before the sweep and of the sweep as recorded.
	pub noise_dbfs: f64,
	pub level_dbfs: f64,
	/// From the start of the recording to the impulse peak, which is the lead plus the latency.
	pub delay_seconds: f64,
	pub spl_calibrated: bool,
}

pub struct Settings {
	/// How much of the impulse response after its peak the response comes from. Long enough
	/// for a room's modes, which ring for hundreds of milliseconds.
	pub window_seconds: f64,
	/// dB to add for the level the sweep was played at, like -12 for a sweep at -12 dBFS.
	pub sweep_level_db: f64,
}

pub fn analyze(recording: &[f64], sweep: &Sweep, settings: &Settings, calibration: Option<&MicCalibration>) -> Result<Measured, String> {
	if recording.len() < sweep.length() {
		return Err("the recording is shorter than the sweep".into());
	}
	let sample_rate = sweep.sample_rate;
	let impulse = impulse_response(recording, sweep);
	let peak = loudest(&impulse);
	let window_samples = (settings.window_seconds * sample_rate).round() as usize;
	let frequencies = log_grid(GRID_POINTS, AUDIBLE_MIN_HZ, AUDIBLE_MAX_HZ);
	let in_sweep = |frequency: f64| frequency >= sweep.from_hz() && frequency <= sweep.to_hz();

	let correction =
		|frequency: f64| calibration.map_or(0.0, |calibration| interp_log_one(&calibration.frequencies, &calibration.values, frequency));
	let spl_offset = calibration.and_then(MicCalibration::spl_offset);
	let fundamental = windowed_spectrum_db(&impulse, peak, LEAD_SECONDS, window_samples, sample_rate, &frequencies);
	let response: Vec<f64> =
		frequencies
			.iter()
			.zip(&fundamental)
			.map(|(&frequency, &db)| {
				if in_sweep(frequency) {
					db - correction(frequency) + settings.sweep_level_db + spl_offset.unwrap_or(0.0)
				} else {
					f64::NAN
				}
			})
			.collect();

	let harmonics: Vec<Vec<f64>> = (2..=HIGHEST_HARMONIC)
		.map(|harmonic| {
			let early = (sweep.rate() * (harmonic as f64).ln() * sample_rate).round() as usize;
			let gap = sweep.rate() * (harmonic as f64 / (harmonic - 1) as f64).ln() * sample_rate * HARMONIC_GAP_SHARE;
			let at = (peak + impulse.len() - early % impulse.len()) % impulse.len();
			let product =
				windowed_spectrum_db(&impulse, at, HARMONIC_LEAD_SECONDS, window_samples.min(gap as usize), sample_rate, &frequencies);
			frequencies
				.iter()
				.zip(&fundamental)
				.map(|(&frequency, &fundamental_db)| {
					let product_hz = frequency * harmonic as f64;
					if !in_sweep(frequency) || product_hz > sweep.to_hz() {
						return f64::NAN;
					}
					interp_log_one(&frequencies, &product, product_hz) - correction(product_hz) - (fundamental_db - correction(frequency))
				})
				.collect()
		})
		.collect();
	let distortion_percent = (0..frequencies.len())
		.map(|index| {
			let powers: Vec<f64> =
				harmonics.iter().map(|harmonic| harmonic[index]).filter(|db| db.is_finite()).map(|db| 10f64.powf(db / 10.0)).collect();
			if powers.is_empty() {
				f64::NAN
			} else {
				PERCENT * powers.iter().sum::<f64>().sqrt()
			}
		})
		.collect();

	let noise_end = peak.saturating_sub((NOISE_MARGIN_SECONDS * sample_rate) as usize).min(recording.len());
	let noise_start = noise_end.saturating_sub((NOISE_SECONDS * sample_rate) as usize);
	let sweep_end = (peak + sweep.length()).min(recording.len());
	Ok(Measured {
		frequencies,
		response,
		harmonics,
		distortion_percent,
		noise_dbfs: rms_db(&recording[noise_start..noise_end]),
		level_dbfs: rms_db(&recording[peak.min(sweep_end)..sweep_end]),
		delay_seconds: peak as f64 / sample_rate,
		spl_calibrated: spl_offset.is_some(),
	})
}

/// The recording divided by the sweep, back in time. Distortion products wrap around to the end.
fn impulse_response(recording: &[f64], sweep: &Sweep) -> Vec<f64> {
	let length = (recording.len() + sweep.length()).next_power_of_two();
	let recorded = of_real(recording, length);
	let played = of_real(&sweep.samples(), length);
	let peak_power = played.iter().map(|value| value.power()).fold(0.0, f64::max);
	let bin_hz = sweep.sample_rate / length as f64;
	let mut divided: Vec<Complex> = recorded
		.iter()
		.zip(&played)
		.enumerate()
		.map(|(bin, (&recorded, &played))| {
			let frequency = bin.min(length - bin) as f64 * bin_hz;
			let regularization = peak_power * regularization_at(frequency, sweep);
			recorded.times(played.conjugate()).scaled(1.0 / (played.power() + regularization))
		})
		.collect();
	transform(&mut divided, true);
	divided.iter().map(|value| value.re / length as f64).collect()
}

/// Low inside the sweep and rising smoothly past its ends, so bins it barely reached don't
/// blow up into noise.
fn regularization_at(frequency: f64, sweep: &Sweep) -> f64 {
	let octaves_out =
		if frequency <= 0.0 { f64::INFINITY } else { (sweep.from_hz() / frequency).log2().max((frequency / sweep.to_hz()).log2()) };
	if octaves_out <= 0.0 {
		return IN_BAND_REGULARIZATION;
	}
	let share = (octaves_out / BAND_EDGE_OCTAVES).min(1.0);
	let smooth = 0.5 - 0.5 * (std::f64::consts::PI * share).cos();
	IN_BAND_REGULARIZATION * (OUT_OF_BAND_REGULARIZATION / IN_BAND_REGULARIZATION).powf(smooth)
}

fn loudest(samples: &[f64]) -> usize {
	(0..samples.len()).max_by(|&a, &b| samples[a].abs().total_cmp(&samples[b].abs())).unwrap_or(0)
}

/// The spectrum of `window_samples` of `impulse` from `lead_seconds` before `start`, wrapping
/// around, faded at both ends, in dB on `frequencies`.
fn windowed_spectrum_db(
	impulse: &[f64],
	start: usize,
	lead_seconds: f64,
	window_samples: usize,
	sample_rate: f64,
	frequencies: &[f64],
) -> Vec<f64> {
	let lead = (lead_seconds * sample_rate).round() as usize;
	let total = lead + window_samples.max(1);
	let fade_from = total - (total as f64 * TAIL_FADE_SHARE) as usize;
	let first = (start + impulse.len() - lead % impulse.len()) % impulse.len();
	let taken: Vec<f64> = (0..total)
		.map(|offset| {
			let sample = impulse[(first + offset) % impulse.len()];
			let gain = if offset < lead {
				0.5 - 0.5 * (std::f64::consts::PI * offset as f64 / lead as f64).cos()
			} else if offset >= fade_from {
				0.5 + 0.5 * (std::f64::consts::PI * (offset - fade_from) as f64 / (total - fade_from) as f64).cos()
			} else {
				1.0
			};
			sample * gain
		})
		.collect();
	let length = (2 * total).next_power_of_two();
	let spectrum = of_real(&taken, length);
	let bin_hz = sample_rate / length as f64;
	on_log_grid(&spectrum[..length / 2], bin_hz, frequencies)
}

/// Bin powers averaged into each grid point's share of the axis, or read between the two
/// nearest bins where a share holds none.
fn on_log_grid(spectrum: &[Complex], bin_hz: f64, frequencies: &[f64]) -> Vec<f64> {
	let edge = |index: usize| -> f64 {
		match index {
			0 => frequencies[0] * (frequencies[0] / frequencies[1]).sqrt(),
			_ if index == frequencies.len() => frequencies[index - 1] * (frequencies[index - 1] / frequencies[index - 2]).sqrt(),
			_ => (frequencies[index - 1] * frequencies[index]).sqrt(),
		}
	};
	(0..frequencies.len())
		.map(|index| {
			let (low, high) = (edge(index), edge(index + 1));
			let first = (low / bin_hz).ceil() as usize;
			let last = ((high / bin_hz).floor() as usize).min(spectrum.len() - 1);
			let power = if first <= last {
				spectrum[first..=last].iter().map(|value| value.power()).sum::<f64>() / (last - first + 1) as f64
			} else {
				let position = (frequencies[index] / bin_hz).min((spectrum.len() - 2) as f64);
				let below = position.floor() as usize;
				let share = position - below as f64;
				spectrum[below].power() * (1.0 - share) + spectrum[below + 1].power() * share
			};
			10.0 * power.max(f64::MIN_POSITIVE).log10()
		})
		.collect()
}

fn rms_db(samples: &[f64]) -> f64 {
	if samples.is_empty() {
		return f64::NAN;
	}
	let mean_square = samples.iter().map(|sample| sample * sample).sum::<f64>() / samples.len() as f64;
	10.0 * mean_square.max(f64::MIN_POSITIVE).log10()
}

#[cfg(test)]
mod tests {
	use super::*;

	const SAMPLE_RATE: f64 = 48000.0;
	const LEAD: usize = 12000;
	const TAIL: usize = 24000;

	fn record(sweep: &Sweep, mut system: impl FnMut(&[f64]) -> Vec<f64>) -> Vec<f64> {
		let mut played = vec![0.0; LEAD];
		played.extend(sweep.samples());
		played.extend(vec![0.0; TAIL]);
		system(&played)
	}

	fn settings() -> Settings {
		Settings { window_seconds: 0.3, sweep_level_db: 0.0 }
	}

	fn at(measured: &Measured, values: &[f64], frequency: f64) -> f64 {
		interp_log_one(&measured.frequencies, values, frequency)
	}

	#[test]
	fn a_plain_gain_and_delay_measure_flat_at_that_gain() {
		let sweep = Sweep::new(2.0, SAMPLE_RATE);
		let delay = 480;
		let recording = record(&sweep, |played| {
			let mut out = vec![0.0; delay];
			out.extend(played.iter().map(|sample| sample * 0.5));
			out
		});
		let measured = analyze(&recording, &sweep, &settings(), None).unwrap();
		for frequency in [30.0, 100.0, 1000.0, 10000.0, 18000.0] {
			let db = at(&measured, &measured.response, frequency);
			assert!((db - 20.0 * 0.5f64.log10()).abs() < 0.2, "{frequency} Hz read {db}");
		}
		assert!((measured.delay_seconds - (LEAD + delay) as f64 / SAMPLE_RATE).abs() < 1e-3);
	}

	#[test]
	fn an_echo_shows_up_as_comb_ripple() {
		let sweep = Sweep::new(2.0, SAMPLE_RATE);
		// An echo 2 ms late at half level: peaks at multiples of 500 Hz, dips halfway between.
		let echo = 96;
		let recording = record(&sweep, |played| {
			(0..played.len() + echo)
				.map(|index| {
					played.get(index).copied().unwrap_or(0.0)
						+ 0.5 * index.checked_sub(echo).and_then(|early| played.get(early)).copied().unwrap_or(0.0)
				})
				.collect()
		});
		let measured = analyze(&recording, &sweep, &settings(), None).unwrap();
		let peak = at(&measured, &measured.response, 1000.0);
		let dip = at(&measured, &measured.response, 1250.0);
		assert!((peak - 20.0 * 1.5f64.log10()).abs() < 0.5, "peak {peak}");
		assert!(dip < -4.0, "dip {dip}");
	}

	#[test]
	fn second_harmonic_distortion_reads_at_its_level() {
		let sweep = Sweep::new(2.0, SAMPLE_RATE);
		// y = x + a x^2 makes a 2nd harmonic at a/2 of the fundamental for a full-scale sine.
		let strength = 0.02;
		let recording = record(&sweep, |played| played.iter().map(|&sample| sample + strength * sample * sample).collect());
		let measured = analyze(&recording, &sweep, &settings(), None).unwrap();
		let expected = 20.0 * (strength / 2.0f64).log10();
		for frequency in [30.0, 100.0, 1000.0, 5000.0] {
			let db = at(&measured, &measured.harmonics[0], frequency);
			assert!((db - expected).abs() < 1.0, "{frequency} Hz: 2nd harmonic {db} dB, expected {expected}");
			let percent = at(&measured, &measured.distortion_percent, frequency);
			assert!((percent - strength / 2.0 * PERCENT).abs() < 0.2, "{frequency} Hz: {percent}%");
		}
	}

	#[test]
	fn calibration_comes_off_and_sets_spl() {
		let sweep = Sweep::new(1.0, SAMPLE_RATE);
		let recording = record(&sweep, |played| played.to_vec());
		let calibration =
			MicCalibration { frequencies: vec![20.0, 20000.0], values: vec![2.0, 2.0], sensitivity_dbfs: Some(-20.0), serial: None };
		let measured = analyze(&recording, &sweep, &Settings { window_seconds: 0.3, sweep_level_db: -12.0 }, Some(&calibration)).unwrap();
		let db = at(&measured, &measured.response, 1000.0);
		assert!((db - (0.0 - 2.0 - 12.0 + 114.0)).abs() < 0.2, "{db}");
		assert!(measured.spl_calibrated);
	}

	#[test]
	fn noise_before_the_sweep_is_read() {
		let sweep = Sweep::new(1.0, SAMPLE_RATE);
		let mut seed = 1u64;
		let recording = record(&sweep, |played| {
			played
				.iter()
				.map(|&sample| {
					seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
					sample + 0.001 * ((seed >> 33) as f64 / (1u64 << 31) as f64 - 0.5) * 2.0
				})
				.collect()
		});
		let measured = analyze(&recording, &sweep, &settings(), None).unwrap();
		// Uniform noise of +-0.001 has an RMS of 0.001/sqrt(3), about -64.8 dBFS.
		assert!((measured.noise_dbfs + 64.8).abs() < 1.0, "{}", measured.noise_dbfs);
		assert!((measured.level_dbfs + 3.0).abs() < 0.5, "{}", measured.level_dbfs);
	}
}

//! How far from the target a response may land, and how the fit weighs each frequency.
//!
//! A `Ramp` is a hand-made band. The fit divides each miss by it, so it weighs each frequency
//! by 1 / half_width^2, and the report counts a point outside when it misses by more.
//!
//! A `Spread` is worked out from data: the SD, at each frequency, of the error no EQ can take
//! out. That's how far the real unit may sit from the curve the fit got, and how far one
//! listener's ears move the result from the rig's. For one listener and unit, with the EQ `g`,
//! the expected squared miss at a frequency is
//!
//! `E[(response + error + g - target)^2] = (response + g - target)^2 + sd^2`
//!
//! since the error has mean 0 and doesn't depend on the EQ. The `sd^2` is the same whatever
//! the EQ does, so it doesn't change which EQ is best, and dividing each frequency by its own
//! SD would be wrong twice over. The measurement's share is already in the curve the fit gets,
//! when that's the likeliest response, which leans toward the typical product exactly where
//! sites disagree. And the ears' share would give up on the treble for being unknowable, when
//! taking out a miss there helps the average listener as much as anywhere. So a spread fits
//! every frequency alike, in units of its RMS over the fitted points: the cost is the mean
//! squared miss over the mean variance nobody can remove. A bigger spread makes the same miss
//! count for less against keeping the EQ simple. The report still measures each point against
//! its own SD, so "outside" means a miss bigger than what the unit and the ears change anyway.

use crate::grid::interp_log_one;
use serde::{Deserialize, Serialize};

/// Untagged, so a job tells the shapes apart by their fields, and old jobs with ramp fields
/// still load.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Tolerance {
	/// `base_db` up to `widen_from_hz`, growing in log frequency to `wide_db` at `widen_to_hz`.
	Ramp { base_db: f64, wide_db: f64, widen_from_hz: f64, widen_to_hz: f64 },
	/// The SD of what no EQ removes, at each of `frequencies`, interpolated on log frequency
	/// and held flat past the ends.
	Spread { frequencies: Vec<f64>, sd_db: Vec<f64> },
}

impl Tolerance {
	/// The hand-picked band the prototype used, for when there's no data on the spread. 5128
	/// treble shifts with fit and unit, so it isn't worth chasing as tightly as the mids.
	pub const PROTOTYPE_RAMP: Tolerance = Tolerance::Ramp { base_db: 1.5, wide_db: 3.0, widen_from_hz: 6000.0, widen_to_hz: 16000.0 };

	/// The band's half-width at a frequency, in dB. The report counts misses past it.
	pub fn at(&self, frequency: f64) -> f64 {
		match self {
			Tolerance::Ramp { base_db, wide_db, widen_from_hz, widen_to_hz } => {
				let (low, high) = (widen_from_hz.ln(), widen_to_hz.ln());
				let t = ((frequency.ln() - low) / (high - low)).clamp(0.0, 1.0);
				base_db + t * (wide_db - base_db)
			}
			Tolerance::Spread { frequencies, sd_db } => interp_log_one(frequencies, sd_db, frequency),
		}
	}

	/// What the fit divides each miss by, given the band's half-widths and each point's share
	/// of the fit, which sum to 1. A ramp weighs each point by its own width. A spread weighs
	/// every point alike, by its RMS, for the reason at the top of this file.
	pub fn fit_widths(&self, half_widths: &[f64], shares: &[f64]) -> Vec<f64> {
		match self {
			Tolerance::Ramp { .. } => half_widths.to_vec(),
			Tolerance::Spread { .. } => {
				let mean_variance: f64 = half_widths.iter().zip(shares).map(|(width, share)| share * width * width).sum();
				vec![mean_variance.sqrt(); half_widths.len()]
			}
		}
	}

	/// The RMS spread over `frequencies`, for a spread. None for a ramp, which isn't an SD.
	pub fn rms_spread(&self, frequencies: &[f64]) -> Option<f64> {
		match self {
			Tolerance::Ramp { .. } => None,
			Tolerance::Spread { .. } if frequencies.is_empty() => None,
			Tolerance::Spread { .. } => Some((frequencies.iter().map(|&f| self.at(f).powi(2)).sum::<f64>() / frequencies.len() as f64).sqrt()),
		}
	}

	/// Why the solver can't use it, if it can't. Every width has to be above 0, since misses
	/// are divided by it.
	pub fn check(&self) -> Result<(), String> {
		match self {
			Tolerance::Ramp { base_db, wide_db, widen_from_hz, widen_to_hz } => {
				if !(*base_db > 0.0 && *wide_db > 0.0) {
					return Err("the tolerance has to be above 0 dB".into());
				}
				if !(*widen_from_hz > 0.0 && widen_to_hz > widen_from_hz) {
					return Err("the tolerance has to widen over a rising frequency range".into());
				}
			}
			Tolerance::Spread { frequencies, sd_db } => {
				if frequencies.is_empty() || frequencies.len() != sd_db.len() {
					return Err("the spread needs one SD per frequency, and at least one".into());
				}
				if !(frequencies[0] > 0.0 && frequencies.windows(2).all(|pair| pair[1] > pair[0])) {
					return Err("the spread's frequencies have to be above 0 and rising".into());
				}
				if !sd_db.iter().all(|&sd| sd > 0.0 && sd.is_finite()) {
					return Err("the spread has to be above 0 dB everywhere".into());
				}
			}
		}
		Ok(())
	}
}

impl Default for Tolerance {
	fn default() -> Tolerance {
		Tolerance::PROTOTYPE_RAMP
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn old_ramp_json_still_loads() {
		let json = r#"{"base_db":1.5,"wide_db":3.0,"widen_from_hz":6000,"widen_to_hz":16000}"#;
		assert_eq!(serde_json::from_str::<Tolerance>(json).unwrap(), Tolerance::PROTOTYPE_RAMP);
	}

	#[test]
	fn a_spread_interpolates_on_log_frequency() {
		let json = r#"{"frequencies":[100,10000],"sd_db":[1,3]}"#;
		let tolerance: Tolerance = serde_json::from_str(json).unwrap();
		assert!(tolerance.check().is_ok());
		// 1 kHz is halfway from 100 Hz to 10 kHz in log frequency.
		assert!((tolerance.at(1000.0) - 2.0).abs() < 1e-9);
		assert_eq!(tolerance.at(20.0), 1.0);
		assert_eq!(tolerance.at(20000.0), 3.0);
		assert_eq!(serde_json::from_str::<Tolerance>(&serde_json::to_string(&tolerance).unwrap()).unwrap(), tolerance);
	}

	#[test]
	fn a_spread_fits_every_point_alike_at_its_rms() {
		let spread = Tolerance::Spread { frequencies: vec![100.0, 10000.0], sd_db: vec![1.0, 3.0] };
		let widths = spread.fit_widths(&[1.0, 3.0], &[0.5, 0.5]);
		// sqrt((1 + 9) / 2)
		assert_eq!(widths, vec![5f64.sqrt(); 2]);
		assert_eq!(Tolerance::PROTOTYPE_RAMP.fit_widths(&[1.0, 3.0], &[0.5, 0.5]), vec![1.0, 3.0]);
	}

	#[test]
	fn a_spread_the_solver_cant_divide_by_is_refused() {
		let refused = |frequencies: Vec<f64>, sd_db: Vec<f64>| Tolerance::Spread { frequencies, sd_db }.check().is_err();
		assert!(refused(vec![], vec![]));
		assert!(refused(vec![100.0, 1000.0], vec![1.0]));
		assert!(refused(vec![1000.0, 100.0], vec![1.0, 1.0]));
		assert!(refused(vec![100.0, 1000.0], vec![1.0, 0.0]));
	}
}

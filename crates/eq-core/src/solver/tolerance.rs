//! How far from the target a response may land, per frequency, before it counts as a miss. The
//! solver divides the miss by this half-width, so it works as an SD: each frequency is weighted
//! by 1 / half_width^2.

use crate::grid::interp_log_one;
use serde::{Deserialize, Serialize};

/// Half-width of the band around a target, in dB. Untagged, so a job tells the shapes apart by
/// their fields, and old jobs with ramp fields still load.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Tolerance {
	/// `base_db` up to `widen_from_hz`, growing in log frequency to `wide_db` at `widen_to_hz`.
	Ramp { base_db: f64, wide_db: f64, widen_from_hz: f64, widen_to_hz: f64 },
	/// A half-width at each of `frequencies`, interpolated on log frequency and held flat past
	/// the ends. For one worked out from data, like the spread of a headphone's measurements
	/// and of listeners' ears.
	PerFrequency { frequencies: Vec<f64>, half_width_db: Vec<f64> },
}

impl Tolerance {
	/// The hand-picked band the prototype used. 5128 treble shifts with fit and unit, so it
	/// isn't worth chasing as tightly as the mids.
	pub const PROTOTYPE_RAMP: Tolerance = Tolerance::Ramp { base_db: 1.5, wide_db: 3.0, widen_from_hz: 6000.0, widen_to_hz: 16000.0 };

	pub fn at(&self, frequency: f64) -> f64 {
		match self {
			Tolerance::Ramp { base_db, wide_db, widen_from_hz, widen_to_hz } => {
				let (low, high) = (widen_from_hz.ln(), widen_to_hz.ln());
				let t = ((frequency.ln() - low) / (high - low)).clamp(0.0, 1.0);
				base_db + t * (wide_db - base_db)
			}
			Tolerance::PerFrequency { frequencies, half_width_db } => interp_log_one(frequencies, half_width_db, frequency),
		}
	}

	/// Why the solver can't use it, if it can't. Every half-width has to be above 0, since the
	/// miss is divided by it.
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
			Tolerance::PerFrequency { frequencies, half_width_db } => {
				if frequencies.is_empty() || frequencies.len() != half_width_db.len() {
					return Err("the tolerance needs one half-width per frequency, and at least one".into());
				}
				if !(frequencies[0] > 0.0 && frequencies.windows(2).all(|pair| pair[1] > pair[0])) {
					return Err("the tolerance's frequencies have to be above 0 and rising".into());
				}
				if !half_width_db.iter().all(|&width| width > 0.0 && width.is_finite()) {
					return Err("the tolerance has to be above 0 dB everywhere".into());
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
	fn per_frequency_interpolates_on_log_frequency() {
		let json = r#"{"frequencies":[100,10000],"half_width_db":[1,3]}"#;
		let tolerance: Tolerance = serde_json::from_str(json).unwrap();
		assert!(tolerance.check().is_ok());
		// 1 kHz is halfway from 100 Hz to 10 kHz in log frequency.
		assert!((tolerance.at(1000.0) - 2.0).abs() < 1e-9);
		assert_eq!(tolerance.at(20.0), 1.0);
		assert_eq!(tolerance.at(20000.0), 3.0);
		assert_eq!(serde_json::from_str::<Tolerance>(&serde_json::to_string(&tolerance).unwrap()).unwrap(), tolerance);
	}

	#[test]
	fn a_per_frequency_tolerance_the_solver_cant_divide_by_is_refused() {
		let refused = |frequencies: Vec<f64>, half_width_db: Vec<f64>| Tolerance::PerFrequency { frequencies, half_width_db }.check().is_err();
		assert!(refused(vec![], vec![]));
		assert!(refused(vec![100.0, 1000.0], vec![1.0]));
		assert!(refused(vec![1000.0, 100.0], vec![1.0, 1.0]));
		assert!(refused(vec![100.0, 1000.0], vec![1.0, 0.0]));
	}
}

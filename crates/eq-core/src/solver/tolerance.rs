//! How far from the target a response may land, and how the fit weighs each frequency.
//!
//! The band is `base_db` up to `widen_from_hz`, growing in log frequency to `wide_db` at
//! `widen_to_hz`. The fit divides each miss by it, so it weighs each frequency by
//! 1 / half_width^2, and the report counts a point outside when it misses by more. A flat band
//! fits every frequency alike, and a narrower one fits harder against keeping the EQ simple.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Tolerance {
	pub base_db: f64,
	pub wide_db: f64,
	pub widen_from_hz: f64,
	pub widen_to_hz: f64,
}

impl Tolerance {
	/// The hand-picked band the prototype used. 5128 treble shifts with fit and unit, so it
	/// isn't worth chasing as tightly as the mids.
	pub const PROTOTYPE_RAMP: Tolerance = Tolerance { base_db: 1.5, wide_db: 3.0, widen_from_hz: 6000.0, widen_to_hz: 16000.0 };

	/// The same width everywhere.
	pub fn flat(width_db: f64) -> Tolerance {
		Tolerance { base_db: width_db, wide_db: width_db, ..Tolerance::PROTOTYPE_RAMP }
	}

	/// The band's half-width at a frequency, in dB.
	pub fn at(&self, frequency: f64) -> f64 {
		let (low, high) = (self.widen_from_hz.ln(), self.widen_to_hz.ln());
		let t = ((frequency.ln() - low) / (high - low)).clamp(0.0, 1.0);
		self.base_db + t * (self.wide_db - self.base_db)
	}

	/// Why the solver can't use it, if it can't. Every width has to be above 0, since misses
	/// are divided by it.
	pub fn check(&self) -> Result<(), String> {
		if !(self.base_db > 0.0 && self.wide_db > 0.0) {
			return Err("the tolerance has to be above 0 dB".into());
		}
		if !(self.widen_from_hz > 0.0 && self.widen_to_hz > self.widen_from_hz) {
			return Err("the tolerance has to widen over a rising frequency range".into());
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
	fn a_flat_band_is_the_same_everywhere() {
		let flat = Tolerance::flat(1.0);
		assert!(flat.check().is_ok());
		assert_eq!(flat.at(20.0), flat.at(20000.0));
	}
}

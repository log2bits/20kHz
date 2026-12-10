//! A frequency response curve and the metadata that travels with it.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rig {
	Bk5128,
	Iec711,
	Gras43ag,
	Gras45ca,
	Gras45cc,
	#[default]
	Other,
}

impl Rig {
	/// The scraper's rig ids as rigs. KEMAR pinnae and unknown rigs are `Other`.
	pub fn from_scraper_id(id: &str) -> Rig {
		match id {
			"iec-60318-4" => Rig::Iec711,
			"bk-5128" => Rig::Bk5128,
			"gras-43ag" => Rig::Gras43ag,
			_ => Rig::Other,
		}
	}
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceKind {
	#[default]
	OverEar,
	Iem,
	/// Speakers in a room, measured with a mic. They have no DF and no ears.
	Speaker,
}

/// Whether a curve still includes the ear and rig response, or has had a DF curve removed.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Domain {
	#[default]
	Raw,
	Compensated,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Channel {
	Left,
	Right,
	#[default]
	Average,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CurveMeta {
	pub name: String,
	pub rig: Rig,
	pub domain: Domain,
	pub kind: DeviceKind,
	pub channel: Channel,
	/// Pads or tips used for the measurement.
	pub coupling: String,
	pub source: String,
	pub measurer: String,
	pub date: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Curve {
	/// Hz, strictly increasing.
	pub frequencies: Vec<f64>,
	/// dB, same length as `frequencies`.
	pub values: Vec<f64>,
	#[serde(default)]
	pub meta: CurveMeta,
	/// Steps that produced this curve, oldest first, like "minus 5128 DF" or "1 ERB smoothed".
	#[serde(default)]
	pub history: Vec<String>,
}

impl Curve {
	/// Builds a curve from unsorted pairs. Sorts by frequency, drops non-positive or non-finite
	/// frequencies and non-finite values, and keeps the first of any duplicate frequencies.
	pub fn from_pairs(name: &str, mut pairs: Vec<(f64, f64)>) -> Curve {
		pairs.retain(|(frequency, value)| frequency.is_finite() && *frequency > 0.0 && value.is_finite());
		pairs.sort_by(|a, b| a.0.total_cmp(&b.0));
		pairs.dedup_by(|later, earlier| later.0 == earlier.0);
		let (frequencies, values) = pairs.into_iter().unzip();
		Curve { frequencies, values, meta: CurveMeta { name: name.to_string(), ..Default::default() }, history: Vec::new() }
	}

	pub fn len(&self) -> usize {
		self.frequencies.len()
	}

	pub fn is_empty(&self) -> bool {
		self.frequencies.is_empty()
	}

	/// Value at `frequency`, linearly interpolated on log frequency and held flat past the ends.
	pub fn value_at(&self, frequency: f64) -> f64 {
		crate::grid::interp_log_one(&self.frequencies, &self.values, frequency)
	}

	/// Same curve sampled at `frequencies`.
	pub fn resampled(&self, frequencies: &[f64]) -> Curve {
		Curve {
			frequencies: frequencies.to_vec(),
			values: crate::grid::interp_log(frequencies, &self.frequencies, &self.values),
			meta: self.meta.clone(),
			history: self.history.clone(),
		}
	}

	/// Copy with new values and one more history step.
	pub fn derived(&self, values: Vec<f64>, step: impl Into<String>) -> Curve {
		let mut history = self.history.clone();
		history.push(step.into());
		Curve { frequencies: self.frequencies.clone(), values, meta: self.meta.clone(), history }
	}
}

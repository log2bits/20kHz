//! Device profiles: the filter limits an EQ app imposes, like Nothing X's 8 fixed bands.

use crate::filter::FilterType;
use crate::solver::Volume;
use serde::{Deserialize, Serialize};

/// Allowed values for one filter parameter. In JSON: `[min, max]` is continuous,
/// `[min, max, step]` is quantized, and `{"values": [...]}` is a fixed list.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(from = "RangeJson", into = "RangeJson")]
pub enum ValueRange {
	Continuous { min: f64, max: f64 },
	Stepped { min: f64, max: f64, step: f64 },
	List(Vec<f64>),
}

#[derive(Serialize, Deserialize)]
#[serde(untagged)]
enum RangeJson {
	Bounds(Vec<f64>),
	List { values: Vec<f64> },
}

impl From<RangeJson> for ValueRange {
	fn from(json: RangeJson) -> ValueRange {
		match json {
			RangeJson::Bounds(v) if v.len() >= 3 && v[2] > 0.0 => ValueRange::Stepped { min: v[0], max: v[1], step: v[2] },
			RangeJson::Bounds(v) if v.len() >= 2 => ValueRange::Continuous { min: v[0], max: v[1] },
			RangeJson::Bounds(v) => {
				ValueRange::Continuous { min: v.first().copied().unwrap_or(0.0), max: v.first().copied().unwrap_or(0.0) }
			}
			RangeJson::List { mut values } => {
				values.sort_by(f64::total_cmp);
				values.dedup();
				ValueRange::List(values)
			}
		}
	}
}

impl From<ValueRange> for RangeJson {
	fn from(range: ValueRange) -> RangeJson {
		match range {
			ValueRange::Continuous { min, max } => RangeJson::Bounds(vec![min, max]),
			ValueRange::Stepped { min, max, step } => RangeJson::Bounds(vec![min, max, step]),
			ValueRange::List(values) => RangeJson::List { values },
		}
	}
}

impl ValueRange {
	pub fn min(&self) -> f64 {
		match self {
			ValueRange::Continuous { min, .. } | ValueRange::Stepped { min, .. } => *min,
			ValueRange::List(values) => values.first().copied().unwrap_or(0.0),
		}
	}

	pub fn max(&self) -> f64 {
		match self {
			ValueRange::Continuous { max, .. } | ValueRange::Stepped { max, .. } => *max,
			ValueRange::List(values) => values.last().copied().unwrap_or(0.0),
		}
	}

	pub fn is_quantized(&self) -> bool {
		!matches!(self, ValueRange::Continuous { .. })
	}

	/// Nearest allowed value.
	pub fn snap(&self, value: f64) -> f64 {
		match self {
			ValueRange::Continuous { min, max } => value.clamp(*min, *max),
			ValueRange::Stepped { min, max, step } => ((value / step).round() * step).clamp(*min, *max),
			ValueRange::List(values) => *values.iter().min_by(|a, b| (*a - value).abs().total_cmp(&(*b - value).abs())).unwrap_or(&value),
		}
	}

	/// The allowed value `steps` positions away from `value` (which should already be snapped).
	/// For continuous ranges a "step" is `fallback_step`.
	pub fn neighbor(&self, value: f64, steps: i32, fallback_step: f64) -> f64 {
		match self {
			ValueRange::Continuous { .. } => self.snap(value + steps as f64 * fallback_step),
			ValueRange::Stepped { step, .. } => self.snap(value + steps as f64 * step),
			ValueRange::List(values) => {
				let index = values.iter().position(|v| (v - value).abs() < 1e-9).unwrap_or(0) as i32;
				values[(index + steps).clamp(0, values.len() as i32 - 1) as usize]
			}
		}
	}
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SlotType {
	Peak,
	LowShelf,
	HighShelf,
}

impl SlotType {
	/// The slot type that holds this filter, if any does.
	pub fn from_filter_type(filter_type: FilterType) -> Option<SlotType> {
		match filter_type {
			FilterType::Peak => Some(SlotType::Peak),
			FilterType::LowShelf => Some(SlotType::LowShelf),
			FilterType::HighShelf => Some(SlotType::HighShelf),
			FilterType::LowPass | FilterType::HighPass => None,
		}
	}
}

impl From<SlotType> for FilterType {
	fn from(slot: SlotType) -> FilterType {
		match slot {
			SlotType::Peak => FilterType::Peak,
			SlotType::LowShelf => FilterType::LowShelf,
			SlotType::HighShelf => FilterType::HighShelf,
		}
	}
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Slot {
	#[serde(rename = "type")]
	pub slot_type: SlotType,
	/// Hz.
	pub fc: ValueRange,
	/// dB.
	pub gain: ValueRange,
	pub q: ValueRange,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Slots {
	PerSlot(Vec<Slot>),
	Uniform {
		count: usize,
		#[serde(flatten)]
		slot: Slot,
	},
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct DeviceProfile {
	pub name: String,
	#[serde(default = "default_sample_rate")]
	pub sample_rate: f64,
	/// Whether the app has a preamp (a global gain we can lower to make room for boosts).
	#[serde(default)]
	pub preamp: bool,
	/// Highest the summed EQ may go, in dB.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub max_boost: Option<f64>,
	/// The volume setting that suits the software, for one that handles loudness itself. The
	/// solver goes by the request's own volume option, so this is only a starting choice.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub volume: Option<Volume>,
	/// Types the user may switch any slot to, for apps that let you pick a filter's type.
	/// Empty when every slot's type is fixed.
	#[serde(default, skip_serializing_if = "Vec::is_empty")]
	pub type_choices: Vec<SlotType>,
	/// Keep the filters in slot order. By default, slots with the same limits are listed by
	/// frequency in the answer, with unused ones last.
	#[serde(default, skip_serializing_if = "std::ops::Not::not")]
	pub keep_order: bool,
	/// Where the limits came from and how sure they are.
	#[serde(default, skip_serializing_if = "String::is_empty")]
	pub notes: String,
	pub slots: Slots,
}

fn default_sample_rate() -> f64 {
	crate::filter::DEFAULT_SAMPLE_RATE
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProfileError(pub String);

impl std::fmt::Display for ProfileError {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		f.write_str(&self.0)
	}
}

impl std::error::Error for ProfileError {}

impl DeviceProfile {
	pub fn from_json(text: &str) -> Result<DeviceProfile, ProfileError> {
		let profile: DeviceProfile = serde_json::from_str(text).map_err(|e| ProfileError(format!("bad profile JSON: {e}")))?;
		profile.validate()?;
		Ok(profile)
	}

	pub fn to_json(&self) -> String {
		serde_json::to_string_pretty(self).expect("profiles always serialize")
	}

	/// Every slot, with uniform profiles expanded.
	pub fn slots(&self) -> Vec<Slot> {
		match &self.slots {
			Slots::PerSlot(slots) => slots.clone(),
			Slots::Uniform { count, slot } => vec![slot.clone(); *count],
		}
	}

	/// Changes the filter count of a uniform profile. Per-slot profiles have a fixed count.
	pub fn with_filter_count(&self, count: usize) -> Result<DeviceProfile, ProfileError> {
		match &self.slots {
			Slots::Uniform { slot, .. } => Ok(DeviceProfile { slots: Slots::Uniform { count, slot: slot.clone() }, ..self.clone() }),
			Slots::PerSlot(_) => Err(ProfileError(format!("{} has a fixed set of slots", self.name))),
		}
	}

	/// Switches one slot's type. A uniform profile becomes per-slot, keeping the slot order.
	/// The limits stay, since an app's limits don't change with the type. The solver's fit
	/// limits keep a free shelf's Q sensible.
	pub fn with_slot_type(&self, index: usize, slot_type: SlotType) -> Result<DeviceProfile, ProfileError> {
		if !self.type_choices.contains(&slot_type) {
			return Err(ProfileError(format!("{} doesn't offer that filter type", self.name)));
		}
		let mut slots = self.slots();
		let slot = slots.get_mut(index).ok_or_else(|| ProfileError(format!("{} has no filter {}", self.name, index + 1)))?;
		slot.slot_type = slot_type;
		Ok(DeviceProfile { slots: Slots::PerSlot(slots), ..self.clone() })
	}

	pub fn validate(&self) -> Result<(), ProfileError> {
		let slots = self.slots();
		if slots.is_empty() {
			return Err(ProfileError(format!("{}: no filter slots", self.name)));
		}
		if self.sample_rate.is_nan() || self.sample_rate <= 0.0 {
			return Err(ProfileError(format!("{}: bad sample rate", self.name)));
		}
		for (i, slot) in slots.iter().enumerate() {
			let number = i + 1;
			for (label, range) in [("fc", &slot.fc), ("gain", &slot.gain), ("q", &slot.q)] {
				if range.min() > range.max() || !range.min().is_finite() || !range.max().is_finite() {
					return Err(ProfileError(format!("slot {number}: {label} range is empty")));
				}
				if let ValueRange::List(values) = range {
					if values.is_empty() {
						return Err(ProfileError(format!("slot {number}: {label} has no values")));
					}
				}
			}
			if slot.fc.min() <= 0.0 || slot.fc.max() >= self.sample_rate / 2.0 {
				return Err(ProfileError(format!("slot {number}: fc must be between 0 and half the sample rate")));
			}
			if slot.q.min() <= 0.0 {
				return Err(ProfileError(format!("slot {number}: q must be positive")));
			}
		}
		Ok(())
	}
}

/// Equalizer APO first, so a search for "equalizer apo" finds it before Peace. Most of the rest
/// follow AutoEQ's list of EQ apps, and each says in `notes` where its limits came from.
const BUILTIN_PROFILES: &[&str] = &[
	include_str!("../assets/profiles/equalizer_apo.json"),
	include_str!("../assets/profiles/peace.json"),
	include_str!("../assets/profiles/fractal_scape.json"),
	include_str!("../assets/profiles/nothing_x.json"),
	include_str!("../assets/profiles/logitech_g_hub.json"),
	include_str!("../assets/profiles/aunbandeq.json"),
	include_str!("../assets/profiles/easyeffects.json"),
	include_str!("../assets/profiles/ears.json"),
	include_str!("../assets/profiles/eqmac_expert.json"),
	include_str!("../assets/profiles/minidsp_2x4hd.json"),
	include_str!("../assets/profiles/minidsp_il_dsp.json"),
	include_str!("../assets/profiles/moondrop_free_dsp.json"),
	include_str!("../assets/profiles/neutron.json"),
	include_str!("../assets/profiles/poweramp.json"),
	include_str!("../assets/profiles/qudelix_5k.json"),
	include_str!("../assets/profiles/rockbox.json"),
	include_str!("../assets/profiles/soundsource.json"),
	include_str!("../assets/profiles/usb_audio_player_pro.json"),
	include_str!("../assets/profiles/voicemeeter.json"),
	include_str!("../assets/profiles/graphic_10.json"),
	include_str!("../assets/profiles/graphic_31.json"),
	include_str!("../assets/profiles/itunes.json"),
	include_str!("../assets/profiles/eqmac_advanced.json"),
	include_str!("../assets/profiles/spotify.json"),
];

pub fn builtin_profiles() -> Vec<DeviceProfile> {
	BUILTIN_PROFILES.iter().map(|json| DeviceProfile::from_json(json).expect("built-in profiles are valid")).collect()
}

/// Finds a built-in profile by name, ignoring case and punctuation ("nothing-x" finds "Nothing X (Ear 3)").
pub fn builtin_profile(name: &str) -> Option<DeviceProfile> {
	let key = simplify(name);
	builtin_profiles().into_iter().find(|p| simplify(&p.name).starts_with(&key))
}

fn simplify(text: &str) -> String {
	text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn builtins_load_and_validate() {
		let profiles = builtin_profiles();
		assert_eq!(profiles.len(), BUILTIN_PROFILES.len());
		let nothing = builtin_profile("nothing x").unwrap();
		let slots = nothing.slots();
		assert_eq!(slots.len(), 8);
		assert_eq!(slots[0].fc, ValueRange::Continuous { min: 20.0, max: 100.0 });
		assert_eq!(slots[0].gain, ValueRange::Stepped { min: -6.0, max: 6.0, step: 0.5 });
		assert_eq!(builtin_profile("logitech").unwrap().slots().len(), 10);
		assert_eq!(builtin_profile("equalizer apo").unwrap().name, "Equalizer APO");
		let fractal = builtin_profile("fractal scape").unwrap();
		assert_eq!(fractal.slots().len(), 5);
		assert_eq!(fractal.volume, Some(Volume::Unchanged));
	}

	#[test]
	fn switching_a_slot_to_a_shelf() {
		let apo = builtin_profile("equalizer apo").unwrap();
		let switched = apo.with_slot_type(0, SlotType::LowShelf).unwrap();
		let slots = switched.slots();
		assert_eq!(slots.len(), 20);
		assert_eq!(slots[0].slot_type, SlotType::LowShelf);
		assert_eq!(slots[0].q, apo.slots()[0].q);
		assert_eq!(slots[1], apo.slots()[1]);
		assert!(switched.with_slot_type(0, SlotType::Peak).unwrap().slots()[0].slot_type == SlotType::Peak);
		assert!(builtin_profile("nothing x").unwrap().with_slot_type(0, SlotType::LowShelf).is_err());
	}

	#[test]
	fn json_round_trips() {
		for profile in builtin_profiles() {
			assert_eq!(DeviceProfile::from_json(&profile.to_json()).unwrap(), profile);
		}
	}

	#[test]
	fn value_lists_snap_and_step() {
		let range: ValueRange = serde_json::from_str(r#"{"values": [0.7, 0.5, 1.4, 2.8]}"#).unwrap();
		assert_eq!(range.snap(1.0), 0.7);
		assert_eq!(range.neighbor(0.7, 1, 0.0), 1.4);
		assert_eq!(range.neighbor(0.5, -3, 0.0), 0.5);
		let stepped = ValueRange::Stepped { min: -6.0, max: 6.0, step: 0.5 };
		assert_eq!(stepped.snap(2.3), 2.5);
		assert_eq!(stepped.snap(9.0), 6.0);
	}

	#[test]
	fn rejects_bad_profiles() {
		let empty_q = r#"{"name": "x", "slots": {"count": 2, "type": "peak", "fc": [20, 20000], "gain": [-6, 6], "q": [2, 1]}}"#;
		assert!(DeviceProfile::from_json(empty_q).is_err());
		let nyquist = r#"{"name": "x", "slots": {"count": 2, "type": "peak", "fc": [20, 30000], "gain": [-6, 6], "q": [1, 2]}}"#;
		assert!(DeviceProfile::from_json(nyquist).is_err());
	}
}

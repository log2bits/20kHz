//! Puts an existing preset's filters into a device profile's slots, so it can be edited.

use super::problem::IDLE_GAIN_DB;
use super::{Lock, LockKind};
use crate::filter::{Filter, FilterType};
use crate::parse::preset::Preset;
use crate::profile::{DeviceProfile, Slot, SlotType, ValueRange};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Placement {
	/// The profile, with slot types switched where the preset needed it.
	pub profile: DeviceProfile,
	/// A pin for each of the preset's filters, at the slot it went to.
	pub locks: Vec<Lock>,
	/// Every slot's filter in slot order: the preset's where one was placed, 0 dB elsewhere.
	/// A start for `Solver::settle`.
	pub filters: Vec<Filter>,
	/// Values the device can't do. Pinning snaps them to the nearest allowed value.
	pub warnings: Vec<String>,
}

/// Places each filter in the free slot of the same type whose frequency range fits it best.
/// When no slot of that type is free and the profile lets slots switch type, the best free
/// slot switches. Filters at 0 dB are dropped.
pub fn place_preset(profile: &DeviceProfile, preset: &Preset) -> Result<Placement, String> {
	let mut filters: Vec<Filter> = preset.filters.iter().copied().filter(|f| f.gain.abs() >= IDLE_GAIN_DB).collect();
	filters.sort_by(|a, b| a.frequency.total_cmp(&b.frequency));
	let slot_count = profile.slots().len();
	if filters.len() > slot_count {
		return Err(format!("the preset has {} filters and {} has {slot_count}", filters.len(), profile.name));
	}
	let wanted_types: Vec<SlotType> = filters.iter().map(|f| slot_type_for(f.filter_type)).collect::<Result<_, _>>()?;

	let mut profile = profile.clone();
	let mut placed: Vec<Option<usize>> = vec![None; filters.len()];
	let mut taken = vec![false; slot_count];
	// Same-type slots first, so a switch never takes a slot another filter fits as it is.
	for (index, filter) in filters.iter().enumerate() {
		let slots = profile.slots();
		let same_type = |slot: usize| slots[slot].slot_type == wanted_types[index];
		if let Some(slot) = best_free_slot(&slots, &taken, filter.frequency, same_type) {
			placed[index] = Some(slot);
			taken[slot] = true;
		}
	}
	for (index, filter) in filters.iter().enumerate() {
		if placed[index].is_some() {
			continue;
		}
		if !profile.type_choices.contains(&wanted_types[index]) {
			return Err(format!(
				"{} has no free {} slot for the filter at {:.0} Hz",
				profile.name,
				type_name(wanted_types[index]),
				filter.frequency
			));
		}
		let slot = best_free_slot(&profile.slots(), &taken, filter.frequency, |_| true).expect("there are as many slots as filters");
		profile = profile.with_slot_type(slot, wanted_types[index]).map_err(|e| e.to_string())?;
		placed[index] = Some(slot);
		taken[slot] = true;
	}

	let slots = profile.slots();
	let mut slot_filters: Vec<Filter> = slots
		.iter()
		.map(|slot| Filter { filter_type: slot.slot_type.into(), frequency: slot.fc.min(), gain: 0.0, q: slot.q.min() })
		.collect();
	let mut locks = Vec::new();
	let mut warnings = Vec::new();
	for (filter, slot) in filters.iter().zip(placed.into_iter().flatten()) {
		slot_filters[slot] = *filter;
		locks.push(Lock { slot, frequency: filter.frequency, gain: filter.gain, q: filter.q, kind: LockKind::Pin });
		warnings.extend(limit_warnings(filter, &slots[slot], slot));
	}
	Ok(Placement { profile, locks, filters: slot_filters, warnings })
}

fn slot_type_for(filter_type: FilterType) -> Result<SlotType, String> {
	match filter_type {
		FilterType::Peak => Ok(SlotType::Peak),
		FilterType::LowShelf => Ok(SlotType::LowShelf),
		FilterType::HighShelf => Ok(SlotType::HighShelf),
		FilterType::LowPass | FilterType::HighPass => Err("low pass and high pass filters can't be loaded yet".into()),
	}
}

fn type_name(slot_type: SlotType) -> &'static str {
	match slot_type {
		SlotType::Peak => "peak",
		SlotType::LowShelf => "low shelf",
		SlotType::HighShelf => "high shelf",
	}
}

/// The free slot passing `allowed` whose frequency range is nearest `frequency` in octaves,
/// zero when the range contains it. Ties go to the lowest slot.
fn best_free_slot(slots: &[Slot], taken: &[bool], frequency: f64, allowed: impl Fn(usize) -> bool) -> Option<usize> {
	let octaves_outside = |range: &ValueRange| {
		if frequency < range.min() {
			(range.min() / frequency).log2()
		} else if frequency > range.max() {
			(frequency / range.max()).log2()
		} else {
			0.0
		}
	};
	(0..slots.len())
		.filter(|&slot| !taken[slot] && allowed(slot))
		.min_by(|&a, &b| octaves_outside(&slots[a].fc).total_cmp(&octaves_outside(&slots[b].fc)))
}

fn limit_warnings(filter: &Filter, slot: &Slot, index: usize) -> Vec<String> {
	let checks = [("frequency", filter.frequency, &slot.fc, " Hz"), ("gain", filter.gain, &slot.gain, " dB"), ("Q", filter.q, &slot.q, "")];
	checks
		.iter()
		.filter(|(_, value, range, _)| *value < range.min() - 1e-9 || *value > range.max() + 1e-9)
		.map(|(label, value, range, unit)| {
			format!("Filter {}: {label} {value}{unit} is outside the device's {}{unit} to {}{unit}", index + 1, range.min(), range.max())
		})
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::profile::builtin_profile;

	fn preset(filters: Vec<Filter>) -> Preset {
		Preset { preamp: -3.0, filters }
	}

	#[test]
	fn peaks_go_to_the_slots_whose_range_fits() {
		let nothing = builtin_profile("nothing x").unwrap();
		let placement = place_preset(&nothing, &preset(vec![Filter::peak(5000.0, 3.0, 1.0), Filter::peak(60.0, -4.0, 0.7)])).unwrap();
		let slots: Vec<usize> = placement.locks.iter().map(|lock| lock.slot).collect();
		assert_eq!(slots, vec![0, 5]);
		assert_eq!(placement.filters[5].gain, 3.0);
		assert_eq!(placement.filters[1].gain, 0.0);
		assert!(placement.warnings.is_empty());
		assert!(placement.locks.iter().all(|lock| lock.kind == LockKind::Pin));
	}

	#[test]
	fn a_shelf_switches_a_slot_when_the_app_allows_it() {
		let apo = builtin_profile("equalizer apo").unwrap();
		let shelf = Filter { filter_type: FilterType::LowShelf, frequency: 105.0, gain: 6.0, q: 0.7 };
		let placement = place_preset(&apo, &preset(vec![Filter::peak(1000.0, -2.0, 1.0), shelf, Filter::peak(3000.0, 0.0, 1.0)])).unwrap();
		assert_eq!(placement.locks.len(), 2, "the 0 dB filter is dropped");
		let shelf_slot = placement.locks.iter().find(|lock| lock.frequency == 105.0).unwrap().slot;
		assert_eq!(placement.profile.slots()[shelf_slot].slot_type, SlotType::LowShelf);
		assert_eq!(placement.filters[shelf_slot], shelf);
	}

	#[test]
	fn what_doesnt_fit_is_an_error_or_a_warning() {
		let nothing = builtin_profile("nothing x").unwrap();
		let shelf = Filter { filter_type: FilterType::HighShelf, frequency: 8000.0, gain: 2.0, q: 0.7 };
		assert!(place_preset(&nothing, &preset(vec![shelf])).is_err());
		let too_many = (1..=9).map(|i| Filter::peak(100.0 * i as f64, 1.0, 1.0)).collect();
		assert!(place_preset(&nothing, &preset(too_many)).is_err());
		let loud = place_preset(&nothing, &preset(vec![Filter::peak(1500.0, 9.0, 1.0)])).unwrap();
		assert_eq!(loud.warnings.len(), 1, "{:?}", loud.warnings);
	}
}

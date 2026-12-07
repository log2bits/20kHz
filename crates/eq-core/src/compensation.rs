//! Built-in diffuse field (DF) curves, one per rig and device kind.

use crate::curve::{Curve, DeviceKind, Domain, Rig};
use crate::parse::{parse_curve, ParseOptions};
use serde::Serialize;

/// A rig that takes a DF made for another, since nothing published for it fits better.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct StandIn {
	pub rig: &'static str,
	/// Whether the database's guesser learns from this rig's curves as this DF's.
	pub teaches_guesser: bool,
}

pub struct BuiltinCompensation {
	pub id: &'static str,
	/// What it's for in plain words, for people new to DFs.
	pub name: &'static str,
	/// The curve it is, as people who know DFs call it.
	pub based_on: &'static str,
	pub rig: Rig,
	pub kind: DeviceKind,
	/// Where it comes from and which rig it's for, shown next to the choice.
	pub note: &'static str,
	/// The scraper's ids of the rigs whose IEM measurements take it off.
	pub iem_rigs: &'static [&'static str],
	/// The same for headphones, which sit on the pinna.
	pub headphone_rigs: &'static [&'static str],
	/// Rigs whose headphone measurements take it off for want of a published DF of their own
	/// that fits.
	pub headphone_stand_ins: &'static [StandIn],
	/// The id of the DF the database's guesser names for curves that take this one off, when
	/// the two look the same on a raw curve. None when it guesses this one itself.
	pub guessed_as: Option<&'static str>,
	text: &'static str,
}

/// One DF per rig, each from the best source found. An IEM goes past the pinna, so IEMs on
/// any 711-type coupler take the eardrum DF, whatever head and pinna the coupler sits in.
/// Earbuds count as IEMs.
pub const BUILTIN_COMPENSATIONS: &[BuiltinCompensation] = &[
	BuiltinCompensation {
		id: "iem",
		name: "In-ear, old standard",
		based_on: "ISO 11904-1 DF (IE)",
		rig: Rig::Iec711,
		kind: DeviceKind::Iem,
		note: "The ISO 11904-1 average of real eardrums, for IEMs on an IEC 711 coupler. squig.link's stock \"Diffuse Field\" and AutoEQ's \"Diffuse field ISO 11904-1\". It also stands in for headphones on a HEAD acoustics HMS II.3 and on KB006x pinna rigs, which have no published DF that fits. On products other sites measured too, it brings those rigs' curves closer to the rest than any other DF on the list.",
		iem_rigs: &["iec-60318-4", "gras-43ag", "gras-43ac", "gras-45bc", "kemar-kb006x", "kemar-kb501x", "hms-ii3"],
		headphone_rigs: &[],
		headphone_stand_ins: &[
			// Mostly a 711 clone behind a KB006x-style pinna, no head. Their curves look alike, so
			// the guesser learns them as one rig.
			StandIn { rig: "kemar-kb006x", teaches_guesser: true },
			// A whole head. Held out, with these in the class the guesser called 19% of 5128
			// headphone curves this DF, against 4% without.
			StandIn { rig: "hms-ii3", teaches_guesser: false },
		],
		guessed_as: None,
		text: include_str!("../assets/compensation/iem.txt"),
	},
	BuiltinCompensation {
		id: "5128",
		name: "Over-ear, new standard",
		based_on: "B&K 5128 DF (OE)",
		rig: Rig::Bk5128,
		kind: DeviceKind::OverEar,
		note: "The Bruel & Kjaer 5128 head's DF as the 5128 community uses it, Crinacle and AutoEQ included.",
		iem_rigs: &[],
		headphone_rigs: &["bk-5128"],
		headphone_stand_ins: &[],
		guessed_as: None,
		text: include_str!("../assets/compensation/5128_over_ear.txt"),
	},
	BuiltinCompensation {
		id: "jm-1",
		name: "In-ear, new standard",
		based_on: "JM-1 5128 DF (IE)",
		rig: Rig::Bk5128,
		kind: DeviceKind::Iem,
		note: "Crinacle's population-average DF for IEMs on a 5128, made by Joel Merrifield by weighting the 5128 ear canal against the ISO 11904-1 average. Hangout.Audio's \"PopAvg-DF (JM-1)\".",
		iem_rigs: &["bk-5128"],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		// 0.37 dB RMS from ISO 11904-1, and held out the guesser calls half of these that.
		guessed_as: Some("iem"),
		text: include_str!("../assets/compensation/jm1_5128.txt"),
	},
	BuiltinCompensation {
		id: "kemar-kb50xx",
		name: "Over-ear, old standard",
		based_on: "KEMAR KB50xx DF (OE)",
		rig: Rig::Gras43ag,
		kind: DeviceKind::OverEar,
		note: "KEMAR with KB5000 pinnae, as on the GRAS 43AG. Calculated by Headphones.com from oratory1990's free-field measurements.",
		iem_rigs: &[],
		headphone_rigs: &["kemar-kb501x", "gras-43ag"],
		headphone_stand_ins: &[],
		guessed_as: None,
		text: include_str!("../assets/compensation/kemar_kb50xx.csv"),
	},
	BuiltinCompensation {
		id: "kemar-kb006x",
		name: "Over-ear, older KEMAR ear",
		based_on: "KEMAR KB006x DF (OE)",
		rig: Rig::Other,
		kind: DeviceKind::OverEar,
		note: "KEMAR with the older KB006x pinnae, as Gadgetry Tech, listener, JaRaBa and Filk publish it (all within 0.05 dB). None of them says who calculated it. The database doesn't use it, since on every site that names a KB006x pinna, ISO 11904-1 or the KB50xx DF fits its curves better.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		guessed_as: None,
		text: include_str!("../assets/compensation/kemar_kb006x.csv"),
	},
];

impl BuiltinCompensation {
	pub fn curve(&self) -> Curve {
		let mut curve = parse_curve(self.text, self.name, &ParseOptions::default()).expect("built-in DF curves parse").curves.remove(0);
		curve.meta.rig = self.rig;
		curve.meta.kind = self.kind;
		curve.meta.domain = Domain::Raw;
		curve
	}
}

pub fn builtin_compensation(id: &str) -> Option<Curve> {
	BUILTIN_COMPENSATIONS.iter().find(|c| c.id.eq_ignore_ascii_case(id)).map(BuiltinCompensation::curve)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn builtins_parse_and_cover_the_audible_range() {
		for builtin in BUILTIN_COMPENSATIONS {
			let curve = builtin.curve();
			assert!(curve.len() > 100, "{}", builtin.name);
			assert!(curve.frequencies[0] <= 20.0 && *curve.frequencies.last().unwrap() >= 19000.0, "{}", builtin.name);
		}
		let df = builtin_compensation("5128").unwrap();
		assert!((df.value_at(3000.0) - 16.25).abs() < 0.5);
	}
}

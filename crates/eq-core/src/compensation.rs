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
	/// The standard, or the head and ear it was measured on, as squig.link and AutoEQ call it.
	/// Several rigs can share one, since they look alike to a headphone.
	pub name: &'static str,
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
	text: &'static str,
}

/// One DF per rig, each from the best source found. An IEM goes past the pinna, so IEMs on
/// any 711-type coupler take the eardrum DF, whatever head and pinna the coupler sits in.
/// Earbuds count as IEMs.
pub const BUILTIN_COMPENSATIONS: &[BuiltinCompensation] = &[
	BuiltinCompensation {
		id: "iem",
		name: "ISO 11904-1, human eardrum average",
		rig: Rig::Iec711,
		kind: DeviceKind::Iem,
		note: "The ISO 11904-1 average of real eardrums, for IEMs on an IEC 711 coupler. squig.link's stock \"Diffuse Field\" and AutoEQ's \"Diffuse field ISO 11904-1\". It also stands in for headphones on a HEAD acoustics HMS II.3, which has no published DF. On products other sites measured too, it brings RTINGS' curves closer to the rest than any other DF on the list.",
		iem_rigs: &["iec-60318-4", "gras-43ag", "gras-43ac", "gras-45bc", "kemar-kb006x", "kemar-kb501x", "hms-ii3"],
		headphone_rigs: &[],
		headphone_stand_ins: &[
			// A whole head. Held out, with these in the class the guesser called 19% of 5128
			// headphone curves this DF, against 4% without.
			StandIn { rig: "hms-ii3", teaches_guesser: false },
		],
		text: include_str!("../assets/compensation/iem.txt"),
	},
	BuiltinCompensation {
		id: "headphones-com-iem-5128",
		name: "B&K 5128 for IEMs, Headphones.com",
		rig: Rig::Bk5128,
		kind: DeviceKind::Iem,
		note: "Headphones.com's IEM DF for the 5128: the 5128's own ear canal, which they measured, behind the average human blocked-canal DF from a large set of real heads. The same idea as JM-1 with measured parts in place of an estimate. Their preference bounds for IEMs are drawn with it off. Within 0.8 dB RMS of JM-1, and 2 to 4 dB lower from 8 to 10 kHz.",
		iem_rigs: &["bk-5128"],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/headphones_com_iem_5128.txt"),
	},
	BuiltinCompensation {
		id: "headphones-com-5128",
		name: "B&K 5128, Headphones.com",
		rig: Rig::Bk5128,
		kind: DeviceKind::OverEar,
		note: "Headphones.com's 5128 DF, from B&K's free-field data averaged by oratory1990 with Blaine LaCross, smoothed a little in the upper mids and lower treble. Their over-ear preference bounds are drawn with it off. Within 0.3 dB RMS of the community 5128 DF.",
		iem_rigs: &[],
		headphone_rigs: &["bk-5128"],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/headphones_com_5128.txt"),
	},
	BuiltinCompensation {
		id: "headphones-com-kemar-ra0045",
		name: "KEMAR KB500x on RA0045, Headphones.com",
		rig: Rig::Gras43ag,
		kind: DeviceKind::OverEar,
		note: "Headphones.com's DF for KEMAR with KB500x pinnae on the RA0045, GRAS's standard 711-type ear simulator and the one most KEMARs have. From the same lab HRTFs as their RA0402 file. Within 0.55 dB RMS of their earlier KB50xx file. It also stands in for headphones on KB006x pinna rigs, mostly a 711 clone behind a KEMAR-style pinna, since it lines their curves up with other sites better than ISO 11904-1.",
		iem_rigs: &[],
		// oratory1990 measures headphones on a GRAS 45BC KEMAR, which ships with KB5000 pinnae and an RA0045.
		headphone_rigs: &["kemar-kb501x", "gras-43ag", "gras-45bc"],
		// Their curves look alike, so the guesser learns them as one rig.
		headphone_stand_ins: &[StandIn { rig: "kemar-kb006x", teaches_guesser: true }],
		text: include_str!("../assets/compensation/headphones_com_kemar_kb500x_ra0045.txt"),
	},
	BuiltinCompensation {
		id: "jm-1",
		name: "B&K 5128 for IEMs, JM-1",
		rig: Rig::Bk5128,
		kind: DeviceKind::Iem,
		note: "Crinacle's population-average DF for IEMs on a 5128, made by Joel Merrifield by weighting the 5128 ear canal against the ISO 11904-1 average. Hangout.Audio's \"PopAvg-DF (JM-1)\". Within 0.8 dB RMS of Headphones.com's, which the database takes off instead.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/jm1_5128.txt"),
	},
	BuiltinCompensation {
		id: "5128",
		name: "B&K 5128, community",
		rig: Rig::Bk5128,
		kind: DeviceKind::OverEar,
		note: "The Bruel & Kjaer 5128 head's DF as the 5128 community uses it, Crinacle and AutoEQ included. Nobody documents who calculated it. Within 0.3 dB RMS of Headphones.com's, which the database takes off instead.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/5128_over_ear.txt"),
	},
	BuiltinCompensation {
		id: "kemar-kb50xx",
		name: "KEMAR KB50xx, Headphones.com (earlier)",
		rig: Rig::Gras43ag,
		kind: DeviceKind::OverEar,
		note: "KEMAR with KB5000 pinnae, calculated by Headphones.com from oratory1990's free-field measurements. Their newer RA0045 file replaces it, within 0.55 dB RMS.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/kemar_kb50xx.csv"),
	},
	BuiltinCompensation {
		id: "kemar-kb006x",
		name: "KEMAR KB006x, squig.link sites",
		rig: Rig::Other,
		kind: DeviceKind::OverEar,
		note: "KEMAR with the older KB006x pinnae, as Gadgetry Tech, listener, JaRaBa and Filk publish it (all within 0.05 dB). None of them says who calculated it. The database doesn't use it, since on every site that names a KB006x pinna, the RA0045 DF fits its curves better.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/kemar_kb006x.csv"),
	},
	BuiltinCompensation {
		id: "headphones-com-iem-711",
		name: "IEC 711 for IEMs, Headphones.com delta",
		rig: Rig::Iec711,
		kind: DeviceKind::Iem,
		note: "Headphones.com's IEM DF for the 5128, moved to a 711 coupler by the average gap between IEMs measured on both, from oratory1990, csglinux and Sean Olive's data. Headphones.com say it's the one they're least happy with, since a coupler's gap depends on each IEM's output impedance. The squig.link copies called \"Delta Headphones.com IEM DF\" are this one.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/headphones_com_iem_711.txt"),
	},
	BuiltinCompensation {
		id: "headphones-com-kemar-ra0402",
		name: "KEMAR KB500x on RA0402, Headphones.com",
		rig: Rig::Gras43ag,
		kind: DeviceKind::OverEar,
		note: "Headphones.com's DF for KEMAR with KB500x pinnae on the RA0402 coupler, from HRTFs oratory1990 measured in a lab, windowed below about 2 kHz for the room's reflections. Only for the RA0402. A KEMAR on the RA0045 coupler takes the next one.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/headphones_com_kemar_kb500x_ra0402.txt"),
	},
	BuiltinCompensation {
		id: "headphones-com-4128",
		name: "B&K 4128C, Headphones.com",
		rig: Rig::Other,
		kind: DeviceKind::OverEar,
		note: "Headphones.com's DF for the B&K 4128C with straight-canal pinnae, from B&K's free-field data. That data is sparse at the sides and rear and has room modes, so it's smoothed a fair bit. No measurement in the database is on a 4128.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/headphones_com_4128.txt"),
	},
	BuiltinCompensation {
		id: "bk-5128-manual",
		name: "B&K 5128, B&K's manual",
		rig: Rig::Bk5128,
		kind: DeviceKind::OverEar,
		note: "Bruel & Kjaer's typical DF for the 5128, read from the vector curve in its user manual (BE 1909, Fig. 3.6). It runs 5 dB above the community 5128 DF at 15 kHz.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/5128_bk_manual.txt"),
	},
	BuiltinCompensation {
		id: "gras-kemar-autoeq",
		name: "GRAS KEMAR, AutoEQ",
		rig: Rig::Other,
		kind: DeviceKind::OverEar,
		note: "AutoEQ's \"Diffuse field GRAS KEMAR\". It sits within 0.5 dB of ISO 11904-1, so it can't be a head with a pinna, and no rig in the database takes it.",
		iem_rigs: &[],
		headphone_rigs: &[],
		headphone_stand_ins: &[],
		text: include_str!("../assets/compensation/gras_kemar.csv"),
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

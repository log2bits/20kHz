//! Built-in diffuse field (DF) curves, one per rig and device kind.

use crate::curve::{Curve, DeviceKind, Domain, Rig};
use crate::parse::{parse_curve, ParseOptions};

pub struct BuiltinCompensation {
	pub id: &'static str,
	pub name: &'static str,
	pub rig: Rig,
	pub kind: DeviceKind,
	/// Which rig or use it's for, shown next to the choice.
	pub note: &'static str,
	text: &'static str,
}

pub const BUILTIN_COMPENSATIONS: &[BuiltinCompensation] = &[
	BuiltinCompensation {
		id: "5128",
		name: "5128 DF",
		rig: Rig::Bk5128,
		kind: DeviceKind::OverEar,
		note: "Bruel & Kjaer 5128 head.",
		text: include_str!("../assets/compensation/5128_over_ear.txt"),
	},
	BuiltinCompensation {
		id: "5128-bk",
		name: "5128 DF (B&K manual)",
		rig: Rig::Bk5128,
		kind: DeviceKind::OverEar,
		note: "Bruel & Kjaer's typical DF for the 5128, read from the vector curve in its user manual (BE 1909, Fig. 3.6).",
		text: include_str!("../assets/compensation/5128_bk_manual.txt"),
	},
	BuiltinCompensation {
		id: "iem",
		name: "ISO 11904-1 DF (IEC 711)",
		rig: Rig::Other,
		kind: DeviceKind::Iem,
		note: "squig.link's stock \"Diffuse Field\", which most IEM sites on IEC 711 couplers take off. A 711 has no head, so this is the ISO 11904-1 average of real eardrums, within 0.2 dB of AutoEQ's copy.",
		text: include_str!("../assets/compensation/iem.txt"),
	},
	BuiltinCompensation {
		id: "kemar",
		name: "GRAS KEMAR DF",
		rig: Rig::Other,
		kind: DeviceKind::OverEar,
		note: "GRAS KEMAR head, from AutoEQ.",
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

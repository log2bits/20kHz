//! What people call the rigs the built-in DFs are for, so someone who knows their rig by any of
//! these names can find its DF. Ids are the scraper's.

use serde::Serialize;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct RigName {
	pub id: &'static str,
	pub name: &'static str,
	/// The few words people use for it, for a line that names a rig in passing.
	pub short: &'static str,
	pub also_called: &'static [&'static str],
}

pub const RIG_NAMES: &[RigName] = &[
	RigName {
		id: "iec-60318-4",
		name: "IEC 60318-4 ear simulator",
		short: "IEC 711",
		also_called: &["IEC 711", "711 coupler", "711 clone", "GRAS RA0045", "B&K 4157"],
	},
	RigName { id: "bk-5128", name: "Bruel & Kjaer 5128 head", short: "B&K 5128", also_called: &["B&K 5128", "5128"] },
	RigName { id: "gras-43ag", name: "GRAS 43AG ear and cheek simulator", short: "GRAS 43AG", also_called: &["43AG", "43AG-7"] },
	RigName { id: "gras-43ac", name: "GRAS 43AC ear and cheek simulator", short: "GRAS 43AC", also_called: &["43AC"] },
	RigName { id: "gras-45bc", name: "GRAS 45BC KEMAR head and torso", short: "KEMAR 45BC", also_called: &["45BC", "KEMAR"] },
	RigName { id: "kemar-kb501x", name: "KEMAR with KB50xx pinnae", short: "KEMAR KB50xx", also_called: &["KB5000", "KB5001", "KB50xx"] },
	RigName {
		id: "kemar-kb006x",
		name: "KB006x pinna, often a 711 clone behind it",
		short: "KB006x pinna",
		also_called: &["KB006x", "KB0060", "KB0061"],
	},
	RigName { id: "hms-ii3", name: "HEAD acoustics HMS II.3", short: "HMS II.3", also_called: &["HMS II.3"] },
];

pub fn rig_name(id: &str) -> Option<&'static RigName> {
	RIG_NAMES.iter().find(|rig| rig.id == id)
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::compensation::BUILTIN_COMPENSATIONS;

	#[test]
	fn every_rig_a_builtin_df_names_has_a_name() {
		for builtin in BUILTIN_COMPENSATIONS {
			let stand_ins = builtin.headphone_stand_ins.iter().map(|stand_in| stand_in.rig);
			for rig in builtin.iem_rigs.iter().chain(builtin.headphone_rigs).copied().chain(stand_ins) {
				assert!(rig_name(rig).is_some(), "{rig} on {}", builtin.name);
			}
		}
	}
}

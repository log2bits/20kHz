//! The Diffuse Fields measurements take off: the app's built-in list, one per rig, each from
//! the best source found. Sites publish DF files too, but many keep squig.link's stock one
//! whatever rig they're on, so a site's own file doesn't decide a measurement's DF. Its rig
//! does.

use std::collections::HashMap;

use eq_core::compensation::{StandIn, BUILTIN_COMPENSATIONS};
use eq_core::curve::DeviceKind;
use eq_db::catalog::{Catalog, Category, Compensation, DiffuseField};
use eq_db::df_guess::GuessOutput;
use eq_db::grid;

pub struct DiffuseFields {
	pub list: Vec<DiffuseField>,
	/// Parallel to `list`.
	pub curves: Vec<Vec<f32>>,
}

/// The built-in DFs, in their order.
pub fn builtin() -> DiffuseFields {
	let mut fields = DiffuseFields { list: Vec::new(), curves: Vec::new() };
	for builtin in BUILTIN_COMPENSATIONS {
		let curve = builtin.curve();
		let points: Vec<(f64, f64)> = curve.frequencies.iter().copied().zip(curve.values.iter().copied()).collect();
		let values = grid::resample(&points).expect("built-in DF curves cover the grid").values;
		fields.list.push(DiffuseField {
			name: builtin.name.to_string(),
			category: if builtin.kind == DeviceKind::Iem { Category::Iem } else { Category::Headphones },
			credit: builtin.note.to_string(),
			curve: 0,
			builtin: Some(builtin.id.to_string()),
			measurements: 0,
		});
		fields.curves.push(values);
	}
	fields
}

/// The built-in DF a measurement of this kind on this rig takes off, by index, when the
/// list has one for that rig.
pub fn for_rig(rig: &str, category: Category) -> Option<u32> {
	BUILTIN_COMPENSATIONS
		.iter()
		.position(|builtin| {
			if category == Category::Iem {
				builtin.iem_rigs.contains(&rig)
			} else {
				builtin.headphone_rigs.contains(&rig) || builtin.headphone_stand_ins.iter().any(|stand_in| stand_in.rig == rig)
			}
		})
		.map(|index| index as u32)
}

/// Whether headphones on a rig take off a DF made for another rig.
/// The DF a measurement's stated rig takes for its kind, and how it's taken off.
pub fn stated(rig: &str, category: Category) -> (Option<u32>, Compensation) {
	match for_rig(rig, category) {
		None => (None, Compensation::None),
		Some(df) if is_stand_in(rig, category) => (Some(df), Compensation::StandIn),
		Some(df) => (Some(df), Compensation::Rig),
	}
}

pub fn is_stand_in(rig: &str, category: Category) -> bool {
	category == Category::Headphones && stand_in(rig).is_some()
}

/// Whether the guesser learns from headphones on this rig.
pub fn teaches_guesser(rig: &str, category: Category) -> bool {
	category != Category::Headphones || stand_in(rig).is_none_or(|stand_in| stand_in.teaches_guesser)
}

fn stand_in(rig: &str) -> Option<StandIn> {
	BUILTIN_COMPENSATIONS.iter().flat_map(|builtin| builtin.headphone_stand_ins).find(|stand_in| stand_in.rig == rig).copied()
}

/// The built-in DF the guesser names for curves that take off built-in `df`, by index.
pub fn guess_class(df: u32) -> u32 {
	BUILTIN_COMPENSATIONS[df as usize]
		.guessed_as
		.and_then(|id| BUILTIN_COMPENSATIONS.iter().position(|builtin| builtin.id == id))
		.map_or(df, |index| index as u32)
}

/// Whether a target file is a plain DF rather than a target drawn on one. Deltas, tilts, and
/// targets with added bass or treble aren't.
pub fn is_plain_diffuse_field(name: &str) -> bool {
	let lower = name.to_lowercase();
	let says_df = lower.contains("diffuse")
		|| lower.split(|character: char| !character.is_ascii_alphanumeric()).any(|word| word == "df" || word.ends_with("df"));
	const NOT_PLAIN: &[&str] = &["Δ", "∆", "tilt", "db", "harman", "popavg", "neutral", "personal", "filters"];
	says_df && !NOT_PLAIN.iter().any(|marker| lower.contains(&marker.to_lowercase()))
}

/// Drops every field no measurement takes off and no target is drawn on, and counts the
/// measurements that take off each one that's left. A field measurements use gets their
/// commonest kind, since sites that publish it can measure another. `curves` is parallel to
/// the fields. Returns each old field's new index, or None when it was dropped.
pub fn drop_unused(catalog: &mut Catalog, curves: &mut Vec<Vec<f32>>) -> Vec<Option<u32>> {
	let mut measurements = vec![0u32; catalog.diffuse_fields.len()];
	let mut categories: Vec<Vec<Category>> = vec![Vec::new(); catalog.diffuse_fields.len()];
	for (&df, &product) in catalog.measurements.df.iter().zip(&catalog.measurements.product) {
		if let Some(df) = df {
			measurements[df as usize] += 1;
			categories[df as usize].push(catalog.products[product as usize].category);
		}
	}
	let mut used: Vec<bool> = measurements.iter().map(|&count| count > 0).collect();
	catalog.targets.iter().filter_map(|target| target.df).for_each(|df| used[df as usize] = true);
	let mut new_index: Vec<Option<u32>> = vec![None; used.len()];
	let mut next = 0;
	for (field, &keep) in used.iter().enumerate() {
		if keep {
			new_index[field] = Some(next);
			next += 1;
		}
	}
	let mut kept_fields = Vec::new();
	let mut kept_curves = Vec::new();
	for (field, (mut entry, curve)) in std::mem::take(&mut catalog.diffuse_fields).into_iter().zip(std::mem::take(curves)).enumerate() {
		if used[field] {
			entry.measurements = measurements[field];
			if !categories[field].is_empty() {
				entry.category = most_common(categories[field].iter().copied());
			}
			kept_fields.push(entry);
			kept_curves.push(curve);
		}
	}
	catalog.diffuse_fields = kept_fields;
	*curves = kept_curves;
	let remap = |df: &mut Option<u32>| *df = df.and_then(|df| new_index[df as usize]);
	catalog.measurements.df.iter_mut().for_each(remap);
	catalog.targets.iter_mut().for_each(|target| remap(&mut target.df));
	if let Some(guesser) = &mut catalog.df_guesser {
		for output in &mut guesser.outputs {
			if let GuessOutput::Measurement { df, .. } | GuessOutput::Target { df, .. } = output {
				*df = new_index[*df as usize].expect("the guesser only knows DFs that sites take off");
			}
		}
	}
	new_index
}

pub fn most_common(categories: impl Iterator<Item = Category>) -> Category {
	let mut counts: HashMap<Category, usize> = HashMap::new();
	categories.for_each(|category| *counts.entry(category).or_default() += 1);
	counts
		.into_iter()
		.max_by_key(|&(category, count)| (count, std::cmp::Reverse(category as u8)))
		.map(|(category, _)| category)
		.unwrap_or(Category::Iem)
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::catalog::Site;

	fn site(name: &str) -> Site {
		Site { source: name.into(), name: name.into(), url: String::new() }
	}

	#[test]
	fn plain_diffuse_fields_are_told_from_targets() {
		assert!(is_plain_diffuse_field("KEMAR-DF (KB50XX)"));
		assert!(is_plain_diffuse_field("Diffuse Field"));
		assert!(!is_plain_diffuse_field("∆ 5128DF for 711 - 10dB Tilt"));
		assert!(!is_plain_diffuse_field("Harman AE OE 2018"));
	}

	#[test]
	fn iems_go_past_the_pinna() {
		assert_eq!(for_rig("kemar-kb006x", Category::Iem), for_rig("iec-60318-4", Category::Iem));
		assert_ne!(for_rig("kemar-kb501x", Category::Headphones), for_rig("kemar-kb501x", Category::Iem));
		assert_eq!(for_rig("gras-43ag", Category::Headphones), for_rig("kemar-kb501x", Category::Headphones));
	}

	#[test]
	fn rigs_without_a_fitting_df_of_their_own_take_the_eardrum_one() {
		let eardrum = for_rig("iec-60318-4", Category::Iem);
		assert_eq!(for_rig("hms-ii3", Category::Headphones), eardrum);
		assert_eq!(for_rig("kemar-kb006x", Category::Headphones), eardrum);
		assert!(is_stand_in("hms-ii3", Category::Headphones) && !is_stand_in("hms-ii3", Category::Iem));
		assert!(!teaches_guesser("hms-ii3", Category::Headphones), "a whole head, unlike the rigs the eardrum DF is for");
		assert!(teaches_guesser("kemar-kb006x", Category::Headphones) && teaches_guesser("hms-ii3", Category::Iem));
	}

	#[test]
	fn the_guesser_names_jm1_curves_as_iso() {
		let jm1 = for_rig("bk-5128", Category::Iem).unwrap();
		assert_eq!(Some(guess_class(jm1)), for_rig("iec-60318-4", Category::Iem));
		let over_ear = for_rig("bk-5128", Category::Headphones).unwrap();
		assert_eq!(guess_class(over_ear), over_ear);
	}

	#[test]
	fn unused_fields_go_and_the_rest_are_counted() {
		let entry = |name: &str| DiffuseField {
			name: name.into(),
			category: Category::Iem,
			credit: String::new(),
			curve: 0,
			builtin: None,
			measurements: 0,
		};
		let target = eq_db::catalog::Target {
			name: "Target".into(),
			kind: eq_db::catalog::TargetKind::Curve,
			category: Category::Iem,
			credit: String::new(),
			url: String::new(),
			first_curve: 0,
			df: Some(1),
			df_source: eq_db::catalog::TargetDf::Exact,
			guess_sureness: 0,
			sites: 1,
			dev_only: false,
			rig: None,
			rank: None,
		};
		let mut catalog = Catalog {
			format: eq_db::catalog::CATALOG_FORMAT,
			rigs: vec![],
			sites: vec![site("A")],
			measurers: vec![],
			brands: vec![],
			products: vec![eq_db::catalog::Product {
				brand: 0,
				model: "HD 600".into(),
				variant: String::new(),
				variant_kind: None,
				variant_of: None,
				family: 0,
				category: Category::Headphones,
			}],
			measurements: eq_db::catalog::Measurements {
				site: vec![0, 0],
				product: vec![0, 0],
				df: vec![Some(2), Some(2)],
				..Default::default()
			},
			targets: vec![target],
			diffuse_fields: vec![entry("Unused"), entry("Target only"), entry("Measured")],
			rig_conversions: vec![],
			df_guesser: None,
		};
		let mut curves = vec![vec![0.0], vec![1.0], vec![2.0]];
		drop_unused(&mut catalog, &mut curves);
		let names: Vec<&str> = catalog.diffuse_fields.iter().map(|field| field.name.as_str()).collect();
		assert_eq!(names, ["Target only", "Measured"]);
		assert_eq!(curves, [vec![1.0], vec![2.0]]);
		assert_eq!(catalog.diffuse_fields[1].measurements, 2);
		assert_eq!(catalog.diffuse_fields[1].category, Category::Headphones, "the kind its measurements are");
		assert_eq!((catalog.measurements.df[0], catalog.targets[0].df), (Some(1), Some(0)));
	}
}

//! Conversions that make every measurement read like it was drawn on a B&K 5128. Each DF's
//! curves still differ from the 5128's after their DFs come off, by 3 to 4 dB in an IEM's
//! bass for one, so the gap is measured from headphones measured both ways. A product's
//! measurements under one DF are averaged, then the reference's minus that, and the median
//! across products is the conversion. Two DFs for the same rig differ by exactly the gap
//! between the DF curves, so that conversion needs no measurements.

use std::collections::BTreeMap;

use eq_core::compensation::BUILTIN_COMPENSATIONS;
use eq_db::catalog::{Category, Compensation, DiffuseField, Product};
use eq_db::grid::{self, GRID_POINTS};

use crate::compensation::Measured;
use crate::df_guessing::DfColumns;
use crate::diffuse_fields::DiffuseFields;

/// The DF of the rig everything converts to, per category, by built-in id. IEMs on a 5128
/// take Headphones.com's 5128 IEM DF, and headphones their 5128 DF.
const REFERENCE_DFS: [(Category, &str); 2] = [(Category::Iem, "headphones-com-iem-5128"), (Category::Headphones, "headphones-com-5128")];
/// Fewer products than this measured both ways make too rough a conversion to ship.
const MIN_PRODUCTS: usize = 30;
/// Each product's gap is set to 0 dB on average here, so only shapes are compared.
const ALIGN_HZ: (f64, f64) = (800.0, 1250.0);
/// Where the fit scores split the bass and mids from the treble.
const TREBLE_FROM_HZ: f64 = 6000.0;
/// The median is smoothed over this many grid points each side, about 1/6 octave.
const SMOOTHING_REACH: usize = 3;

pub struct Conversion {
	pub category: Category,
	/// The DF it applies after, and the reference DF it reads like after, as DF indexes.
	pub from: u32,
	pub to: u32,
	/// What to add, in dB on the grid.
	pub gain: Vec<f32>,
	/// Products measured both ways it comes from. Zero when both DFs are for one rig.
	pub products: u32,
	/// How far the two rigs' curves stay apart with each pair of built-in DFs for those rigs
	/// taken off, the pair in use first. Empty when both DFs are for one rig.
	pub fits: Vec<DfFit>,
}

/// How far products measured on two rigs stay apart once one pair of DFs is off. A DF that
/// fits its rig better leaves less gap. Swapping a DF moves every product's gap by the
/// difference between the two, so each pair is scored from the one measured median.
pub struct DfFit {
	pub from: u32,
	pub to: u32,
	/// RMS of the median gap, in dB, below and above 6 kHz.
	pub below_6k: f32,
	pub from_6k_to_12k: f32,
}

/// How much worse than the DF in use another DF for the same rig may fit the measured gap, in
/// dB RMS in each band, and still convert through it. Headphones.com's earlier KEMAR DF is
/// 0.3 dB worse below 6 kHz and better above, and their RA0402 one 2 dB worse in the treble.
const CHAIN_SLACK_DB: f32 = 1.0;

/// The upper end of the treble band a fit is scored over. Past it, rigs and fits scatter
/// too much for the median to say much about the DF.
const FIT_TOP_HZ: f64 = 12000.0;

/// Every measurement, as columns parallel to `measured`.
pub struct Measurements<'a> {
	pub measured: &'a [Measured<'a>],
	/// None for a variation, which another product of its family stands for.
	pub family: &'a [Option<u32>],
	pub df: &'a [Option<u32>],
	pub compensation: &'a [Compensation],
}

/// One family's compensated curves under the DF converted from and the reference.
#[derive(Default)]
struct Sides {
	from: Vec<Vec<f64>>,
	to: Vec<Vec<f64>>,
}

/// One per DF that measurements of a category take off, besides the reference, when enough
/// products were measured both ways or both DFs are for the same rig. Only curves whose site
/// states the rig count, so a wrong guess can't bend it.
pub fn conversions(measurements: &Measurements, fields: &[DiffuseField], field_curves: &[Vec<f32>]) -> Vec<Conversion> {
	let mut found = Vec::new();
	for (category, _) in REFERENCE_DFS {
		let Some(reference) = reference_df(category, fields).map(|index| index as usize) else { continue };
		let same_rig = |field: usize| rig_of(&fields[field]).is_some() && rig_of(&fields[field]) == rig_of(&fields[reference]);
		// The DFs this category's measurements take off, and any for the reference's rig, which
		// a target may be drawn on.
		let mut candidates: Vec<u32> = measurements
			.measured
			.iter()
			.zip(measurements.df)
			.filter(|(entry, _)| entry.category == category)
			.filter_map(|(_, df)| *df)
			.chain((0..fields.len()).filter(|&field| same_rig(field)).map(|field| field as u32))
			.collect();
		candidates.sort_unstable();
		candidates.dedup();
		for from in candidates.into_iter().filter(|&from| from as usize != reference) {
			let conversion = if same_rig(from as usize) {
				let gain = field_curves[from as usize].iter().zip(&field_curves[reference]).map(|(from, to)| from - to).collect();
				Some(Conversion { category, from, to: reference as u32, gain, products: 0, fits: Vec::new() })
			} else {
				measured_gap(category, from, reference as u32, measurements, fields, field_curves)
			};
			found.extend(conversion);
		}
	}
	let chained = chained(&found, fields, field_curves);
	found.extend(chained);
	found
}

/// Conversions for DFs no measurement takes off, like the one Harman's targets are drawn on,
/// through a measured conversion from another DF for the same rig: the gap between the two
/// DFs, which is exact, then the measured one. Only for a DF that fits the measured gap
/// about as well as the one in use, so one for another coupler on that rig stays out.
fn chained(found: &[Conversion], fields: &[DiffuseField], field_curves: &[Vec<f32>]) -> Vec<Conversion> {
	let mut chained = Vec::new();
	for measured in found.iter().filter(|conversion| conversion.products > 0) {
		let fit_of = |from: u32| measured.fits.iter().find(|fit| fit.from == from && fit.to == measured.to);
		let Some(in_use) = fit_of(measured.from) else { continue };
		for (field, _) in fields.iter().enumerate().filter(|(field, _)| *field as u32 != measured.from) {
			let field = field as u32;
			let has_one = found
				.iter()
				.chain(&chained)
				.any(|conversion: &Conversion| conversion.category == measured.category && conversion.from == field);
			let Some(fit) = fit_of(field) else { continue };
			let fits_as_well =
				fit.below_6k <= in_use.below_6k + CHAIN_SLACK_DB && fit.from_6k_to_12k <= in_use.from_6k_to_12k + CHAIN_SLACK_DB;
			if has_one || !fits_as_well {
				continue;
			}
			let gain = (0..GRID_POINTS)
				.map(|point| field_curves[field as usize][point] - field_curves[measured.from as usize][point] + measured.gain[point])
				.collect();
			chained.push(Conversion {
				category: measured.category,
				from: field,
				to: measured.to,
				gain,
				products: measured.products,
				fits: Vec::new(),
			});
		}
	}
	chained
}

/// Each measurement's family, or None for a variation, so ANC off or other pads don't blur the
/// product as it ships in what's averaged over a family.
pub fn shipped_families(measurement_products: &[u32], products: &[Product]) -> Vec<Option<u32>> {
	measurement_products
		.iter()
		.map(|&product| {
			let product = &products[product as usize];
			product.variant_of.is_none().then_some(product.family)
		})
		.collect()
}

/// `conversions` from the DFs in `columns`.
pub fn conversions_for(measured: &[Measured], family: &[Option<u32>], columns: &DfColumns, fields: &DiffuseFields) -> Vec<Conversion> {
	let measurements = Measurements { measured, family, df: &columns.df, compensation: &columns.compensation };
	conversions(&measurements, &fields.list, &fields.curves)
}

/// The DF everything of `category` converts to, as an index into `fields`.
pub fn reference_df(category: Category, fields: &[DiffuseField]) -> Option<u32> {
	let reference_id = reference_builtin(category)?;
	fields.iter().position(|field| field.builtin.as_deref() == Some(reference_id)).map(|index| index as u32)
}

/// The built-in id of the DF everything of `category` converts to.
pub fn reference_builtin(category: Category) -> Option<&'static str> {
	REFERENCE_DFS.iter().find(|(each, _)| *each == category).map(|(_, id)| *id)
}

fn rig_of(field: &DiffuseField) -> Option<eq_core::curve::Rig> {
	let id = field.builtin.as_deref()?;
	BUILTIN_COMPENSATIONS.iter().find(|builtin| builtin.id == id).map(|builtin| builtin.rig)
}

fn measured_gap(
	category: Category,
	from: u32,
	to: u32,
	measurements: &Measurements,
	fields: &[DiffuseField],
	field_curves: &[Vec<f32>],
) -> Option<Conversion> {
	// A BTreeMap, so runs come out the same.
	let mut by_family: BTreeMap<u32, Sides> = BTreeMap::new();
	for (index, entry) in measurements.measured.iter().enumerate() {
		if entry.category != category || !matches!(measurements.compensation[index], Compensation::Rig | Compensation::StandIn) {
			continue;
		}
		let (Some(df), Some(family)) = (measurements.df[index], measurements.family[index]) else { continue };
		if df != from && df != to {
			continue;
		}
		let curve: Vec<f64> = entry.curve.iter().zip(&field_curves[df as usize]).map(|(value, df)| f64::from(value - df)).collect();
		let sides = by_family.entry(family).or_default();
		if df == from {
			sides.from.push(curve)
		} else {
			sides.to.push(curve)
		}
	}
	let both_ways: Vec<&Sides> = by_family.values().filter(|sides| !sides.from.is_empty() && !sides.to.is_empty()).collect();
	if both_ways.len() < MIN_PRODUCTS {
		return None;
	}
	let gaps: Vec<Vec<f64>> = both_ways
		.iter()
		.map(|sides| aligned(&mean(&sides.to).iter().zip(mean(&sides.from)).map(|(to, from)| to - from).collect::<Vec<_>>()))
		.collect();
	let median: Vec<f64> = (0..GRID_POINTS).map(|point| median_of(gaps.iter().map(|gap| gap[point]).collect())).collect();
	let gap = smoothed(&median);
	let fits = fits(&gap, from, to, fields, field_curves);
	Some(Conversion { category, from, to, gain: gap.iter().map(|&value| value as f32).collect(), products: gaps.len() as u32, fits })
}

/// Every pair of built-in DFs for the two rigs scored against the measured `gap`, with the
/// DFs `from` and `to` off. With `to` swapped for another the gap grows by `to` minus it,
/// and with `from` swapped it shrinks by `from` minus it.
fn fits(gap: &[f64], from: u32, to: u32, fields: &[DiffuseField], field_curves: &[Vec<f32>]) -> Vec<DfFit> {
	let same_rig_builtins = |field: u32| -> Vec<u32> {
		let rig = rig_of(&fields[field as usize]);
		let category = fields[field as usize].category;
		let fits_the_same_ears = |other: &DiffuseField| rig.is_some() && rig_of(other) == rig && other.category == category;
		let mut found = vec![field];
		found.extend((0..fields.len() as u32).filter(|&other| other != field && fits_the_same_ears(&fields[other as usize])));
		found
	};
	let mut scored = Vec::new();
	for &from_swap in &same_rig_builtins(from) {
		for &to_swap in &same_rig_builtins(to) {
			let shifted: Vec<f64> = (0..GRID_POINTS)
				.map(|point| {
					let to_change = field_curves[to as usize][point] - field_curves[to_swap as usize][point];
					let from_change = field_curves[from as usize][point] - field_curves[from_swap as usize][point];
					gap[point] + f64::from(to_change - from_change)
				})
				.collect();
			let shifted = aligned(&smoothed(&shifted));
			scored.push(DfFit {
				from: from_swap,
				to: to_swap,
				below_6k: rms_between(&shifted, grid::MIN_HZ, TREBLE_FROM_HZ) as f32,
				from_6k_to_12k: rms_between(&shifted, TREBLE_FROM_HZ, FIT_TOP_HZ) as f32,
			});
		}
	}
	scored
}

fn rms_between(values: &[f64], low_hz: f64, high_hz: f64) -> f64 {
	let inside: Vec<f64> =
		(0..GRID_POINTS).filter(|&point| (low_hz..high_hz).contains(&grid::frequency_at(point))).map(|point| values[point]).collect();
	(inside.iter().map(|value| value * value).sum::<f64>() / inside.len() as f64).sqrt()
}

fn mean(curves: &[Vec<f64>]) -> Vec<f64> {
	(0..GRID_POINTS).map(|point| curves.iter().map(|curve| curve[point]).sum::<f64>() / curves.len() as f64).collect()
}

fn aligned(values: &[f64]) -> Vec<f64> {
	let in_band: Vec<f64> = (0..GRID_POINTS)
		.filter(|&point| (ALIGN_HZ.0..=ALIGN_HZ.1).contains(&grid::frequency_at(point)))
		.map(|point| values[point])
		.collect();
	let level = in_band.iter().sum::<f64>() / in_band.len() as f64;
	values.iter().map(|value| value - level).collect()
}

pub fn median_of(mut values: Vec<f64>) -> f64 {
	values.sort_by(f64::total_cmp);
	let middle = values.len() / 2;
	if values.len().is_multiple_of(2) {
		(values[middle - 1] + values[middle]) / 2.0
	} else {
		values[middle]
	}
}

fn smoothed(values: &[f64]) -> Vec<f64> {
	(0..values.len())
		.map(|index| {
			let from = index.saturating_sub(SMOOTHING_REACH);
			let to = (index + SMOOTHING_REACH + 1).min(values.len());
			values[from..to].iter().sum::<f64>() / (to - from) as f64
		})
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;

	fn field(builtin: &str) -> DiffuseField {
		DiffuseField {
			name: builtin.into(),
			category: Category::Iem,
			credit: String::new(),
			curve: 0,
			builtin: Some(builtin.into()),
			measurements: 0,
		}
	}

	#[test]
	fn a_steady_bass_gap_becomes_the_conversion() {
		let fields = [field("iem"), field("headphones-com-iem-5128")];
		let field_curves = vec![vec![0.0f32; GRID_POINTS], vec![0.0f32; GRID_POINTS]];
		let coupler = vec![0.0f32; GRID_POINTS];
		// The head reads 3 dB lower below 200 Hz and 2 dB higher above 8 kHz.
		let head: Vec<f32> = (0..GRID_POINTS)
			.map(|point| match grid::frequency_at(point) {
				hz if hz < 200.0 => -3.0,
				hz if hz > 8000.0 => 2.0,
				_ => 0.0,
			})
			.collect();
		let mut measured = Vec::new();
		let mut family_of = Vec::new();
		let mut measurement_df = Vec::new();
		for family in 0..MIN_PRODUCTS as u32 {
			measured.push(Measured { site: 0, category: Category::Iem, curve: &coupler });
			measured.push(Measured { site: 1, category: Category::Iem, curve: &head });
			family_of.extend([Some(family), Some(family)]);
			measurement_df.extend([Some(0), Some(1)]);
		}
		let compensation = vec![Compensation::Rig; measured.len()];
		let all = Measurements { measured: &measured, family: &family_of, df: &measurement_df, compensation: &compensation };
		let found = conversions(&all, &fields, &field_curves);
		assert_eq!(found.len(), 1);
		assert_eq!((found[0].from, found[0].to, found[0].products), (0, 1, MIN_PRODUCTS as u32));
		assert!((found[0].gain[0] + 3.0).abs() < 0.01, "{}", found[0].gain[0]);
		assert!(found[0].gain[grid::index_below(1000.0)].abs() < 0.01);
		assert!((found[0].gain[GRID_POINTS - 1] - 2.0).abs() < 0.01, "it keeps the treble: {}", found[0].gain[GRID_POINTS - 1]);
		let few =
			Measurements { measured: &measured[..4], family: &family_of[..4], df: &measurement_df[..4], compensation: &compensation[..4] };
		let too_few = conversions(&few, &fields, &field_curves);
		assert!(too_few.is_empty());
	}

	#[test]
	fn another_df_for_a_rig_is_scored_by_the_gap_it_leaves() {
		// Another 711 DF that's 3 dB higher in the bass takes away the head's bass gap.
		let fields = [field("iem"), field("headphones-com-iem-5128"), field("headphones-com-iem-711")];
		let bass_lift: Vec<f32> = (0..GRID_POINTS).map(|point| if grid::frequency_at(point) < 200.0 { 3.0 } else { 0.0 }).collect();
		let field_curves = vec![vec![0.0f32; GRID_POINTS], vec![0.0f32; GRID_POINTS], bass_lift.clone()];
		let coupler = vec![0.0f32; GRID_POINTS];
		let head: Vec<f32> = bass_lift.iter().map(|lift| -lift).collect();
		let mut measured = Vec::new();
		let mut family_of = Vec::new();
		let mut measurement_df = Vec::new();
		for family in 0..MIN_PRODUCTS as u32 {
			measured.push(Measured { site: 0, category: Category::Iem, curve: &coupler });
			measured.push(Measured { site: 1, category: Category::Iem, curve: &head });
			family_of.extend([Some(family), Some(family)]);
			measurement_df.extend([Some(0), Some(1)]);
		}
		let compensation = vec![Compensation::Rig; measured.len()];
		let all = Measurements { measured: &measured, family: &family_of, df: &measurement_df, compensation: &compensation };
		let found = conversions(&all, &fields, &field_curves);
		let measured_gap = found.iter().find(|conversion| conversion.products > 0).unwrap();
		let in_use = &measured_gap.fits[0];
		assert_eq!((in_use.from, in_use.to), (0, 1), "the pair in use comes first");
		let swapped = measured_gap.fits.iter().find(|fit| fit.from == 2).unwrap();
		assert!(in_use.below_6k > 1.0 && swapped.below_6k < 0.5, "{} then {}", in_use.below_6k, swapped.below_6k);
	}

	#[test]
	fn a_df_for_a_measured_rig_converts_through_its_conversion_if_it_fits() {
		let headphones = |builtin: &str| DiffuseField { category: Category::Headphones, ..field(builtin) };
		let fields = [
			headphones("headphones-com-kemar-ra0045"),
			headphones("headphones-com-5128"),
			headphones("kemar-kb50xx"),
			headphones("headphones-com-kemar-ra0402"),
		];
		// The earlier KEMAR DF is 0.5 dB above the one in use, and the RA0402 one 4 dB below it
		// over the treble.
		let treble =
			|db: f32| (0..GRID_POINTS).map(|point| if grid::frequency_at(point) > 6000.0 { db } else { 0.0 }).collect::<Vec<f32>>();
		let field_curves = vec![vec![0.0f32; GRID_POINTS], vec![0.0f32; GRID_POINTS], vec![0.5f32; GRID_POINTS], treble(-4.0)];
		let kemar = vec![0.0f32; GRID_POINTS];
		let head: Vec<f32> = (0..GRID_POINTS).map(|point| if grid::frequency_at(point) < 200.0 { -3.0 } else { 0.0 }).collect();
		let mut measured = Vec::new();
		let mut family_of = Vec::new();
		let mut measurement_df = Vec::new();
		for family in 0..MIN_PRODUCTS as u32 {
			measured.push(Measured { site: 0, category: Category::Headphones, curve: &kemar });
			measured.push(Measured { site: 1, category: Category::Headphones, curve: &head });
			family_of.extend([Some(family), Some(family)]);
			measurement_df.extend([Some(0), Some(1)]);
		}
		let compensation = vec![Compensation::Rig; measured.len()];
		let all = Measurements { measured: &measured, family: &family_of, df: &measurement_df, compensation: &compensation };
		let found = conversions(&all, &fields, &field_curves);
		let direct = found.iter().find(|conversion| conversion.from == 0).unwrap();
		let earlier = found.iter().find(|conversion| conversion.from == 2).expect("the earlier KEMAR DF converts through RA0045");
		assert_eq!((earlier.to, earlier.products), (1, direct.products));
		for point in 0..GRID_POINTS {
			assert!((earlier.gain[point] - (direct.gain[point] + 0.5)).abs() < 1e-5);
		}
		assert!(!found.iter().any(|conversion| conversion.from == 3), "RA0402 fits too badly to convert through it");
	}

	#[test]
	fn two_dfs_for_one_rig_convert_exactly() {
		let fields = [field("headphones-com-5128"), field("headphones-com-iem-5128")];
		let field_curves = vec![vec![2.0f32; GRID_POINTS], vec![0.5f32; GRID_POINTS]];
		let curve = vec![0.0f32; GRID_POINTS];
		let measured = [Measured { site: 0, category: Category::Iem, curve: &curve }];
		let one = Measurements { measured: &measured, family: &[Some(0)], df: &[Some(0)], compensation: &[Compensation::Guessed] };
		let found = conversions(&one, &fields, &field_curves);
		// IEMs go from the 5128 headphone DF to the IEM one, and headphones the other way.
		let iem = found.iter().find(|conversion| conversion.category == Category::Iem).unwrap();
		assert_eq!((iem.from, iem.to, iem.products), (0, 1, 0));
		assert!(iem.gain.iter().all(|&value| value == 1.5));
		let headphones = found.iter().find(|conversion| conversion.category == Category::Headphones).unwrap();
		assert!(headphones.gain.iter().all(|&value| value == -1.5));
	}
}

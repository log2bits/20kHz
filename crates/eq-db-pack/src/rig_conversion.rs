//! Conversions that make every measurement read like it was drawn on a B&K 5128. Each DF's
//! curves still differ from the 5128's after their DFs come off, by 3 to 4 dB in an IEM's
//! bass for one, so the gap is measured from headphones measured both ways. A product's
//! measurements under one DF are averaged, then the reference's minus that, and the median
//! across products is the conversion. Two DFs for the same rig differ by exactly the gap
//! between the DF curves, so that conversion needs no measurements.
//!
//! A measured conversion is only right on average, so it comes with its own error: how far
//! each product's gap sits from it. Part of that is the measurements' own error, since each
//! side is an average of a few measurements, and the base spread already counts that. So the
//! spread an average of n measurements has, the base covariance over n for each side, comes
//! off first.

use std::collections::BTreeMap;

use eq_core::compensation::BUILTIN_COMPENSATIONS;
use eq_db::catalog::{Category, Compensation, DiffuseField};
use eq_db::grid::{self, GRID_POINTS};

use crate::compensation::Measured;
use crate::spread::{covariance_of, error_model, ErrorModel, Spread};

/// The DF of the rig everything converts to, per category, by built-in id. IEMs on a 5128
/// take Crinacle's JM-1, and headphones the head's own DF.
const REFERENCE_DFS: [(Category, &str); 2] = [(Category::Iem, "jm-1"), (Category::Headphones, "5128")];
/// Fewer products than this measured both ways make too rough a conversion to ship.
const MIN_PRODUCTS: usize = 30;
/// Each product's gap is set to 0 dB on average here, so only shapes are compared.
const ALIGN_HZ: (f64, f64) = (800.0, 1250.0);
/// Above here the gap turns on insertion depth and pad seal more than on the rig, so the
/// conversion fades out to nothing by `FADE_END_HZ`.
const FADE_START_HZ: f64 = 6000.0;
const FADE_END_HZ: f64 = 10000.0;
/// The median is smoothed over this many grid points each side, about 1/6 octave.
const SMOOTHING_REACH: usize = 3;
/// A product whose gap strays past this anywhere has a broken curve, not a rig gap.
const MAX_DEVIATION_DB: f64 = 25.0;

pub struct Conversion {
	pub category: Category,
	/// The DF it applies after, and the reference DF it reads like after, as DF indexes.
	pub from: u32,
	pub to: u32,
	/// What to add, in dB on the grid.
	pub gain: Vec<f32>,
	/// Products measured both ways it comes from. Zero when both DFs are for one rig.
	pub products: u32,
	/// How far one product's gap is from the conversion, past the measurements' own error.
	/// None for an exact conversion.
	pub error: Option<ErrorModel>,
}

/// Every measurement, as columns parallel to `measured`.
pub struct Measurements<'a> {
	pub measured: &'a [Measured<'a>],
	pub family: &'a [u32],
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
/// states the rig count, so a wrong guess can't bend it. `spreads` are the base measurement
/// errors, per category.
pub fn conversions(measurements: &Measurements, fields: &[DiffuseField], field_curves: &[Vec<f32>], spreads: &[Spread]) -> Vec<Conversion> {
	let mut found = Vec::new();
	for (category, reference_id) in REFERENCE_DFS {
		let Some(reference) = fields.iter().position(|field| field.builtin.as_deref() == Some(reference_id)) else { continue };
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
			let base_error = spreads.iter().find(|spread| spread.category == category).map(|spread| &spread.error);
			let conversion = if same_rig(from as usize) {
				let gain = field_curves[from as usize].iter().zip(&field_curves[reference]).map(|(from, to)| from - to).collect();
				Some(Conversion { category, from, to: reference as u32, gain, products: 0, error: None })
			} else {
				measured_gap(category, from, reference as u32, measurements, field_curves, base_error)
			};
			found.extend(conversion);
		}
	}
	found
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
	field_curves: &[Vec<f32>],
	base_error: Option<&ErrorModel>,
) -> Option<Conversion> {
	// A BTreeMap, so runs come out the same.
	let mut by_family: BTreeMap<u32, Sides> = BTreeMap::new();
	for (index, entry) in measurements.measured.iter().enumerate() {
		if entry.category != category || measurements.compensation[index] != Compensation::Rig {
			continue;
		}
		let Some(df) = measurements.df[index] else { continue };
		if df != from && df != to {
			continue;
		}
		let curve: Vec<f64> = entry.curve.iter().zip(&field_curves[df as usize]).map(|(value, df)| f64::from(value - df)).collect();
		let sides = by_family.entry(measurements.family[index]).or_default();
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
	let gain: Vec<f64> = smoothed(&median).iter().enumerate().map(|(point, value)| value * fade(grid::frequency_at(point))).collect();
	let error = base_error.map(|base| gap_error(&gaps, &both_ways, &gain, base));
	Some(Conversion { category, from, to, gain: gain.iter().map(|&value| value as f32).collect(), products: gaps.len() as u32, error })
}

/// The spread of each product's gap around the conversion as applied, faded treble included,
/// with the share the measurements' own error explains taken off. Level doesn't count, since
/// the EQ sets its own, so each gap's mean comes off first.
fn gap_error(gaps: &[Vec<f64>], sides: &[&Sides], gain: &[f64], base: &ErrorModel) -> ErrorModel {
	let mut deviations = Vec::new();
	let mut noise_share = 0.0;
	for (gap, sides) in gaps.iter().zip(sides) {
		let deviation: Vec<f64> = gap.iter().zip(gain).map(|(gap, gain)| gap - gain).collect();
		let level = deviation.iter().sum::<f64>() / deviation.len() as f64;
		let deviation: Vec<f64> = deviation.iter().map(|value| value - level).collect();
		if deviation.iter().any(|value| value.abs() > MAX_DEVIATION_DB) {
			continue;
		}
		deviations.push(deviation);
		noise_share += 1.0 / sides.from.len() as f64 + 1.0 / sides.to.len() as f64;
	}
	noise_share /= deviations.len().max(1) as f64;
	let mut covariance = covariance_of(&deviations);
	for (row, base_row) in covariance.iter_mut().zip(base.covariance()) {
		row.iter_mut().zip(base_row).for_each(|(cell, base)| *cell -= noise_share * base);
	}
	error_model(&covariance)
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

fn median_of(mut values: Vec<f64>) -> f64 {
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

/// 1 up to the fade's start, 0 past its end, and a straight line in log frequency between.
fn fade(hz: f64) -> f64 {
	((FADE_END_HZ / hz).ln() / (FADE_END_HZ / FADE_START_HZ).ln()).clamp(0.0, 1.0)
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
		let fields = [field("iem"), field("jm-1")];
		let field_curves = vec![vec![0.0f32; GRID_POINTS], vec![0.0f32; GRID_POINTS]];
		let coupler = vec![0.0f32; GRID_POINTS];
		// The head reads 3 dB lower below 200 Hz.
		let head: Vec<f32> = (0..GRID_POINTS).map(|point| if grid::frequency_at(point) < 200.0 { -3.0 } else { 0.0 }).collect();
		let mut measured = Vec::new();
		let mut family_of = Vec::new();
		let mut measurement_df = Vec::new();
		for family in 0..MIN_PRODUCTS as u32 {
			measured.push(Measured { site: 0, category: Category::Iem, curve: &coupler });
			measured.push(Measured { site: 1, category: Category::Iem, curve: &head });
			family_of.extend([family, family]);
			measurement_df.extend([Some(0), Some(1)]);
		}
		let compensation = vec![Compensation::Rig; measured.len()];
		let all = Measurements { measured: &measured, family: &family_of, df: &measurement_df, compensation: &compensation };
		let found = conversions(&all, &fields, &field_curves, &[]);
		assert_eq!(found.len(), 1);
		assert_eq!((found[0].from, found[0].to, found[0].products), (0, 1, MIN_PRODUCTS as u32));
		assert!((found[0].gain[0] + 3.0).abs() < 0.01, "{}", found[0].gain[0]);
		assert!(found[0].gain[grid::index_below(1000.0)].abs() < 0.01);
		assert_eq!(found[0].gain[GRID_POINTS - 1], 0.0, "it fades out in the treble");
		let few =
			Measurements { measured: &measured[..4], family: &family_of[..4], df: &measurement_df[..4], compensation: &compensation[..4] };
		let too_few = conversions(&few, &fields, &field_curves, &[]);
		assert!(too_few.is_empty());
	}

	#[test]
	fn two_dfs_for_one_rig_convert_exactly() {
		let fields = [field("5128"), field("jm-1")];
		let field_curves = vec![vec![2.0f32; GRID_POINTS], vec![0.5f32; GRID_POINTS]];
		let curve = vec![0.0f32; GRID_POINTS];
		let measured = [Measured { site: 0, category: Category::Iem, curve: &curve }];
		let one = Measurements { measured: &measured, family: &[0], df: &[Some(0)], compensation: &[Compensation::Guessed] };
		let found = conversions(&one, &fields, &field_curves, &[]);
		// IEMs go from the 5128 DF to JM-1, and headphones the other way.
		let iem = found.iter().find(|conversion| conversion.category == Category::Iem).unwrap();
		assert_eq!((iem.from, iem.to, iem.products), (0, 1, 0));
		assert!(iem.gain.iter().all(|&value| value == 1.5));
		let headphones = found.iter().find(|conversion| conversion.category == Category::Headphones).unwrap();
		assert!(headphones.gain.iter().all(|&value| value == -1.5));
	}
}

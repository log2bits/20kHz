//! A second opinion on a guessed DF from other people's measurements of the same product. A
//! headphone's own tuning can look like a rig's fingerprint to the guesser, but it's the same in
//! every measurement of it, so reading a curve through each DF and seeing which lands closest
//! to other people's curves of it says mostly which rig it was on. Only curves whose site states
//! the rig are compared against, so one guess can't prop up another.

use std::collections::HashMap;

use eq_db::catalog::{Category, Compensation};
use eq_db::df_guess::GuessOutput;
use eq_db::grid;

use crate::compensation::Measured;
use crate::rig_conversion::{self, Conversion};

/// The band curves are leveled and compared over.
const COMPARED_HZ: (f64, f64) = (100.0, 10000.0);
/// How many log odds a dB RMS closer to other people's measurements counts for, per kind.
/// Fitted held out by person in tools/rig-labels/product_weights.py, on top of the guesser's
/// own odds. In-ears are left out. With their run's mix as the prior they were 99.1% right
/// with the check or without it, and on a 711 site it called lone in-ears 5128 again, since a
/// seal that changes the bass looks like the gap between the two rigs.
const LOG_ODDS_PER_DB: [(Category, f32); 1] = [(Category::Headphones, 2.1)];

/// Curves of each product from sites that state their rig, as the app compares them.
pub struct References {
	by_product: HashMap<u32, Vec<(u16, Vec<f32>)>>,
	compared: Vec<bool>,
}

/// One measurement as the check sees it.
pub struct Columns<'a> {
	pub measured: &'a [Measured<'a>],
	pub product: &'a [u32],
	pub measurer: &'a [u16],
	pub df: &'a [Option<u32>],
	pub compensation: &'a [Compensation],
}

impl References {
	pub fn new(columns: &Columns, conversions: &[Conversion], field_curves: &[Vec<f32>], reference_dfs: &[(Category, u32)]) -> References {
		let compared: Vec<bool> = grid::frequencies().iter().map(|&hz| hz >= COMPARED_HZ.0 && hz <= COMPARED_HZ.1).collect();
		let mut by_product: HashMap<u32, Vec<(u16, Vec<f32>)>> = HashMap::new();
		for (index, entry) in columns.measured.iter().enumerate() {
			let stated = matches!(columns.compensation[index], Compensation::Rig | Compensation::StandIn);
			let Some(df) = columns.df[index].filter(|_| stated) else { continue };
			let Some(curve) = comparable(entry, df, conversions, field_curves, reference_dfs, &compared) else { continue };
			by_product.entry(columns.product[index]).or_default().push((columns.measurer[index], curve));
		}
		References { by_product, compared }
	}

	/// `probabilities` with each DF's raw-measurement output weighed by how close the curve
	/// lands to other people's measurements of its product read through that DF. The share
	/// that's a raw measurement at all stays the same. Unchanged when nobody else measured the
	/// product or a DF can't be read on the reference rig.
	#[allow(clippy::too_many_arguments)]
	pub fn weighed(
		&self,
		entry: &Measured,
		product: u32,
		measurer: u16,
		probabilities: &[f32],
		outputs: &[GuessOutput],
		conversions: &[Conversion],
		field_curves: &[Vec<f32>],
		reference_dfs: &[(Category, u32)],
	) -> Vec<f32> {
		let unchanged = probabilities.to_vec();
		let others: Vec<&Vec<f32>> =
			self.by_product.get(&product).into_iter().flatten().filter(|(who, _)| *who != measurer).map(|(_, curve)| curve).collect();
		let Some(&(_, per_db)) = LOG_ODDS_PER_DB.iter().find(|(category, _)| *category == entry.category) else { return unchanged };
		if others.is_empty() {
			return unchanged;
		}
		let reference = median(&others);
		let mut gaps: Vec<(usize, f32)> = Vec::new();
		for (output, kind) in outputs.iter().enumerate() {
			let GuessOutput::Measurement { df, category } = *kind else { continue };
			if category != entry.category || probabilities[output] <= 0.0 {
				continue;
			}
			let Some(curve) = comparable(entry, df, conversions, field_curves, reference_dfs, &self.compared) else { return unchanged };
			gaps.push((output, leveled_rms(&curve, &reference, &self.compared)));
		}
		if gaps.len() < 2 {
			return unchanged;
		}
		let closest = gaps.iter().map(|(_, gap)| *gap).fold(f32::MAX, f32::min);
		let before: f32 = gaps.iter().map(|&(output, _)| probabilities[output]).sum();
		let weighed: Vec<(usize, f32)> =
			gaps.iter().map(|&(output, gap)| (output, probabilities[output] * (-per_db * (gap - closest)).exp())).collect();
		let after: f32 = weighed.iter().map(|(_, value)| value).sum();
		let mut result = unchanged;
		weighed.into_iter().for_each(|(output, value)| result[output] = value * before / after);
		result
	}
}

/// A curve with `df` off and the conversion to its kind's reference rig on, leveled over the
/// compared band. None when that DF has no conversion.
fn comparable(
	entry: &Measured,
	df: u32,
	conversions: &[Conversion],
	field_curves: &[Vec<f32>],
	reference_dfs: &[(Category, u32)],
	compared: &[bool],
) -> Option<Vec<f32>> {
	let is_reference = reference_dfs.iter().any(|&(category, reference)| category == entry.category && reference == df);
	let conversion = conversions.iter().find(|conversion| conversion.category == entry.category && conversion.from == df);
	if !is_reference && conversion.is_none() {
		return None;
	}
	let field = &field_curves[df as usize];
	let curve: Vec<f32> = (0..entry.curve.len())
		.map(|point| entry.curve[point] - field[point] + conversion.map_or(0.0, |conversion| conversion.gain[point]))
		.collect();
	let level = band_mean(&curve, compared);
	Some(curve.iter().map(|value| value - level).collect())
}

fn band_mean(curve: &[f32], compared: &[bool]) -> f32 {
	let (sum, count) =
		curve.iter().zip(compared).filter(|(_, &inside)| inside).fold((0.0, 0), |(sum, count), (value, _)| (sum + value, count + 1));
	sum / count.max(1) as f32
}

/// RMS over the compared band once the two are level there.
fn leveled_rms(curve: &[f32], reference: &[f32], compared: &[bool]) -> f32 {
	let difference: Vec<f32> = curve.iter().zip(reference).map(|(a, b)| a - b).collect();
	let level = band_mean(&difference, compared);
	let (sum, count) = difference
		.iter()
		.zip(compared)
		.filter(|(_, &inside)| inside)
		.fold((0.0, 0), |(sum, count), (value, _)| (sum + (value - level).powi(2), count + 1));
	(sum / count.max(1) as f32).sqrt()
}

fn median(curves: &[&Vec<f32>]) -> Vec<f32> {
	(0..curves[0].len())
		.map(|point| {
			let mut values: Vec<f32> = curves.iter().map(|curve| curve[point]).collect();
			values.sort_by(f32::total_cmp);
			let middle = values.len() / 2;
			if values.len() % 2 == 1 {
				values[middle]
			} else {
				(values[middle - 1] + values[middle]) / 2.0
			}
		})
		.collect()
}

/// The reference DF of each kind, as `rig_conversion` picks it.
pub fn reference_dfs(fields: &[eq_db::catalog::DiffuseField]) -> Vec<(Category, u32)> {
	[Category::Iem, Category::Headphones]
		.into_iter()
		.filter_map(|category| rig_conversion::reference_df(category, fields).map(|df| (category, df)))
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::grid::GRID_POINTS;

	#[test]
	fn the_df_that_lands_closer_to_other_people_gains() {
		let first: Vec<f32> = (0..GRID_POINTS).map(|point| (point as f32 / 30.0).sin() * 4.0).collect();
		let second: Vec<f32> = vec![0.0; GRID_POINTS];
		let fields = vec![first.clone(), second];
		let product_shape: Vec<f32> = (0..GRID_POINTS).map(|point| point as f32 / 100.0).collect();
		// Other people measured the product on the first rig, and so did this curve.
		let theirs: Vec<f32> = product_shape.iter().zip(&first).map(|(shape, field)| shape + field).collect();
		let measured = [
			Measured { site: 0, category: Category::Headphones, curve: &theirs },
			Measured { site: 1, category: Category::Headphones, curve: &theirs },
		];
		let columns = Columns {
			measured: &measured,
			product: &[7, 7],
			measurer: &[1, 2],
			df: &[Some(0), None],
			compensation: &[Compensation::Rig, Compensation::None],
		};
		let reference_dfs = [(Category::Headphones, 0), (Category::Headphones, 1)];
		let references = References::new(&columns, &[], &fields, &reference_dfs);
		let outputs = [
			GuessOutput::Measurement { df: 0, category: Category::Headphones },
			GuessOutput::Measurement { df: 1, category: Category::Headphones },
			GuessOutput::Unknown,
		];
		let weighed = references.weighed(&measured[1], 7, 2, &[0.3, 0.6, 0.1], &outputs, &[], &fields, &reference_dfs);
		assert!(weighed[0] > 0.6, "{weighed:?}");
		assert!((weighed[0] + weighed[1] - 0.9).abs() < 1e-5);
		assert!((weighed[2] - 0.1).abs() < 1e-6);
		let alone = references.weighed(&measured[1], 8, 2, &[0.3, 0.6, 0.1], &outputs, &[], &fields, &reference_dfs);
		assert_eq!(alone, vec![0.3, 0.6, 0.1]);
	}
}

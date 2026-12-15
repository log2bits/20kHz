//! What follows once every measurement has a product, a kind and a DF: conversions to the
//! reference rig, how much sites disagree on one product, what products of a kind typically
//! measure like, and each product's and family's shape.

use std::collections::HashMap;

use eq_db::catalog::{Category, CurveProblem, MeasurementSpread, Product};

use crate::compensation::{self, Measured};
use crate::curve_problems;
use crate::df_guessing::DfColumns;
use crate::diffuse_fields::DiffuseFields;
use crate::population::{self, Population};
use crate::rig_conversion::{self, Conversion};
use crate::spread::{self, Spread};

pub struct Derived {
	/// Conversions to the 5128, by index into the DFs before unused ones are dropped.
	pub conversions: Vec<Conversion>,
	pub spreads: Vec<Spread>,
	pub populations: Vec<Population>,
	/// One per product, then one per family.
	pub shapes: Vec<Option<Vec<f32>>>,
	pub family_shapes: Vec<Option<Vec<f32>>>,
	pub family_measurements: Vec<usize>,
	/// Per measurement, why it's far from other people's of the same product, when it is.
	pub problems: Vec<Option<CurveProblem>>,
	/// Per product, how much people's measurements of it differ, when enough people did.
	pub product_spreads: Vec<Option<MeasurementSpread>>,
}

/// `measurement_products` and `people`, who measured each with one person's names as one, are
/// per measurement.
#[allow(clippy::too_many_arguments)]
pub fn derive(
	measured: &[Measured],
	measurement_products: &[u32],
	people: &[u32],
	products: &[Product],
	family_count: usize,
	columns: &DfColumns,
	fields: &DiffuseFields,
) -> Derived {
	let family_of = rig_conversion::shipped_families(measurement_products, products);
	let conversions = rig_conversion::conversions_for(measured, &family_of, columns, fields);
	// Shapes compare curves as the app draws them, converted to the 5128.
	let converted_dfs: Vec<(Category, u32, Vec<f32>)> = conversions
		.iter()
		.map(|conversion| {
			let df = &fields.curves[conversion.from as usize];
			(conversion.category, conversion.from, df.iter().zip(&conversion.gain).map(|(df, gain)| df - gain).collect())
		})
		.collect();
	let measurement_dfs: Vec<Option<&[f32]>> = measured
		.iter()
		.zip(&columns.df)
		.map(|(entry, field)| {
			let field = (*field)?;
			let converted = converted_dfs.iter().find(|(category, from, _)| *category == entry.category && *from == field);
			Some(converted.map_or(fields.curves[field as usize].as_slice(), |(_, _, curve)| curve.as_slice()))
		})
		.collect();
	let compensated = compensation::compensate(measured, &measurement_dfs);
	let in_reference = |category: Category, df: u32| {
		Some(df) == rig_conversion::reference_df(category, &fields.list)
			|| converted_dfs.iter().any(|(each, from, _)| *each == category && *from == df)
	};
	let reference_curves: Vec<Option<Vec<f64>>> = measured
		.iter()
		.zip(&columns.df)
		.zip(&measurement_dfs)
		.map(|((entry, df), field)| {
			let (df, field) = ((*df)?, (*field)?);
			in_reference(entry.category, df).then(|| entry.curve.iter().zip(field).map(|(value, df)| f64::from(value - df)).collect())
		})
		.collect();
	let checked = checked(measured, measurement_products, people, &reference_curves);
	let problems = problems(&checked, measured, fields, &converted_dfs, &in_reference);
	let product_spreads = ranked_spreads(&curve_problems::spreads(&checked, &problems), products);
	let by_product = spread::product_sites(measured, measurement_products, &reference_curves);
	let spreads = spread::spreads(&by_product);
	let listed_curves: Vec<Option<Vec<f64>>> =
		reference_curves.iter().zip(&family_of).map(|(curve, family)| family.and(curve.clone())).collect();
	let listed_products = spread::product_sites(measured, measurement_products, &listed_curves);
	let populations = population::populations(&listed_products, &spreads);
	let mut family_measurements = vec![0; family_count];
	family_of.iter().flatten().for_each(|&family| family_measurements[family as usize] += 1);
	Derived {
		conversions,
		spreads,
		populations,
		shapes: mean_shapes(
			products.len(),
			&averaged(&measurement_products.iter().copied().map(Some).collect::<Vec<_>>(), &problems),
			&compensated,
		),
		family_shapes: mean_shapes(family_count, &averaged(&family_of, &problems), &compensated),
		family_measurements,
		problems,
		product_spreads,
	}
}

/// Each measurement's group, or None for one far from other people's that stays out of it.
fn averaged(group_of: &[Option<u32>], problems: &[Option<CurveProblem>]) -> Vec<Option<u32>> {
	group_of.iter().zip(problems).map(|(group, problem)| group.filter(|_| problem.is_none())).collect()
}

fn checked<'a>(
	measured: &[Measured],
	measurement_products: &[u32],
	people: &[u32],
	reference_curves: &'a [Option<Vec<f64>>],
) -> Vec<curve_problems::Measurement<'a>> {
	measured
		.iter()
		.enumerate()
		.map(|(index, entry)| curve_problems::Measurement {
			category: entry.category,
			product: measurement_products[index],
			person: people[index],
			curve: reference_curves[index].as_deref(),
		})
		.collect()
}

/// Each product's spread with the share of its kind whose measurements agree better.
fn ranked_spreads(spreads: &HashMap<u32, f64>, products: &[Product]) -> Vec<Option<MeasurementSpread>> {
	let mut by_category: HashMap<Category, Vec<f64>> = HashMap::new();
	for (&product, &spread) in spreads {
		by_category.entry(products[product as usize].category).or_default().push(spread);
	}
	by_category.values_mut().for_each(|values| values.sort_by(f64::total_cmp));
	(0..products.len() as u32)
		.map(|product| {
			let spread = *spreads.get(&product)?;
			let kind = &by_category[&products[product as usize].category];
			let agree_better = kind.partition_point(|&other| other < spread);
			let more_than = (100.0 * agree_better as f64 / kind.len() as f64).round() as u8;
			Some(MeasurementSpread { db: ((spread * 10.0).round() / 10.0) as f32, more_than })
		})
		.collect()
}

/// Why each measurement is far from other people's of the same product, when it is, trying
/// every other DF its kind converts from as a cause.
fn problems(
	checked: &[curve_problems::Measurement],
	measured: &[Measured],
	fields: &DiffuseFields,
	converted_dfs: &[(Category, u32, Vec<f32>)],
	in_reference: &dyn Fn(Category, u32) -> bool,
) -> Vec<Option<CurveProblem>> {
	let mut other_dfs: Vec<(Category, u32)> = converted_dfs.iter().map(|(category, df, _)| (*category, *df)).collect();
	other_dfs.extend(
		[Category::Iem, Category::Headphones]
			.into_iter()
			.filter_map(|category| Some((category, rig_conversion::reference_df(category, &fields.list)?))),
	);
	let read_with = |index: usize, df: u32| -> Option<Vec<f64>> {
		let entry = &measured[index];
		if !in_reference(entry.category, df) {
			return None;
		}
		let field = converted_dfs
			.iter()
			.find(|(category, from, _)| *category == entry.category && *from == df)
			.map_or(fields.curves[df as usize].as_slice(), |(_, _, curve)| curve.as_slice());
		Some(entry.curve.iter().zip(field).map(|(value, df)| f64::from(value - df)).collect())
	};
	curve_problems::find(checked, &other_dfs, read_with)
}

/// Each group's shape: the average of its members' shapes, when any have one.
/// Measurements in no group, None in `group_of`, are left out.
fn mean_shapes(group_count: usize, group_of: &[Option<u32>], shapes: &[Option<Vec<f32>>]) -> Vec<Option<Vec<f32>>> {
	let mut sums: Vec<Option<(Vec<f32>, usize)>> = vec![None; group_count];
	for (&group, shape) in group_of.iter().zip(shapes) {
		let (Some(group), Some(shape)) = (group, shape) else { continue };
		let (sum, count) = sums[group as usize].get_or_insert_with(|| (vec![0.0; shape.len()], 0));
		sum.iter_mut().zip(shape).for_each(|(total, value)| *total += value);
		*count += 1;
	}
	sums.into_iter().map(|entry| entry.map(|(sum, count)| sum.into_iter().map(|total| total / count as f32).collect())).collect()
}

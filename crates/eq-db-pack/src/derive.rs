//! What follows once every measurement has a product, a kind and a DF: conversions to the
//! reference rig, how much sites disagree on one product, what products of a kind typically
//! measure like, and each product's and family's shape.

use eq_db::catalog::{Category, Product};

use crate::compensation::{self, Measured};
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
}

/// `measurement_products` is per measurement.
pub fn derive(
	measured: &[Measured],
	measurement_products: &[u32],
	products: &[Product],
	family_count: usize,
	columns: &DfColumns,
	fields: &DiffuseFields,
) -> Derived {
	// Variations stay out of what's averaged over a family, so ANC off or other pads don't
	// blur the product as it ships.
	let family_of: Vec<Option<u32>> = measurement_products
		.iter()
		.map(|&product| {
			let product = &products[product as usize];
			product.variant_of.is_none().then_some(product.family)
		})
		.collect();
	let rig_columns = rig_conversion::Measurements { measured, family: &family_of, df: &columns.df, compensation: &columns.compensation };
	let conversions = rig_conversion::conversions(&rig_columns, &fields.list, &fields.curves);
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
		shapes: mean_shapes(products.len(), &measurement_products.iter().copied().map(Some).collect::<Vec<_>>(), &compensated),
		family_shapes: mean_shapes(family_count, &family_of, &compensated),
		family_measurements,
	}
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

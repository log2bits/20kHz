//! Takes each site's rig out of its curves so shapes compare across sites, using the
//! Diffuse Field the site publishes. A site that publishes none gets no shape, so its
//! curves stay out of similarity and the spread rather than leaning on a guess.

use eq_db::catalog::{Category, Compensation};
use eq_db::similar;

/// One measurement as compensation sees it: which site, what kind, and its average curve.
pub struct Measured<'a> {
	pub site: usize,
	pub category: Category,
	pub curve: &'a [f32],
}

pub struct Compensated {
	/// Each measurement's shape, or None when its site has no DF or nothing sensible came out.
	pub shapes: Vec<Option<Vec<f32>>>,
	pub site_compensation: Vec<Compensation>,
}

/// More than this between a shape's highest and lowest point is a broken curve, not a
/// headphone.
const MAX_SHAPE_SPAN_DB: f32 = 60.0;

pub fn compensate(measured: &[Measured], site_dfs: &[Option<Vec<f32>>]) -> Compensated {
	let site_compensation = site_dfs.iter().map(|df| if df.is_some() { Compensation::Target } else { Compensation::None }).collect();
	let shapes = measured
		.iter()
		.map(|entry| {
			let df = site_dfs[entry.site].as_ref()?;
			let difference: Vec<f32> = entry.curve.iter().zip(df).map(|(value, df)| value - df).collect();
			let shape = similar::shape_of(&difference);
			let span = shape.iter().copied().fold(f32::MIN, f32::max) - shape.iter().copied().fold(f32::MAX, f32::min);
			(span.is_finite() && span <= MAX_SHAPE_SPAN_DB).then_some(shape)
		})
		.collect();
	Compensated { shapes, site_compensation }
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::grid::GRID_POINTS;

	#[test]
	fn only_sites_with_a_df_get_shapes() {
		let df: Vec<f32> = (0..GRID_POINTS).map(|point| (point as f32 / 40.0).sin() * 6.0).collect();
		let curve: Vec<f32> = df.iter().map(|value| value + 3.0).collect();
		let measured =
			[Measured { site: 0, category: Category::Iem, curve: &curve }, Measured { site: 1, category: Category::Iem, curve: &curve }];
		let result = compensate(&measured, &[Some(df), None]);
		assert_eq!(result.site_compensation, vec![Compensation::Target, Compensation::None]);
		assert!(result.shapes[0].is_some());
		assert!(result.shapes[1].is_none());
	}
}

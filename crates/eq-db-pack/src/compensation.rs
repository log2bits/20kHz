//! Takes each rig out of its curves so shapes compare across sites, using each
//! measurement's Diffuse Field. A measurement without one gets no shape, so its curves stay out of
//! similarity and the spread rather than leaning on a guess.

use eq_db::catalog::Category;
use eq_db::similar;

/// One measurement as compensation sees it: which site, what kind, and its average curve.
pub struct Measured<'a> {
	pub site: usize,
	pub category: Category,
	pub curve: &'a [f32],
}

/// More than this between a shape's highest and lowest point is a broken curve, not a
/// headphone.
const MAX_SHAPE_SPAN_DB: f32 = 60.0;

/// Each measurement's shape, or None when it has no DF or nothing sensible came out.
/// `measurement_dfs` is parallel to `measured`.
pub fn compensate(measured: &[Measured], measurement_dfs: &[Option<&[f32]>]) -> Vec<Option<Vec<f32>>> {
	measured
		.iter()
		.zip(measurement_dfs)
		.map(|(entry, df)| {
			let df = (*df)?;
			let difference: Vec<f32> = entry.curve.iter().zip(df).map(|(value, df)| value - df).collect();
			let shape = similar::shape_of(&difference);
			let span = shape.iter().copied().fold(f32::MIN, f32::max) - shape.iter().copied().fold(f32::MAX, f32::min);
			(span.is_finite() && span <= MAX_SHAPE_SPAN_DB).then_some(shape)
		})
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::grid::GRID_POINTS;

	#[test]
	fn only_measurements_with_a_df_get_shapes() {
		let df: Vec<f32> = (0..GRID_POINTS).map(|point| (point as f32 / 40.0).sin() * 6.0).collect();
		let curve: Vec<f32> = df.iter().map(|value| value + 3.0).collect();
		let measured =
			[Measured { site: 0, category: Category::Iem, curve: &curve }, Measured { site: 1, category: Category::Iem, curve: &curve }];
		let shapes = compensate(&measured, &[Some(df.as_slice()), None]);
		assert!(shapes[0].is_some());
		assert!(shapes[1].is_none());
	}
}

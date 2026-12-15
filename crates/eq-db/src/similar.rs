//! Products that sound alike. Each product has a shape: its average response after taking
//! out the site's Diffuse Field target, minus its own mean, from 20 Hz to 10 kHz where
//! measurement rigs mostly agree. Closer shapes, by RMS dB, sound more alike.
//!
//! File layout, then zstd: magic `EQSH`, u16 format version, u16 points per shape, f32 dB
//! step, u32 product count, one byte per product (1 when it has a shape), then the shapes as
//! i8 steps.

use crate::catalog::{Catalog, Category};
use crate::grid;
use crate::DbError;

const MAGIC: &[u8; 4] = b"EQSH";
const FORMAT_VERSION: u16 = 1;
const HEADER_BYTES: usize = 4 + 2 + 2 + 4 + 4;

pub const SHAPE_POINTS: usize = 48;
pub const SHAPE_MIN_HZ: f64 = 20.0;
pub const SHAPE_MAX_HZ: f64 = 10000.0;
pub const SHAPE_STEP_DB: f32 = 0.25;

/// The grid indices each shape point averages over, low to high.
pub fn shape_bins() -> Vec<(usize, usize)> {
	let first = grid::position_of(SHAPE_MIN_HZ);
	let last = grid::position_of(SHAPE_MAX_HZ);
	(0..SHAPE_POINTS)
		.map(|point| {
			let start = first + (last - first) * point as f64 / SHAPE_POINTS as f64;
			let end = first + (last - first) * (point + 1) as f64 / SHAPE_POINTS as f64;
			(start.round() as usize, (end.round() as usize).max(start.round() as usize + 1))
		})
		.collect()
}

/// A full grid curve as a shape: averaged into bins, with the mean taken out.
pub fn shape_of(curve: &[f32]) -> Vec<f32> {
	let mut shape: Vec<f32> =
		shape_bins().into_iter().map(|(start, end)| curve[start..end].iter().sum::<f32>() / (end - start) as f32).collect();
	let mean = shape.iter().sum::<f32>() / shape.len() as f32;
	shape.iter_mut().for_each(|value| *value -= mean);
	shape
}

pub fn write(shapes: &[Option<Vec<f32>>]) -> Vec<u8> {
	let mut out = Vec::new();
	out.extend_from_slice(MAGIC);
	out.extend_from_slice(&FORMAT_VERSION.to_le_bytes());
	out.extend_from_slice(&(SHAPE_POINTS as u16).to_le_bytes());
	out.extend_from_slice(&SHAPE_STEP_DB.to_le_bytes());
	out.extend_from_slice(&(shapes.len() as u32).to_le_bytes());
	out.extend(shapes.iter().map(|shape| shape.is_some() as u8));
	for shape in shapes {
		match shape {
			Some(values) => {
				out.extend(values.iter().map(|value| (value / SHAPE_STEP_DB).round().clamp(i8::MIN as f32, i8::MAX as f32) as i8 as u8))
			}
			None => out.extend(std::iter::repeat_n(0u8, SHAPE_POINTS)),
		}
	}
	out
}

pub struct Shapes {
	points: usize,
	step: f32,
	present: Vec<bool>,
	steps: Vec<i8>,
}

/// A product like another, and how far apart their shapes are in RMS dB.
#[derive(Debug, Clone, PartialEq)]
pub struct Match {
	pub product: usize,
	pub distance_db: f32,
}

impl Shapes {
	pub fn parse(bytes: &[u8]) -> Result<Shapes, DbError> {
		if bytes.len() < HEADER_BYTES || &bytes[0..4] != MAGIC {
			return Err(DbError::new("not a shapes file"));
		}
		let version = u16::from_le_bytes([bytes[4], bytes[5]]);
		if version != FORMAT_VERSION {
			return Err(DbError::new(format!("shapes version {version}, expected {FORMAT_VERSION}")));
		}
		let points = u16::from_le_bytes([bytes[6], bytes[7]]) as usize;
		let step = f32::from_le_bytes(bytes[8..12].try_into().unwrap());
		let count = u32::from_le_bytes(bytes[12..16].try_into().unwrap()) as usize;
		if bytes.len() != HEADER_BYTES + count + count * points {
			return Err(DbError::new("the shapes file is the wrong length"));
		}
		let present = bytes[HEADER_BYTES..HEADER_BYTES + count].iter().map(|&flag| flag == 1).collect();
		let steps = bytes[HEADER_BYTES + count..].iter().map(|&byte| byte as i8).collect();
		Ok(Shapes { points, step, present, steps })
	}

	pub fn from_zstd(bytes: &[u8]) -> Result<Shapes, DbError> {
		Shapes::parse(&crate::unzstd(bytes)?)
	}

	pub fn len(&self) -> usize {
		self.present.len()
	}

	pub fn is_empty(&self) -> bool {
		self.present.is_empty()
	}

	pub fn shape(&self, product: usize) -> Option<Vec<f32>> {
		self.present
			.get(product)
			.copied()
			.unwrap_or(false)
			.then(|| self.raw(product).iter().map(|&count| count as f32 * self.step).collect())
	}

	fn raw(&self, product: usize) -> &[i8] {
		&self.steps[product * self.points..(product + 1) * self.points]
	}

	/// The `count` closest products of the same category, leaving out other variants of the
	/// same model.
	pub fn nearest(&self, catalog: &Catalog, product: usize, count: usize) -> Vec<Match> {
		if !self.present.get(product).copied().unwrap_or(false) {
			return Vec::new();
		}
		let reference: Vec<f32> = self.raw(product).iter().map(|&steps| steps as f32 * self.step).collect();
		let entry = &catalog.products[product];
		self.nearest_to(catalog, &reference, entry.category, Some(entry.family), count)
	}

	/// The `count` listed products of `category` closest to `shape`, from `shape_of`, leaving
	/// out `skip_family` and variations, which their product stands for.
	pub fn nearest_to(&self, catalog: &Catalog, shape: &[f32], category: Category, skip_family: Option<u32>, count: usize) -> Vec<Match> {
		let mut matches: Vec<Match> = (0..self.len())
			.filter(|&other| {
				let entry = &catalog.products[other];
				self.present[other] && entry.category == category && Some(entry.family) != skip_family && entry.variant_of.is_none()
			})
			.map(|other| {
				let squared: f32 =
					shape.iter().zip(self.raw(other)).map(|(&value, &steps)| (value - steps as f32 * self.step).powi(2)).sum();
				Match { product: other, distance_db: (squared / self.points as f32).sqrt() }
			})
			.collect();
		matches.sort_by(|a, b| a.distance_db.total_cmp(&b.distance_db).then(a.product.cmp(&b.product)));
		matches.truncate(count);
		matches
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::catalog::{Measurements, Product, CATALOG_FORMAT};

	fn catalog(products: Vec<(u32, Category)>) -> Catalog {
		Catalog {
			format: CATALOG_FORMAT,
			rigs: vec![],
			sites: vec![],
			measurers: vec![],
			brands: vec!["Brand".into()],
			products: products
				.into_iter()
				.map(|(family, category)| Product {
					brand: 0,
					model: "M".into(),
					variant: String::new(),
					variant_kind: None,
					variant_of: None,
					family,
					category,
					spread: None,
				})
				.collect(),
			measurements: Measurements::default(),
			targets: vec![],
			diffuse_fields: vec![],
			rig_conversions: vec![],
			df_guesser: None,
			updated: 0,
		}
	}

	fn tilt(db_per_point: f32) -> Vec<f32> {
		shape_of(&(0..grid::GRID_POINTS).map(|index| index as f32 * db_per_point).collect::<Vec<_>>())
	}

	#[test]
	fn the_closest_shape_comes_first() {
		let shapes = vec![Some(tilt(0.0)), Some(tilt(0.05)), Some(tilt(0.01)), None, Some(tilt(0.0))];
		let parsed = Shapes::parse(&write(&shapes)).unwrap();
		let catalog =
			catalog(vec![(0, Category::Iem), (1, Category::Iem), (2, Category::Iem), (3, Category::Iem), (4, Category::Headphones)]);
		let found = parsed.nearest(&catalog, 0, 5);
		assert_eq!(found.iter().map(|found| found.product).collect::<Vec<_>>(), vec![2, 1]);
		assert!(found[0].distance_db < found[1].distance_db);
		assert!(parsed.nearest(&catalog, 3, 5).is_empty());
	}

	#[test]
	fn any_curve_finds_its_closest_products() {
		let shapes = vec![Some(tilt(0.0)), Some(tilt(0.05)), Some(tilt(0.01))];
		let parsed = Shapes::parse(&write(&shapes)).unwrap();
		let catalog = catalog(vec![(0, Category::Iem), (1, Category::Iem), (2, Category::Iem)]);
		let found = parsed.nearest_to(&catalog, &tilt(0.045), Category::Iem, None, 2);
		assert_eq!(found.iter().map(|found| found.product).collect::<Vec<_>>(), vec![1, 2]);
	}

	#[test]
	fn shapes_have_no_offset() {
		let shape = shape_of(&vec![85.0; grid::GRID_POINTS]);
		assert!(shape.iter().all(|value| value.abs() < 1e-4));
		assert_eq!(shape_bins().len(), SHAPE_POINTS);
		assert!(shape_bins().iter().all(|(start, end)| start < end));
	}
}

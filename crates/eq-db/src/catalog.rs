//! What each curve is: product, who measured it, on what, and where it came from. Stored as
//! columns with small lookup tables, then zstd.

use serde::{Deserialize, Serialize};

use crate::df_guess::DfGuesser;
use crate::DbError;

pub const CATALOG_FORMAT: u32 = 23;
/// The length of the days that `Measurements::added` counts.
pub const SECONDS_PER_DAY: u64 = 24 * 60 * 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
/// Earbuds count as IEMs. Few sites file them apart, the same earbud lands on both lists, and
/// they sit in the ear and take an IEM's DF either way.
pub enum Category {
	Iem,
	Headphones,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Rig {
	pub id: String,
	pub label: String,
}

/// One database a measurement came from, like a squig.link site or a folder on peqDB.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Site {
	pub source: String,
	pub name: String,
	pub url: String,
}

/// One rig's Diffuse Field. Sites publish the same few files, so each distinct curve is kept
/// once with every site that publishes it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiffuseField {
	pub name: String,
	pub category: Category,
	/// Where it came from, for credit.
	pub credit: String,
	/// Its curve in the targets file.
	pub curve: u32,
	/// The app's built-in DF with the same curve, by id. The app lists that one instead.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub builtin: Option<String>,
	/// How many measurements take it off. Zero for one only site targets are drawn on.
	#[serde(default)]
	pub measurements: u32,
}

/// What to add to a curve with one DF off so it reads like the same headphone on the
/// category's reference rig, the B&K 5128, with that rig's DF off.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RigConversion {
	pub category: Category,
	/// The DF it applies after, and the reference DF, as indexes into `diffuse_fields`.
	pub from: u32,
	pub to: u32,
	/// Its curve in the targets file, in dB to add.
	pub curve: u32,
	/// Products measured both ways it comes from. Zero when both DFs are for one rig, so it's
	/// exactly the gap between them.
	pub products: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Compensation {
	/// The site states the measurement's rig, and the DF is the one on the list for it.
	Rig,
	/// The site states the rig, which has no published DF that fits, so it takes the one on
	/// the list that lines its curves up best with other sites.
	StandIn,
	/// The site doesn't state the rig, or the list has no DF for it, so the guesser picked
	/// one from the curve itself. A DF file the site publishes doesn't count, since
	/// squig.link sites keep the stock one whatever they measure on.
	Guessed,
	/// No DF from the rig, and the guesser isn't sure enough to pick one.
	None,
}

/// What a product's variant text changes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VariantKind {
	/// ANC on or off, wired or wireless, a DSP or EQ mode.
	Mode,
	/// The source impedance it was driven from.
	Impedance,
	/// Tuning switches, like "on-off" or "UUDD".
	Switches,
	/// Pads, tips, nozzles, filters or insertion depth.
	Fit,
	/// A revision, year or custom build, which sounds different enough to list on its own.
	Version,
	/// Anything else in the parentheses.
	Other,
}

/// A brand and model, with a variant like tips or pads when there is one. Variants of one
/// model share a family.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
	pub brand: u32,
	pub model: String,
	#[serde(default, skip_serializing_if = "String::is_empty")]
	pub variant: String,
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub variant_kind: Option<VariantKind>,
	/// The product this is a variation of, which stands for it in lists and averages. None
	/// for a product that's listed on its own.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub variant_of: Option<u32>,
	pub family: u32,
	pub category: Category,
	/// How much people's measurements of it differ, when enough people measured it.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub spread: Option<MeasurementSpread>,
}

/// How far one person's measurement of a product usually sits from the others', which is
/// how much units vary plus how much rigs and seating do.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct MeasurementSpread {
	/// RMS from 20 Hz to 10 kHz, in dB.
	pub db: f32,
	/// The share of products of its kind whose measurements agree better, in percent.
	pub more_than: u8,
}

/// Columns, one entry per measurement. Curves are stored in this order, left then right.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Measurements {
	pub product: Vec<u32>,
	pub site: Vec<u16>,
	pub measurer: Vec<u16>,
	pub rig: Vec<u8>,
	/// Bit 1 for a left curve, bit 2 for a right one.
	pub channels: Vec<u8>,
	/// Which unit, like "sample 2", when a measurer did more than one.
	pub sample: Vec<String>,
	/// The name as the source wrote it, for credit.
	pub label: Vec<String>,
	pub url: Vec<String>,
	/// The Diffuse Field to take off, as an index into the catalog's `diffuse_fields`.
	pub df: Vec<Option<u32>>,
	/// How the measurement came by `df`.
	pub compensation: Vec<Compensation>,
	/// For a guessed `df`, how sure the guesser was in percent. 0 for the rest.
	pub guess_sureness: Vec<u8>,
	/// The day it first came into the database, in days since 1970 (UTC). 0 when unknown.
	#[serde(default)]
	pub added: Vec<u32>,
	/// Why it's far from other people's measurements of the same product, when it is. Those
	/// are left out of the product's average. Empty in a catalog from before this was checked.
	#[serde(default)]
	pub problem: Vec<Option<CurveProblem>>,
}

impl Measurements {
	pub fn problem(&self, measurement: usize) -> Option<CurveProblem> {
		self.problem.get(measurement).copied().flatten()
	}
}

/// What most likely sets a measurement apart from other people's of the same product.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CurveProblem {
	/// Its bass falls away below theirs, like an in-ear that didn't seal on the coupler.
	BassLoss,
	/// More bass than theirs, like a tighter seal or other tips or pads.
	BassExcess,
	/// Only its treble differs, like an in-ear at another insertion depth.
	Treble,
	/// It matches them with another rig's DF, so its own DF is likely wrong.
	OtherRig,
	/// It differs all over, like another version, another unit or the wrong product.
	FarOff,
}

/// A target to EQ toward: one curve, or an upper and lower bound to land between. Stored as
/// it was drawn, on some rig, with that rig's `df` to take off.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Target {
	pub name: String,
	pub kind: TargetKind,
	pub category: Category,
	/// Who made it, for credit.
	pub credit: String,
	#[serde(default, skip_serializing_if = "String::is_empty")]
	pub url: String,
	/// Its curves in the targets file: one for a curve, upper then lower for bounds.
	pub first_curve: u32,
	/// The Diffuse Field of the rig it was drawn on, as an index into `diffuse_fields`.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub df: Option<u32>,
	/// How it came by `df`, or why it has none.
	#[serde(default)]
	pub df_source: TargetDf,
	/// For a guessed `df`, how sure the guesser was in percent.
	#[serde(default, skip_serializing_if = "is_zero")]
	pub guess_sureness: u8,
	/// How many sites publish it, a rough guide to how well known it is.
	#[serde(default = "one", skip_serializing_if = "is_one")]
	pub sites: u32,
	/// Only for the dev server, like curves we don't have permission to ship yet.
	#[serde(default, skip_serializing_if = "std::ops::Not::not")]
	pub dev_only: bool,
	/// The rig it was drawn on, as a rig id, when a hand-made list says so.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub rig: Option<String>,
	/// Where a well-known target sits in the hand-made order, lowest first. Ranked targets
	/// list ahead of the rest.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub rank: Option<u32>,
}

/// How a target came by its `df`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TargetDf {
	/// Its curve is a DF plus a smooth tilt and shelf, so that DF is certain.
	Exact,
	/// The sites that carry this file state their rig's DF, and nearly all agree.
	Sites,
	/// The guesser picked it from the curve. Without a `df`, the guesser says it's already
	/// compensated.
	Guessed,
	/// Already compensated, so there's no DF to take off. Hand-made targets, and curves smooth
	/// enough to be a tilt and shelf alone.
	#[default]
	Compensated,
	/// Drawn on some rig, but no one knows which.
	Unknown,
	/// A hand-made list of well-known targets names its rig, with a source.
	Listed,
}

fn is_zero(value: &u8) -> bool {
	*value == 0
}

fn one() -> u32 {
	1
}

fn is_one(count: &u32) -> bool {
	*count == 1
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TargetKind {
	Curve,
	Bounds,
	/// How much measurements of one headphone disagree, as an SD per frequency in dB.
	Spread,
	/// What a product of the category typically measures like, compensated in the reference
	/// domain and leveled, then how much products differ from it, as an SD in dB.
	Population,
}

impl TargetKind {
	pub fn curve_count(self) -> usize {
		match self {
			TargetKind::Curve => 1,
			TargetKind::Bounds => 2,
			TargetKind::Spread => 1,
			TargetKind::Population => 2,
		}
	}
}

pub const LEFT: u8 = 1;
pub const RIGHT: u8 = 2;
/// One curve with left and right already averaged, as AutoEQ ships them.
pub const AVERAGE: u8 = 4;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Catalog {
	pub format: u32,
	pub rigs: Vec<Rig>,
	pub sites: Vec<Site>,
	pub measurers: Vec<String>,
	pub brands: Vec<String>,
	pub products: Vec<Product>,
	pub measurements: Measurements,
	#[serde(default)]
	pub targets: Vec<Target>,
	#[serde(default)]
	pub diffuse_fields: Vec<DiffuseField>,
	/// Conversions to the 5128, one per category and DF that has one.
	#[serde(default)]
	pub rig_conversions: Vec<RigConversion>,
	/// Guesses a raw curve's DF. None when too few DFs had labeled measurements to learn.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub df_guesser: Option<DfGuesser>,
	/// When it was packed, in seconds since 1970. 0 when unknown.
	#[serde(default)]
	pub updated: u64,
}

impl Catalog {
	pub fn from_json(bytes: &[u8]) -> Result<Catalog, DbError> {
		let catalog: Catalog = serde_json::from_slice(bytes).map_err(|error| DbError::new(format!("bad catalog: {error}")))?;
		if catalog.format != CATALOG_FORMAT {
			return Err(DbError::new(format!("catalog format {}, expected {CATALOG_FORMAT}", catalog.format)));
		}
		Ok(catalog)
	}

	pub fn from_zstd(bytes: &[u8]) -> Result<Catalog, DbError> {
		Catalog::from_json(&crate::unzstd(bytes)?)
	}

	pub fn measurement_count(&self) -> usize {
		self.measurements.product.len()
	}

	/// How many curves the measurement blob holds: every measurement's channels.
	pub fn curve_count(&self) -> usize {
		self.measurements.channels.iter().map(|channels| channels.count_ones() as usize).sum()
	}

	/// Each measurement's first curve in the blob. Curves go measurement by measurement,
	/// left before right.
	pub fn first_curves(&self) -> Vec<u32> {
		let mut next = 0u32;
		self.measurements
			.channels
			.iter()
			.map(|channels| {
				let first = next;
				next += channels.count_ones();
				first
			})
			.collect()
	}

	/// Measurements of each product, in catalog order.
	pub fn measurements_by_product(&self) -> Vec<Vec<u32>> {
		let mut by_product = vec![Vec::new(); self.products.len()];
		for (measurement, &product) in self.measurements.product.iter().enumerate() {
			by_product[product as usize].push(measurement as u32);
		}
		by_product
	}

	/// "Brand Model (variant)".
	pub fn product_name(&self, product: usize) -> String {
		let entry = &self.products[product];
		let brand = &self.brands[entry.brand as usize];
		if entry.variant.is_empty() {
			format!("{brand} {}", entry.model)
		} else {
			format!("{brand} {} ({})", entry.model, entry.variant)
		}
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn curves_follow_the_channels() {
		let catalog = Catalog {
			format: CATALOG_FORMAT,
			rigs: vec![],
			sites: vec![],
			measurers: vec![],
			brands: vec!["Moondrop".into()],
			products: vec![Product {
				brand: 0,
				model: "Aria".into(),
				variant: "foam".into(),
				variant_kind: None,
				variant_of: None,
				family: 0,
				category: Category::Iem,
				spread: None,
			}],
			measurements: Measurements { product: vec![0, 0, 0], channels: vec![LEFT | RIGHT, LEFT, RIGHT], ..Default::default() },
			targets: vec![Target {
				name: "Bounds".into(),
				kind: TargetKind::Bounds,
				category: Category::Iem,
				credit: String::new(),
				url: String::new(),
				first_curve: 0,
				df: None,
				df_source: TargetDf::Compensated,
				guess_sureness: 0,
				sites: 1,
				dev_only: true,
				rig: None,
				rank: None,
			}],
			diffuse_fields: vec![],
			rig_conversions: vec![],
			df_guesser: None,
			updated: 0,
		};
		assert_eq!(catalog.curve_count(), 4);
		assert_eq!(catalog.first_curves(), vec![0, 2, 3]);
		assert_eq!(catalog.product_name(0), "Moondrop Aria (foam)");
		assert_eq!(catalog.measurements_by_product(), vec![vec![0, 1, 2]]);
	}
}

//! The packed measurement database for the browser. The catalog, shapes and targets load
//! first, so search and similarity work right away. The measurement curve file can come
//! later, when someone picks a measurement.

use eq_core::curve::{Channel, CurveMeta, DeviceKind, Domain, Rig};
use eq_core::Curve;
use eq_db::blob::CurveBlob;
use eq_db::catalog::{
	self, Catalog, Category, Compensation, CurveProblem, DiffuseField, MeasurementSpread, RigConversion, Target, TargetDf,
};
use eq_db::df_guess::{self, DfGuess};
use eq_db::grid;
use eq_db::search::SearchIndex;
use eq_db::similar::{self, Shapes};
use eq_db::updates::{self, Update};
use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::{fail, to_json, JsResult};

#[wasm_bindgen]
pub struct MeasurementDatabase {
	catalog: Catalog,
	index: SearchIndex,
	shapes: Shapes,
	curves: Option<CurveBlob>,
	/// Targets, bounds and Diffuse Fields.
	target_curves: CurveBlob,
	first_curves: Vec<u32>,
	by_product: Vec<Vec<u32>>,
	/// Per product, the products listed under it.
	variations: Vec<Vec<usize>>,
}

#[derive(Serialize)]
struct UpdateHistory<'a> {
	/// When the database was packed, in seconds since 1970. 0 when unknown.
	updated: u64,
	/// Newest first.
	updates: Vec<Update<'a>>,
}

#[derive(Serialize)]
struct AddedCurves<'a> {
	/// How many came in that day. `curves` lists the first of them.
	count: usize,
	curves: Vec<AddedCurve<'a>>,
}

#[derive(Serialize)]
struct AddedCurve<'a> {
	product: ProductSummary<'a>,
	site: &'a str,
	rig: &'a str,
}

#[derive(Serialize)]
struct ProductSummary<'a> {
	product: usize,
	family: u32,
	brand: &'a str,
	model: &'a str,
	variant: &'a str,
	category: Category,
	measurements: usize,
}

#[derive(Serialize)]
struct CurveGuess {
	guesses: Vec<DfGuess>,
	kind: Option<KindShares>,
}

/// A curve only says what kind of headphone it's from when it's likelier than not a raw
/// measurement or a target of one, rather than a compensated curve or a speaker.
const KIND_NEEDS_SHARE: f32 = 0.5;

#[derive(Serialize)]
struct KindShares {
	iem: f32,
	headphones: f32,
}

#[derive(Serialize)]
struct BrandSummary<'a> {
	brand: &'a str,
	products: usize,
}

#[derive(Serialize)]
struct Similar<'a> {
	#[serde(flatten)]
	product: ProductSummary<'a>,
	distance_db: f32,
}

#[derive(Serialize)]
struct MeasurementInfo<'a> {
	measurement: u32,
	site: &'a str,
	site_url: &'a str,
	compensation: Compensation,
	/// How sure the guesser was of a guessed DF, in percent.
	guess_sureness: u8,
	/// Why it's far from other people's measurements of the product and out of its average.
	#[serde(skip_serializing_if = "Option::is_none")]
	problem: Option<CurveProblem>,
	measurer: &'a str,
	rig: &'a str,
	sample: &'a str,
	label: &'a str,
	url: &'a str,
	left: bool,
	right: bool,
	/// One curve the source averaged from left and right.
	average: bool,
}

#[derive(Serialize)]
struct ProductDetail<'a> {
	#[serde(flatten)]
	product: ProductSummary<'a>,
	measurement_list: Vec<MeasurementInfo<'a>>,
	/// How much people's measurements of it differ, when enough people measured it.
	#[serde(skip_serializing_if = "Option::is_none")]
	spread: Option<MeasurementSpread>,
	/// Products listed under this one, like ANC off or other pads, each with its measurements.
	#[serde(skip_serializing_if = "Vec::is_empty")]
	variations: Vec<ProductDetail<'a>>,
}

#[derive(Serialize)]
struct Channels {
	left: Option<Curve>,
	right: Option<Curve>,
	average: Option<Curve>,
	/// The measurement's Diffuse Field, by index into `diffuse_fields`.
	df: Option<u32>,
	compensation: Compensation,
}

#[derive(Serialize)]
struct TargetCurves {
	curves: Vec<Curve>,
	/// The Diffuse Field of the rig it was drawn on, by index into `diffuse_fields`. Null
	/// when it's already compensated.
	df: Option<u32>,
}

#[derive(Serialize)]
struct DiffuseFieldCurve<'a> {
	index: usize,
	#[serde(flatten)]
	entry: &'a DiffuseField,
	/// The curve itself. `curve` is its place in the targets file.
	points: Curve,
}

#[derive(Serialize)]
struct RigConversionCurve<'a> {
	#[serde(flatten)]
	entry: &'a RigConversion,
	/// The dB to add. `curve` is its place in the targets file.
	points: Curve,
}

#[derive(Serialize)]
struct TargetSummary<'a> {
	target: usize,
	#[serde(flatten)]
	entry: &'a Target,
	/// The name of the rig it was drawn on, when a hand-made list says.
	#[serde(skip_serializing_if = "Option::is_none")]
	rig_label: Option<&'a str>,
}

#[derive(Serialize)]
struct Totals {
	products: usize,
	/// Products by how they're worn, `iem` and `over_ear`.
	products_by_kind: ProductsByKind,
	measurements: usize,
	sites: usize,
	measurers: usize,
}

#[derive(Serialize)]
struct ProductsByKind {
	iem: usize,
	over_ear: usize,
}

fn device_kind_of(category: Category) -> DeviceKind {
	if category == Category::Headphones {
		DeviceKind::OverEar
	} else {
		DeviceKind::Iem
	}
}

#[wasm_bindgen]
impl MeasurementDatabase {
	/// The zstd catalog and shapes files and the targets file from eq-db-pack.
	#[wasm_bindgen(constructor)]
	pub fn new(catalog_file: &[u8], shapes_file: &[u8], targets_file: Vec<u8>) -> JsResult<MeasurementDatabase> {
		let catalog = Catalog::from_zstd(catalog_file).map_err(fail)?;
		let shapes = Shapes::from_zstd(shapes_file).map_err(fail)?;
		let target_curves = CurveBlob::parse(targets_file).map_err(fail)?;
		let target_curves_needed = catalog
			.targets
			.iter()
			.map(|target| target.first_curve as usize + target.kind.curve_count())
			.chain(catalog.diffuse_fields.iter().map(|field| field.curve as usize + 1))
			.max()
			.unwrap_or(0);
		let fields_needed =
			catalog.measurements.df.iter().flatten().copied().chain(catalog.targets.iter().filter_map(|target| target.df)).max();
		let fields_missing = fields_needed.is_some_and(|needed| needed as usize >= catalog.diffuse_fields.len());
		if shapes.len() != catalog.products.len() || target_curves.len() < target_curves_needed || fields_missing {
			return Err(JsError::new("the database files are from different builds"));
		}
		let index = SearchIndex::new(&catalog);
		let first_curves = catalog.first_curves();
		let by_product = catalog.measurements_by_product();
		let mut variations = vec![Vec::new(); catalog.products.len()];
		for (product, entry) in catalog.products.iter().enumerate() {
			if let Some(head) = entry.variant_of {
				variations[head as usize].push(product);
			}
		}
		Ok(MeasurementDatabase { catalog, index, shapes, curves: None, target_curves, first_curves, by_product, variations })
	}

	/// The curve file. Until it's attached, `curves` throws.
	pub fn attach_curves(&mut self, curve_file: Vec<u8>) -> JsResult<()> {
		let blob = CurveBlob::parse(curve_file).map_err(fail)?;
		if blob.len() != self.catalog.curve_count() {
			return Err(JsError::new("the curve file and catalog are from different builds"));
		}
		self.curves = Some(blob);
		Ok(())
	}

	pub fn has_curves(&self) -> bool {
		self.curves.is_some()
	}

	/// `{products, measurements, sites, measurers}`
	pub fn totals(&self) -> String {
		let iems = self.catalog.products.iter().filter(|product| device_kind_of(product.category) == DeviceKind::Iem).count();
		to_json(&Totals {
			products: self.catalog.products.len(),
			products_by_kind: ProductsByKind { iem: iems, over_ear: self.catalog.products.len() - iems },
			measurements: self.catalog.measurement_count(),
			sites: self.catalog.sites.len(),
			measurers: self.catalog.measurers.len(),
		})
	}

	/// `{updated, updates: [{day, added, sites: [{site, count}]}]}`, each day new measurements
	/// came in, newest first. Days count from 1970 in UTC.
	pub fn updates(&self) -> String {
		to_json(&UpdateHistory { updated: self.catalog.updated, updates: updates::updates(&self.catalog) })
	}

	/// `{count, curves: [{product, site, rig}]}`, the first `limit` measurements that came in on `day`.
	pub fn added_on(&self, day: u32, limit: usize) -> String {
		let measurements = &self.catalog.measurements;
		let added = updates::added_on(&self.catalog, day);
		let curves = added
			.iter()
			.take(limit)
			.map(|&index| AddedCurve {
				product: self.summary(measurements.product[index] as usize),
				site: &self.catalog.sites[measurements.site[index] as usize].name,
				rig: &self.catalog.rigs[measurements.rig[index] as usize].label,
			})
			.collect();
		to_json(&AddedCurves { count: added.len(), curves })
	}

	/// `[ProductSummary]`, best match first. `kind` is "iem" (earbuds too) or "over_ear" for
	/// only those, or empty for every product.
	pub fn search(&self, query: &str, limit: usize, kind: &str) -> JsResult<String> {
		let keep = self.keep_listed(kind)?;
		let found: Vec<ProductSummary> = self.index.search(query, limit, keep).into_iter().map(|product| self.summary(product)).collect();
		Ok(to_json(&found))
	}

	/// `[BrandSummary]`, every brand with products of `kind`, A to Z.
	pub fn brands(&self, kind: &str) -> JsResult<String> {
		let keep = self.keep_listed(kind)?;
		let mut counts = vec![0; self.catalog.brands.len()];
		for product in (0..self.catalog.products.len()).filter(|&product| keep(product)) {
			counts[self.catalog.products[product].brand as usize] += 1;
		}
		let mut brands: Vec<BrandSummary> = self
			.catalog
			.brands
			.iter()
			.zip(counts)
			.filter(|(_, products)| *products > 0)
			.map(|(brand, products)| BrandSummary { brand, products })
			.collect();
		brands.sort_by_cached_key(|summary| (summary.brand.to_lowercase(), summary.brand));
		Ok(to_json(&brands))
	}

	/// `[ProductSummary]`, every product of one brand and `kind`, A to Z by model and variant.
	pub fn brand_products(&self, brand: &str, kind: &str) -> JsResult<String> {
		let keep = self.keep_listed(kind)?;
		let mut products: Vec<ProductSummary> = (0..self.catalog.products.len())
			.filter(|&product| keep(product) && self.catalog.brands[self.catalog.products[product].brand as usize] == brand)
			.map(|product| self.summary(product))
			.collect();
		products.sort_by_cached_key(|summary| (summary.model.to_lowercase(), summary.variant.to_lowercase()));
		Ok(to_json(&products))
	}

	/// `ProductSummary` plus `measurement_list`, each with its credit and source link, and
	/// `variations`, the products listed under it, each the same way.
	pub fn product(&self, product: usize) -> JsResult<String> {
		self.check_product(product)?;
		let mut detail = self.detail(product);
		detail.variations = self.variations[product].iter().map(|&variation| self.detail(variation)).collect();
		detail.variations.sort_by_cached_key(|variation| variation.product.variant.to_lowercase());
		Ok(to_json(&detail))
	}

	fn detail(&self, product: usize) -> ProductDetail<'_> {
		let measurements = &self.catalog.measurements;
		let measurement_list = self.by_product[product]
			.iter()
			.map(|&measurement| {
				let index = measurement as usize;
				let site = &self.catalog.sites[measurements.site[index] as usize];
				MeasurementInfo {
					measurement,
					site: &site.name,
					site_url: &site.url,
					compensation: measurements.compensation[index],
					guess_sureness: measurements.guess_sureness[index],
					problem: measurements.problem(index),
					measurer: &self.catalog.measurers[measurements.measurer[index] as usize],
					rig: &self.catalog.rigs[measurements.rig[index] as usize].label,
					sample: &measurements.sample[index],
					label: &measurements.label[index],
					url: &measurements.url[index],
					left: measurements.channels[index] & catalog::LEFT != 0,
					right: measurements.channels[index] & catalog::RIGHT != 0,
					average: measurements.channels[index] & catalog::AVERAGE != 0,
				}
			})
			.collect();
		ProductDetail {
			product: self.summary(product),
			measurement_list,
			spread: self.catalog.products[product].spread,
			variations: Vec::new(),
		}
	}

	/// `[RigConversion + points]`: what to add to a curve with one DF off so it reads like the
	/// same headphone on a 5128.
	pub fn rig_conversions(&mut self) -> JsResult<String> {
		let conversions = self.catalog.rig_conversions.clone();
		let all = conversions
			.iter()
			.map(|entry| {
				let meta = CurveMeta { name: "Conversion to the B&K 5128".into(), domain: Domain::Compensated, ..Default::default() };
				Ok(RigConversionCurve { entry, points: self.target_curve(entry.curve, meta)? })
			})
			.collect::<JsResult<Vec<_>>>()?;
		Ok(to_json(&all))
	}

	/// `[ProductSummary + distance_db]`: products of the same kind that sound most alike.
	pub fn similar(&self, product: usize, count: usize) -> JsResult<String> {
		self.check_product(product)?;
		let found: Vec<Similar> = self
			.shapes
			.nearest(&self.catalog, product, count)
			.into_iter()
			.map(|found| Similar { product: self.summary(found.product), distance_db: found.distance_db })
			.collect();
		Ok(to_json(&found))
	}

	/// `[TargetSummary]`: every target and set of bounds, with its credit.
	pub fn targets(&self) -> String {
		let rig_label = |id: &str| self.catalog.rigs.iter().find(|rig| rig.id == id).map(|rig| rig.label.as_str());
		let all: Vec<TargetSummary> = self
			.catalog
			.targets
			.iter()
			.enumerate()
			.map(|(target, entry)| TargetSummary { target, entry, rig_label: entry.rig.as_deref().and_then(rig_label) })
			.collect();
		to_json(&all)
	}

	/// `{curves, df}`: one curve for a target, upper then lower for bounds, and the Diffuse
	/// Field they come off by.
	pub fn target_curves(&mut self, target: usize) -> JsResult<String> {
		let entry = self.catalog.targets.get(target).ok_or_else(|| JsError::new(&format!("no target {target}")))?.clone();
		let first = entry.first_curve as usize;
		let meta = CurveMeta {
			name: entry.name.clone(),
			kind: device_kind_of(entry.category),
			domain: if entry.df.is_some() || entry.df_source == TargetDf::Unknown { Domain::Raw } else { Domain::Compensated },
			source: entry.credit.clone(),
			..Default::default()
		};
		let curves = (first..first + entry.kind.curve_count())
			.map(|index| self.target_curve(index as u32, meta.clone()))
			.collect::<JsResult<Vec<Curve>>>()?;
		Ok(to_json(&TargetCurves { curves, df: entry.df }))
	}

	/// `[DiffuseField + index + points]`: every Diffuse Field the database takes off curves,
	/// each with its curve.
	pub fn diffuse_fields(&mut self) -> JsResult<String> {
		let fields = self.catalog.diffuse_fields.clone();
		let all = fields
			.iter()
			.enumerate()
			.map(|(index, entry)| {
				let meta = CurveMeta { name: entry.name.clone(), domain: Domain::Raw, source: entry.credit.clone(), ..Default::default() };
				Ok(DiffuseFieldCurve { index, entry, points: self.target_curve(entry.curve, meta)? })
			})
			.collect::<JsResult<Vec<_>>>()?;
		Ok(to_json(&all))
	}

	/// `[ProductSummary + distance_db]`: products of `category` ("iem" or
	/// "headphones") closest to any compensated curve, like one drawn in the app. A
	/// `skip_measurement` of a database curve leaves out its own model.
	pub fn similar_to_curve(
		&self,
		frequencies: &[f64],
		values: &[f64],
		category: &str,
		count: usize,
		skip_measurement: Option<usize>,
	) -> JsResult<String> {
		let category: Category = serde_json::from_value(serde_json::Value::String(category.into()))
			.map_err(|_| JsError::new(&format!("no category {category}")))?;
		let points: Vec<(f64, f64)> = frequencies.iter().copied().zip(values.iter().copied()).collect();
		let resampled = grid::resample(&points).ok_or_else(|| JsError::new("the curve needs at least two points"))?;
		let shape = similar::shape_of(&resampled.values);
		let skip_family = skip_measurement
			.and_then(|measurement| self.catalog.measurements.product.get(measurement))
			.map(|&product| self.catalog.products[product as usize].family);
		let found: Vec<Similar> = self
			.shapes
			.nearest_to(&self.catalog, &shape, category, skip_family, count)
			.into_iter()
			.map(|found| Similar { product: self.summary(found.product), distance_db: found.distance_db })
			.collect();
		Ok(to_json(&found))
	}

	/// `{guesses, kind}`: what a curve looks like, likeliest first, keeping only the DFs of
	/// `category` ("iem" or "headphones") when there is one, and how likely each kind of
	/// headphone is from the guess over every DF, as `{iem, headphones}`, or null when it's
	/// likelier a compensated curve or not a headphone at all. No guesses when the database has no guesser.
	pub fn guess_curve(&self, frequencies: &[f64], values: &[f64], category: Option<String>) -> JsResult<String> {
		let category: Option<Category> = category
			.map(|name| {
				serde_json::from_value(serde_json::Value::String(name.clone())).map_err(|_| JsError::new(&format!("no category {name}")))
			})
			.transpose()?;
		let Some(guesser) = &self.catalog.df_guesser else { return Ok(to_json(&CurveGuess { guesses: Vec::new(), kind: None })) };
		let points: Vec<(f64, f64)> = frequencies.iter().copied().zip(values.iter().copied()).collect();
		let resampled = grid::resample(&points).ok_or_else(|| JsError::new("the curve needs at least two points"))?;
		let every = guesser.probabilities(&resampled.values);
		let share = |category: Category| df_guess::category_share(&every, &guesser.outputs, category);
		let from_a_headphone: f32 =
			every.iter().zip(&guesser.outputs).filter(|(_, output)| output.category().is_some()).map(|(probability, _)| probability).sum();
		let kind = (from_a_headphone >= KIND_NEEDS_SHARE)
			.then(|| share(Category::Iem).zip(share(Category::Headphones)).map(|(iem, headphones)| KindShares { iem, headphones }))
			.flatten();
		let guesses = match category {
			Some(category) => guesser.guess_as(&resampled.values, category),
			None => guesser.guess(&resampled.values),
		};
		Ok(to_json(&CurveGuess { guesses, kind }))
	}

	/// Each of `measurements` read off at each of `at`, one run of `at.len()` values after
	/// another: its channels averaged in dB, then a monotone cubic through them in log frequency,
	/// as the app resamples curves. Plain numbers rather than JSON, so a brand's hundreds of
	/// curves come back fast. NaN for a measurement with no curve.
	pub fn grid_curves(&mut self, measurements: &[u32], at: &[f64]) -> JsResult<Vec<f64>> {
		self.check_measurements(measurements)?;
		let blob = self.curves.as_mut().ok_or_else(|| JsError::new("the curve file isn't loaded yet"))?;
		let log_frequencies: Vec<f64> = grid::frequencies().iter().map(|frequency| frequency.ln()).collect();
		let log_at: Vec<f64> = at.iter().map(|frequency| frequency.ln()).collect();
		let mut out = vec![f64::NAN; measurements.len() * at.len()];
		// In the order their curves sit in the file, so each compressed block is unpacked once.
		let mut order: Vec<usize> = (0..measurements.len()).collect();
		order.sort_by_key(|&index| self.first_curves[measurements[index] as usize]);
		for index in order {
			let measurement = measurements[index] as usize;
			let channels = self.catalog.measurements.channels[measurement];
			let count = [catalog::LEFT, catalog::RIGHT, catalog::AVERAGE].iter().filter(|&&channel| channels & channel != 0).count();
			if count == 0 {
				continue;
			}
			let first = self.first_curves[measurement] as usize;
			let mut sum = vec![0.0; log_frequencies.len()];
			for curve in first..first + count {
				for (total, value) in sum.iter_mut().zip(blob.curve(curve).map_err(fail)?) {
					*total += f64::from(value);
				}
			}
			let average: Vec<f64> = sum.into_iter().map(|total| total / count as f64).collect();
			out[index * at.len()..(index + 1) * at.len()].copy_from_slice(&eq_core::grid::monotone_through(
				&log_frequencies,
				&average,
				&log_at,
			));
		}
		Ok(out)
	}

	/// Each of `measurements` as two numbers: its Diffuse Field by index, or -1 with none, then
	/// its kind, 0 for over-ear and 1 for in-ear.
	pub fn measurement_facts(&self, measurements: &[u32]) -> JsResult<Vec<i32>> {
		self.check_measurements(measurements)?;
		let facts = &self.catalog.measurements;
		Ok(measurements
			.iter()
			.flat_map(|&measurement| {
				let measurement = measurement as usize;
				let df = facts.df[measurement].map_or(-1, |df| df as i32);
				let category = self.catalog.products[facts.product[measurement] as usize].category;
				let kind = if device_kind_of(category) == DeviceKind::Iem { 1 } else { 0 };
				[df, kind]
			})
			.collect())
	}

	/// `{left, right, average, df, compensation}`: each channel a `Curve` or null, and the
	/// measurement's Diffuse Field by index with where it came from.
	pub fn curves(&mut self, measurement: usize) -> JsResult<String> {
		if measurement >= self.catalog.measurement_count() {
			return Err(JsError::new(&format!("no measurement {measurement}")));
		}
		let channels = self.catalog.measurements.channels[measurement];
		let first = self.first_curves[measurement] as usize;
		let blob = self.curves.as_mut().ok_or_else(|| JsError::new("the curve file isn't loaded yet"))?;
		let mut next = first;
		let mut read = |wanted: bool| -> JsResult<Option<Vec<f32>>> {
			if !wanted {
				return Ok(None);
			}
			next += 1;
			blob.curve(next - 1).map(Some).map_err(fail)
		};
		let left = read(channels & catalog::LEFT != 0)?;
		let right = read(channels & catalog::RIGHT != 0)?;
		let average = read(channels & catalog::AVERAGE != 0)?;
		let (df, compensation) = (self.catalog.measurements.df[measurement], self.catalog.measurements.compensation[measurement]);
		let to_curve = |values: Vec<f32>, channel: Channel| self.to_curve(measurement, values, channel);
		Ok(to_json(&Channels {
			left: left.map(|values| to_curve(values, Channel::Left)),
			right: right.map(|values| to_curve(values, Channel::Right)),
			average: average.map(|values| to_curve(values, Channel::Average)),
			df,
			compensation,
		}))
	}
}

impl MeasurementDatabase {
	fn check_measurements(&self, measurements: &[u32]) -> JsResult<()> {
		match measurements.iter().find(|&&measurement| measurement as usize >= self.catalog.measurement_count()) {
			Some(measurement) => Err(JsError::new(&format!("no measurement {measurement}"))),
			None => Ok(()),
		}
	}

	fn target_curve(&mut self, index: u32, meta: CurveMeta) -> JsResult<Curve> {
		let values = self.target_curves.curve(index as usize).map_err(fail)?;
		Ok(Curve { frequencies: grid::frequencies(), values: values.into_iter().map(f64::from).collect(), meta, history: Vec::new() })
	}

	fn check_product(&self, product: usize) -> JsResult<()> {
		if product >= self.catalog.products.len() {
			return Err(JsError::new(&format!("no product {product}")));
		}
		Ok(())
	}

	/// Whether a product is listed on its own rather than under another, and of `kind`, "iem"
	/// or "over_ear", or any kind when it's empty.
	fn keep_listed(&self, kind: &str) -> JsResult<impl Fn(usize) -> bool + '_> {
		let only: Option<DeviceKind> = if kind.is_empty() {
			None
		} else {
			Some(serde_json::from_value(serde_json::Value::String(kind.into())).map_err(|_| JsError::new(&format!("no kind {kind}")))?)
		};
		Ok(move |product: usize| {
			let entry = &self.catalog.products[product];
			entry.variant_of.is_none() && only.is_none_or(|only| device_kind_of(entry.category) == only)
		})
	}

	fn summary(&self, product: usize) -> ProductSummary<'_> {
		let entry = &self.catalog.products[product];
		ProductSummary {
			product,
			family: entry.family,
			brand: &self.catalog.brands[entry.brand as usize],
			model: &entry.model,
			variant: &entry.variant,
			category: entry.category,
			measurements: self.by_product[product].len(),
		}
	}

	fn to_curve(&self, measurement: usize, values: Vec<f32>, channel: Channel) -> Curve {
		let measurements = &self.catalog.measurements;
		let product = measurements.product[measurement] as usize;
		let entry = &self.catalog.products[product];
		let site = &self.catalog.sites[measurements.site[measurement] as usize];
		let sample = &measurements.sample[measurement];
		let name =
			if sample.is_empty() { self.catalog.product_name(product) } else { format!("{} {sample}", self.catalog.product_name(product)) };
		Curve {
			frequencies: grid::frequencies(),
			values: values.into_iter().map(f64::from).collect(),
			meta: CurveMeta {
				name,
				rig: Rig::from_scraper_id(&self.catalog.rigs[measurements.rig[measurement] as usize].id),
				kind: device_kind_of(entry.category),
				channel,
				coupling: entry.variant.clone(),
				source: measurements.url[measurement].clone(),
				measurer: credit(&self.catalog.measurers[measurements.measurer[measurement] as usize], &site.name),
				..Default::default()
			},
			history: Vec::new(),
		}
	}
}

/// "Measurer (site)", or just the measurer when the site has their name.
fn credit(measurer: &str, site: &str) -> String {
	if measurer == site {
		measurer.to_string()
	} else {
		format!("{measurer} ({site})")
	}
}

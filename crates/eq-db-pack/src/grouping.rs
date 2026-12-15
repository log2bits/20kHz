//! Builds the catalog in stages: which product each curve is, what kind each product is,
//! which DF each curve takes off, and what follows from those.

use std::collections::BTreeMap;

use eq_db::catalog::{self, Catalog, Category, Product};

use crate::brand_names;
use crate::compensation::Measured;
use crate::derive;
use crate::df_guessing::{self, DfColumns};
use crate::df_training::{self, KindInfo, Training};
use crate::diffuse_fields::{self, DiffuseFields};
use crate::identify::{self, Aliases, Identified};
use crate::input::{Record, SiteInfo, TargetRecord};
use crate::kind_curves;
use crate::kind_seed;
use crate::kind_settling::{self, FirstKinds};
use crate::kinds;
use crate::label_trust::{self, Trust};
use crate::measured_at;
use crate::population::Population;
use crate::product_check;
use crate::rig_conversion::{self, Conversion};
use crate::site_targets;
use crate::spread::Spread;
use crate::variants;
use eq_db::df_guess::GuessOutput;

pub struct Grouped {
	pub catalog: Catalog,
	/// How brand and model spellings were lined up.
	pub name_changes: brand_names::Changes,
	/// Each family's kind and how it was settled, by family.
	pub kind_votes: kinds::Votes,
	pub kind_check: kind_settling::KindCheck,
	/// Per measurement, the kind its site files it as, when it says.
	pub filed_kinds: Vec<Option<Category>>,
	/// Per seed product the curve guesser saw no curve of its site for: its family, the mean
	/// held-out in-ear share, and its kind.
	pub guesser_kinds: Vec<(usize, f32, Category)>,
	/// The DF guesser, learned from sites that state their rig. None when too few DFs had
	/// measurements to learn from.
	pub training: Option<Training>,
	/// Sites that don't state a rig whose curves mostly look compensated or not like
	/// measurements, with which.
	pub flagged_sites: Vec<(usize, GuessOutput)>,
	/// How sites' stated DFs held up before the guesser learned from them, and what networks
	/// trained on every stated DF got right on sites they never saw.
	pub trust: Option<Trust>,
	pub stated_accuracy: Option<f64>,
	/// Measurements whose own guess wasn't sure but their run's was, so they took the run's.
	pub changed_by_run: usize,
	/// Runs of sites without a stated rig whose dated curves split into more than one.
	pub split_runs: Vec<df_guessing::RunSummary>,
	/// Every curve in blob order, left before right.
	pub curves: Vec<Vec<f32>>,
	/// One per product.
	pub shapes: Vec<Option<Vec<f32>>>,
	pub family_count: usize,
	pub dropped_copies: usize,
	/// Of those, re-hosted copies that gave way to the measurer's own site on the same rig.
	pub superseded_copies: BTreeMap<String, usize>,
	/// Of those, one site's posts of a measurement another site has too.
	pub reposted_copies: BTreeMap<String, usize>,
	pub family_keys: Vec<String>,
	pub family_names: Vec<String>,
	pub family_measurements: Vec<usize>,
	pub family_shapes: Vec<Option<Vec<f32>>>,
	/// Per catalog site: its folder on the source, what it measures, and its Diffuse Field.
	pub site_folders: Vec<String>,
	pub site_categories: Vec<Category>,
	/// Per site, its DF when it states its one rig, so its targets may be drawn on it.
	pub site_verified_df: Vec<Option<u32>>,
	/// Each of the catalog's Diffuse Fields as a curve, in its order.
	pub diffuse_field_curves: Vec<Vec<f32>>,
	/// How much measurements of one product disagree, per category.
	pub spreads: Vec<Spread>,
	/// What a product of each category typically measures like, and how products differ.
	pub populations: Vec<Population>,
	/// Conversions to the 5128, by index into the DFs before unused ones are dropped.
	pub conversions: Vec<Conversion>,
}

/// The files kept by hand that grouping reads.
pub struct HandKept {
	pub aliases: Aliases,
	pub kind_corrections: kinds::Corrections,
	pub kind_seed: kind_seed::Seed,
}

/// `target_curves` is parallel to `target_records`, the targets the sites publish.
pub fn group(
	records: &[Record],
	curves: &[[Option<Vec<f32>>; 3]],
	sites: &[SiteInfo],
	hand_kept: &HandKept,
	target_records: &[TargetRecord],
	target_curves: &[Option<Vec<f32>>],
) -> Grouped {
	let HandKept { aliases, kind_corrections, kind_seed } = hand_kept;
	let Identified {
		name_changes,
		dropped_copies,
		superseded_copies,
		reposted_copies,
		brands: brand_list,
		mut products,
		family_keys,
		family_names,
		sites: catalog_sites,
		site_folders,
		rig_named_site_wide,
		site_stated_kinds,
		rigs,
		measurers,
		mut measurements,
		curves: blob_curves,
		averages,
		records: record_of,
		kind_labels,
	} = identify::identify(records, curves, sites, aliases);
	let FirstKinds { votes, filed_kinds, seed_kinds, check: kind_check } =
		kind_settling::first_kinds(&kind_labels, &family_keys, kind_corrections, kind_seed, catalog_sites.len());
	for product in &mut products {
		product.category = votes.models[product.family as usize].kind;
	}
	let mut product_measurements = vec![0; products.len()];
	measurements.product.iter().for_each(|&product| product_measurements[product as usize] += 1);
	variants::link(&mut products, &product_measurements);

	// A site that doesn't say what kind it holds goes with most of its products.
	let site_categories: Vec<Category> = site_stated_kinds
		.iter()
		.enumerate()
		.map(|(index, stated)| {
			stated.unwrap_or_else(|| {
				let members = measurements.site.iter().zip(&measurements.product).filter(|(&site, _)| site as usize == index);
				diffuse_fields::most_common(members.map(|(_, &product)| products[product as usize].category))
			})
		})
		.collect();
	let measured: Vec<Measured> = averages
		.iter()
		.enumerate()
		.map(|(index, average)| Measured {
			site: measurements.site[index] as usize,
			category: products[measurements.product[index] as usize].category,
			curve: average,
		})
		.collect();
	let fields = diffuse_fields::builtin();
	let rig_ids: Vec<&str> = measurements.rig.iter().map(|&rig| rigs[rig as usize].id.as_str()).collect();
	let mut columns = DfColumns::stated(&measured, &rig_ids);
	let stated_df = columns.df.clone();
	let site_verified_df = site_dfs(catalog_sites.len(), &measurements.site, &stated_df);
	let record_order = measured_at::order_keys(records);
	let order: Vec<Option<f64>> = record_of.iter().map(|&record| record_order[record]).collect();
	let mut stated_with = vec![false; fields.curves.len()];
	stated_df.iter().flatten().for_each(|&df| stated_with[df as usize] = true);
	let site_of = site_targets::site_index(&catalog_sites, &site_folders);
	let training_targets = site_targets::sure_for_training(
		target_records,
		target_curves,
		&site_of,
		&site_categories,
		&fields.curves,
		&stated_with,
		&site_verified_df,
	);
	let kind_info: Vec<KindInfo> = measurements
		.product
		.iter()
		.map(|&product| {
			let family = products[product as usize].family as usize;
			KindInfo { family, seed: seed_kinds[family] }
		})
		.collect();
	// Headphones on a stand-in rig don't teach the guesser, so they're not checked by it either.
	let teaching_df: Vec<Option<u32>> = stated_df
		.iter()
		.zip(&rig_ids)
		.zip(&measured)
		.map(|((&df, rig), entry)| df.filter(|_| diffuse_fields::teaches_guesser(rig, entry.category)))
		.collect();
	let cross_validation = df_training::cross_validate(&measured, &teaching_df, &kind_info, &fields.curves, &training_targets);
	let held_out = cross_validation.as_ref().map(df_training::held_out_guesses);
	let trust = held_out.as_ref().map(|held_out| {
		label_trust::check(&measured, &measurements.product, &order, &teaching_df, &fields.curves, held_out, &rig_named_site_wide)
	});
	let training_df = trust.as_ref().map_or(teaching_df.clone(), |trust| trust.training_df.clone());
	let training = df_training::train(cross_validation.as_ref(), &measured, &training_df, &kind_info, &fields.curves, &training_targets);
	let guesser_kinds = training.as_ref().map_or_else(Vec::new, |training| {
		let family_of: Vec<usize> = kind_info.iter().map(|info| info.family).collect();
		let seed_of: Vec<Option<Category>> = kind_info.iter().map(|info| info.seed).collect();
		kind_curves::per_product(&training.kind_by_site, &family_of, &seed_of)
	});
	let measurement_families: Vec<u32> = measurements.product.iter().map(|&product| products[product as usize].family).collect();
	let same_rig = df_guessing::same_rig_groups(&measurements.site, &measurements.measurer, &measurement_families);
	let product_check = ProductCheck::new(&measured, &measurements.product, &products, &measurements.measurer, &columns, &fields);
	let weigh = |measurement: usize, probabilities: &[f32], outputs: &[GuessOutput]| {
		product_check.weighed(&measured, &measurements.product, &measurements.measurer, measurement, probabilities, outputs, &fields)
	};
	let guessing = training
		.as_ref()
		.map(|training| df_guessing::guess_unstated(training, &measured, &order, &same_rig, &weigh, &mut columns, catalog_sites.len()));
	if let Some(trust) = &trust {
		df_guessing::apply_unverified(trust, &same_rig, &mut columns);
	}
	let derived = derive::derive(&measured, &measurements.product, &products, family_keys.len(), &columns, &fields);
	measurements.df = columns.df;
	measurements.compensation = columns.compensation;
	measurements.guess_sureness = columns.sureness;

	let catalog = Catalog {
		format: catalog::CATALOG_FORMAT,
		rigs,
		sites: catalog_sites,
		measurers,
		brands: brand_list,
		products,
		measurements,
		targets: Vec::new(),
		diffuse_fields: fields.list,
		rig_conversions: Vec::new(),
		df_guesser: None,
		updated: 0,
	};
	Grouped {
		name_changes,
		kind_votes: votes,
		kind_check,
		filed_kinds,
		guesser_kinds,
		catalog,
		curves: blob_curves,
		shapes: derived.shapes,
		family_count: family_keys.len(),
		dropped_copies,
		superseded_copies,
		reposted_copies,
		family_keys,
		family_names,
		family_measurements: derived.family_measurements,
		family_shapes: derived.family_shapes,
		site_folders,
		site_categories,
		diffuse_field_curves: fields.curves,
		spreads: derived.spreads,
		populations: derived.populations,
		conversions: derived.conversions,
		training,
		flagged_sites: guessing.as_ref().map_or_else(Vec::new, |guessing| guessing.flagged_sites.clone()),
		stated_accuracy: held_out.as_ref().map(|held_out| held_out.accuracy),
		trust,
		changed_by_run: guessing.as_ref().map_or(0, |guessing| guessing.changed_by_run),
		split_runs: guessing.map_or_else(Vec::new, |guessing| guessing.split_runs),
		site_verified_df,
	}
}

/// Per site, the DF its measurements take off when every one of them has the same DF from
/// its stated rig, so its targets are likely drawn on that rig.
fn site_dfs(site_count: usize, measurement_sites: &[u16], measurement_df: &[Option<u32>]) -> Vec<Option<u32>> {
	let mut site_df: Vec<Option<Option<u32>>> = vec![None; site_count];
	for (&site, &df) in measurement_sites.iter().zip(measurement_df) {
		let seen = &mut site_df[site as usize];
		*seen = match *seen {
			None => Some(df),
			Some(only) if only == df => Some(df),
			_ => Some(None),
		};
	}
	site_df.into_iter().map(Option::flatten).collect()
}

/// Other people's measurements of each product from sites that state their rig, with the
/// conversions those alone give, for weighing guesses.
struct ProductCheck {
	references: product_check::References,
	conversions: Vec<Conversion>,
	reference_dfs: Vec<(Category, u32)>,
}

impl ProductCheck {
	fn new(
		measured: &[Measured],
		product: &[u32],
		products: &[Product],
		measurer: &[u16],
		columns: &DfColumns,
		fields: &DiffuseFields,
	) -> ProductCheck {
		let family_of: Vec<Option<u32>> = product
			.iter()
			.map(|&product| {
				let product = &products[product as usize];
				product.variant_of.is_none().then_some(product.family)
			})
			.collect();
		let rig_columns =
			rig_conversion::Measurements { measured, family: &family_of, df: &columns.df, compensation: &columns.compensation };
		let conversions = rig_conversion::conversions(&rig_columns, &fields.list, &fields.curves);
		let reference_dfs = product_check::reference_dfs(&fields.list);
		let check_columns = product_check::Columns { measured, product, measurer, df: &columns.df, compensation: &columns.compensation };
		let references = product_check::References::new(&check_columns, &conversions, &fields.curves, &reference_dfs);
		ProductCheck { references, conversions, reference_dfs }
	}

	#[allow(clippy::too_many_arguments)]
	fn weighed(
		&self,
		measured: &[Measured],
		product: &[u32],
		measurer: &[u16],
		measurement: usize,
		probabilities: &[f32],
		outputs: &[GuessOutput],
		fields: &DiffuseFields,
	) -> Vec<f32> {
		self.references.weighed(
			&measured[measurement],
			product[measurement],
			measurer[measurement],
			probabilities,
			outputs,
			&self.conversions,
			&fields.curves,
			&self.reference_dfs,
		)
	}
}

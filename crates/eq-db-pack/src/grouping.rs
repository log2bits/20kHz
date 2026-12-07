//! Builds the catalog in stages: which product each curve is, what kind each product is,
//! which DF each curve takes off, and what follows from those.

use std::collections::BTreeMap;

use eq_db::catalog::{self, Catalog, Category};

use crate::brand_names;
use crate::compensation::Measured;
use crate::df_training::{self, KindInfo, Training};
use crate::derive;
use crate::df_guessing::{self, DfColumns};
use crate::diffuse_fields;
use crate::identify::{self, Aliases, Identified};
use crate::kind_curves;
use crate::kind_evidence;
use crate::kind_settling::{self, FirstKinds};
use crate::kind_seed;
use crate::kinds;
use crate::input::{Record, SiteInfo, TargetRecord};
use crate::site_targets;
use crate::label_trust::{self, Trust};
use crate::measured_at;
use crate::population::Population;
use crate::rig_conversion::Conversion;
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
	/// The curve guesser's mean held-out in-ear share per seed product.
	pub guesser_kinds: GuesserKinds,
	/// How everything known about each model was weighed into its kind. None without a guesser.
	pub kind_weighing: Option<kind_evidence::Weighing>,
	/// Models whose kind the weighing changed from the sites' vote.
	pub kind_flips: Vec<kinds::Flip>,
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
	pub run_fallbacks: usize,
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

/// What the curve guesser's kind outputs make of curves it never saw.
#[derive(Default)]
pub struct GuesserKinds {
	/// Per seed product: its family, the mean held-out in-ear share, and its kind.
	pub by_site: Vec<(usize, f32, Category)>,
	pub by_product: Vec<(usize, f32, Category)>,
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
	let FirstKinds { mut votes, filed_kinds, seed_kinds, check: kind_check } =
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
	let mut measured: Vec<Measured> = averages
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
	let held_out = df_training::held_out_guesses(&measured, &stated_df, &kind_info, &fields.curves, &training_targets);
	let trust = held_out
		.as_ref()
		.map(|held_out| label_trust::check(&measured, &measurements.product, &order, &stated_df, &fields.curves, held_out, &rig_named_site_wide));
	let mut training_df = trust.as_ref().map_or(stated_df.clone(), |trust| trust.training_df.clone());
	for ((df, rig), entry) in training_df.iter_mut().zip(&rig_ids).zip(&measured) {
		if !diffuse_fields::teaches_guesser(rig, entry.category) {
			*df = None;
		}
	}
	let training = df_training::train(&measured, &training_df, &kind_info, &fields.curves, &training_targets);
	let mut guesser_kinds = GuesserKinds::default();
	if let Some(training) = &training {
		let family_of: Vec<usize> = kind_info.iter().map(|info| info.family).collect();
		let seed_of: Vec<Option<Category>> = kind_info.iter().map(|info| info.seed).collect();
		guesser_kinds.by_site = kind_curves::per_product(&training.kind_by_site, &family_of, &seed_of);
		guesser_kinds.by_product = kind_curves::per_product(&training.kind_by_product, &family_of, &seed_of);
	}
	let family_of: Vec<usize> = kind_info.iter().map(|info| info.family).collect();
	let evidence = kind_settling::Evidence { labels: &kind_labels, seed: &seed_kinds, family_of: &family_of, site_count: catalog_sites.len() };
	let (kind_weighing, kind_flips, reweighed) = match &training {
		Some(training) => {
			let settled = kind_settling::settle_with_evidence(training, &evidence, &mut votes, &mut products, &mut measured, &rig_ids, &mut columns);
			(Some(settled.weighing), settled.flips, settled.reweighed)
		}
		None => (None, Vec::new(), vec![false; measured.len()]),
	};
	let measurement_families: Vec<u32> = measurements.product.iter().map(|&product| products[product as usize].family).collect();
	let same_rig = df_guessing::same_rig_groups(&measurements.site, &measurements.measurer, &measurement_families);
	let guessing =
		training.as_ref().map(|training| df_guessing::guess_unstated(training, &measured, &order, &same_rig, &mut columns, catalog_sites.len()));
	if let Some(trust) = &trust {
		df_guessing::apply_rig_changes(trust, &reweighed, &same_rig, &mut columns);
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
	};
	Grouped {
		name_changes,
		kind_votes: votes,
		kind_check,
		filed_kinds,
		kind_weighing,
		kind_flips,
		guesser_kinds,
		catalog,
		curves: blob_curves,
		shapes: derived.shapes,
		family_count: family_keys.len(),
		dropped_copies,
		superseded_copies,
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
		run_fallbacks: guessing.as_ref().map_or(0, |guessing| guessing.run_fallbacks),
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


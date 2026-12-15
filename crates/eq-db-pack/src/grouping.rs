//! Builds the catalog in stages: which product each curve is, what kind each product is,
//! which DF each curve takes off, and what follows from those.

use std::collections::{BTreeMap, HashMap};

use eq_db::catalog::{self, Catalog, Category, Compensation};

use crate::brand_names;
use crate::compensation::Measured;
use crate::derive;
use crate::df_guessing::{self, DfColumns};
use crate::df_training::{self, KindInfo, Training, TrainingTarget};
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
	/// Measurements whose DF, or lack of one, changed with their run's mix of rigs as the prior.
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
	let mut identified = identify::identify(records, curves, sites, &hand_kept.aliases);
	let kinds = settle_kinds(&mut identified, hand_kept);
	let measured: Vec<Measured> = identified
		.averages
		.iter()
		.enumerate()
		.map(|(index, average)| Measured {
			site: identified.measurements.site[index] as usize,
			category: identified.products[identified.measurements.product[index] as usize].category,
			curve: average,
		})
		.collect();
	let fields = diffuse_fields::builtin();
	let targets = SiteTargets { records: target_records, curves: target_curves };
	let dfs = settle_dfs(&identified, records, &measured, &kinds, &hand_kept.aliases, targets, &fields);
	let people = people(&identified, &hand_kept.aliases);
	let derived = derive::derive(
		&measured,
		&identified.measurements.product,
		&people,
		&identified.products,
		identified.family_keys.len(),
		&dfs.columns,
		&fields,
	);
	grouped(identified, kinds, dfs, derived, fields)
}

/// Each family's kind, settled from the sites' votes and the seed, and each site's.
struct SettledKinds {
	first: FirstKinds,
	site_categories: Vec<Category>,
}

/// Sets each product's kind and links variations to what they vary, then gives a site that
/// doesn't say what kind it holds the kind of most of its products.
fn settle_kinds(identified: &mut Identified, hand_kept: &HandKept) -> SettledKinds {
	let first = kind_settling::first_kinds(
		&identified.kind_labels,
		&identified.family_keys,
		&hand_kept.kind_corrections,
		&hand_kept.kind_seed,
		identified.sites.len(),
	);
	let products = &mut identified.products;
	let measurements = &identified.measurements;
	for product in products.iter_mut() {
		product.category = first.votes.models[product.family as usize].kind;
	}
	let mut product_measurements = vec![0; products.len()];
	measurements.product.iter().for_each(|&product| product_measurements[product as usize] += 1);
	variants::link(products, &product_measurements);
	let site_categories = identified
		.site_stated_kinds
		.iter()
		.enumerate()
		.map(|(index, stated)| {
			stated.unwrap_or_else(|| {
				let members = measurements.site.iter().zip(&measurements.product).filter(|(&site, _)| site as usize == index);
				diffuse_fields::most_common(members.map(|(_, &product)| products[product as usize].category))
			})
		})
		.collect();
	SettledKinds { first, site_categories }
}

/// The targets the sites publish, with their curves.
#[derive(Clone, Copy)]
struct SiteTargets<'a> {
	records: &'a [TargetRecord],
	curves: &'a [Option<Vec<f32>>],
}

/// Every measurement's DF and how it got it, and what was learned on the way.
struct SettledDfs {
	columns: DfColumns,
	site_verified_df: Vec<Option<u32>>,
	training: Option<Training>,
	trust: Option<Trust>,
	stated_accuracy: Option<f64>,
	guesser_kinds: Vec<(usize, f32, Category)>,
	guessing: Option<df_guessing::Guessing>,
}

/// Stated DFs are checked, the guesser learns from those that hold up, and every other
/// measurement gets a guess, weighed by its run and other people's measurements of its product.
fn settle_dfs(
	identified: &Identified,
	records: &[Record],
	measured: &[Measured],
	kinds: &SettledKinds,
	aliases: &Aliases,
	targets: SiteTargets,
	fields: &DiffuseFields,
) -> SettledDfs {
	let measurements = &identified.measurements;
	let products = &identified.products;
	let rig_ids: Vec<&str> = measurements.rig.iter().map(|&rig| identified.rigs[rig as usize].id.as_str()).collect();
	let mut columns = DfColumns::stated(measured, &rig_ids);
	let site_verified_df = site_dfs(identified.sites.len(), &measurements.site, &columns.df);
	let record_order = measured_at::order_keys(records);
	let order: Vec<Option<f64>> = identified.records.iter().map(|&record| record_order[record]).collect();
	let training_targets = training_targets(identified, kinds, targets, fields, &columns.df, &site_verified_df);
	let kind_info: Vec<KindInfo> = measurements
		.product
		.iter()
		.map(|&product| {
			let family = products[product as usize].family as usize;
			KindInfo { family, seed: kinds.first.seed_kinds[family] }
		})
		.collect();
	// Headphones on a stand-in rig don't teach the guesser, so they're not checked by it either.
	let teaching_df: Vec<Option<u32>> = columns
		.df
		.iter()
		.zip(&rig_ids)
		.zip(measured)
		.map(|((&df, rig), entry)| df.filter(|_| diffuse_fields::teaches_guesser(rig, entry.category)))
		.collect();
	let cross_validation = df_training::cross_validate(measured, &teaching_df, &kind_info, &fields.curves, &training_targets);
	let held_out = cross_validation.as_ref().map(df_training::held_out_guesses);
	let trust = held_out.as_ref().map(|held_out| {
		label_trust::check(measured, &measurements.product, &order, &teaching_df, &fields.curves, held_out, &identified.rig_named_site_wide)
	});
	let training_df = trust.as_ref().map_or(teaching_df.clone(), |trust| trust.training_df.clone());
	let training = df_training::train(cross_validation.as_ref(), measured, &training_df, &kind_info, &fields.curves, &training_targets);
	let guesser_kinds = training.as_ref().map_or_else(Vec::new, |training| {
		let family_of: Vec<usize> = kind_info.iter().map(|info| info.family).collect();
		let seed_of: Vec<Option<Category>> = kind_info.iter().map(|info| info.seed).collect();
		kind_curves::per_product(&training.kind_by_site, &family_of, &seed_of)
	});
	let measurement_families: Vec<u32> = measurements.product.iter().map(|&product| products[product as usize].family).collect();
	let same_rig = df_guessing::same_rig_groups(&measurements.site, &measurements.measurer, &measurement_families);
	let references = product_check_references(identified, measured, aliases, &columns, trust.as_ref(), fields);
	let weigh =
		|measurement: usize, probabilities: &[f32], outputs: &[GuessOutput]| references.weighed(measurement, probabilities, outputs);
	let guessing = training
		.as_ref()
		.map(|training| df_guessing::guess_unstated(training, measured, &order, &same_rig, &weigh, &mut columns, identified.sites.len()));
	if let Some(trust) = &trust {
		df_guessing::apply_unverified(trust, &same_rig, &mut columns);
	}
	SettledDfs {
		columns,
		site_verified_df,
		training,
		trust,
		stated_accuracy: held_out.as_ref().map(|held_out| held_out.accuracy),
		guesser_kinds,
		guessing,
	}
}

/// Site targets sure enough of their rig to teach the guesser what a target looks like.
fn training_targets(
	identified: &Identified,
	kinds: &SettledKinds,
	targets: SiteTargets,
	fields: &DiffuseFields,
	stated_df: &[Option<u32>],
	site_verified_df: &[Option<u32>],
) -> Vec<TrainingTarget> {
	let mut stated_with = vec![false; fields.curves.len()];
	stated_df.iter().flatten().for_each(|&df| stated_with[df as usize] = true);
	let site_of = site_targets::site_index(&identified.sites, &identified.site_folders);
	site_targets::sure_for_training(
		targets.records,
		targets.curves,
		&site_of,
		&kinds.site_categories,
		&fields.curves,
		&stated_with,
		site_verified_df,
	)
}

fn grouped(identified: Identified, kinds: SettledKinds, dfs: SettledDfs, derived: derive::Derived, fields: DiffuseFields) -> Grouped {
	let Identified {
		name_changes,
		dropped_copies,
		superseded_copies,
		reposted_copies,
		brands,
		products,
		family_keys,
		family_names,
		sites,
		site_folders,
		rigs,
		measurers,
		mut measurements,
		curves,
		..
	} = identified;
	let mut products = products;
	for (product, spread) in products.iter_mut().zip(&derived.product_spreads) {
		product.spread = *spread;
	}
	let SettledDfs { columns, site_verified_df, training, trust, stated_accuracy, guesser_kinds, guessing } = dfs;
	measurements.df = columns.df;
	measurements.compensation = columns.compensation;
	measurements.guess_sureness = columns.sureness;
	measurements.problem = derived.problems.clone();
	let catalog = Catalog {
		format: catalog::CATALOG_FORMAT,
		rigs,
		sites,
		measurers,
		brands,
		products,
		measurements,
		targets: Vec::new(),
		diffuse_fields: fields.list,
		rig_conversions: Vec::new(),
		df_guesser: None,
		updated: 0,
	};
	let guessing = guessing.unwrap_or_default();
	Grouped {
		name_changes,
		kind_votes: kinds.first.votes,
		kind_check: kinds.first.check,
		filed_kinds: kinds.first.filed_kinds,
		guesser_kinds,
		catalog,
		curves,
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
		site_categories: kinds.site_categories,
		diffuse_field_curves: fields.curves,
		spreads: derived.spreads,
		populations: derived.populations,
		conversions: derived.conversions,
		training,
		flagged_sites: guessing.flagged_sites,
		stated_accuracy,
		trust,
		changed_by_run: guessing.changed_by_run,
		split_runs: guessing.split_runs,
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

/// Other people's measurements of each product, for weighing guesses. Runs that failed the label
/// check count as unstated, as they will in the database, and so do the conversions built here.
fn product_check_references<'a>(
	identified: &'a Identified,
	measured: &'a [Measured<'a>],
	aliases: &Aliases,
	columns: &DfColumns,
	trust: Option<&Trust>,
	fields: &'a DiffuseFields,
) -> product_check::References<'a> {
	let measurements = &identified.measurements;
	let mut df = columns.df.clone();
	let mut compensation = columns.compensation.clone();
	for &(member, _, _) in trust.map_or(&[][..], |trust| trust.unverified.as_slice()) {
		df[member] = None;
		compensation[member] = Compensation::None;
	}
	let trusted = DfColumns { df, compensation, sureness: columns.sureness.clone() };
	let family = rig_conversion::shipped_families(&measurements.product, &identified.products);
	let conversions = rig_conversion::conversions_for(measured, &family, &trusted, fields);
	let columns = product_check::Columns {
		measured,
		product: &measurements.product,
		person: people(identified, aliases),
		df: trusted.df,
		compensation: trusted.compensation,
	};
	product_check::References::new(columns, conversions, &fields.curves, product_check::reference_dfs(&fields.list))
}

/// Who measured each measurement, with one person's other names as one.
fn people(identified: &Identified, aliases: &Aliases) -> Vec<u32> {
	let mut ids: HashMap<String, u32> = HashMap::new();
	let person_of_measurer: Vec<u32> = identified
		.measurers
		.iter()
		.map(|measurer| {
			let next = ids.len() as u32;
			*ids.entry(aliases.person(measurer)).or_insert(next)
		})
		.collect();
	identified.measurements.measurer.iter().map(|&measurer| person_of_measurer[measurer as usize]).collect()
}

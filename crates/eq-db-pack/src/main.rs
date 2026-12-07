//! Builds the packed measurement database from the scraper's output.
//!
//! cargo run --release -p eq-db-pack -- --scrape scraper/out --dest web/public/db

mod brand_names;
mod compensation;
mod df_training;
mod diffuse_fields;
mod grouping;
mod kind_model;
mod kind_seed;
mod kind_sources;
mod kinds;
mod network_fit;
mod input;
mod label_trust;
mod matching;
mod measured_at;
mod naming;
mod population;
mod rig_conversion;
mod segments;
mod site_targets;
mod spread;
mod target_registry;
mod targets;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::Instant;

use eq_db::blob::{self, BlobLayout};
use eq_db::codec;
use eq_db::grid::GRID_POINTS;
use eq_db::similar;
use rayon::prelude::*;

use eq_db::catalog::{Category, Compensation, RigConversion, Target, TargetDf, TargetKind};
use eq_db::df_guess::GuessOutput;
use input::Scrape;
use targets::TargetCurves;

const DEFAULT_STEP_DB: f32 = 0.2;
const DEFAULT_CURVES_PER_BLOCK: usize = 256;
const ZSTD_LEVEL: i32 = 19;
pub const CURVES_FILE: &str = "curves.bin";
pub const CATALOG_FILE: &str = "catalog.json.zst";
pub const SHAPES_FILE: &str = "shapes.bin.zst";
pub const TARGETS_FILE: &str = "targets.bin";
/// Targets are smooth and few, so finer steps cost little and keep slow slopes from turning
/// into stairs.
const TARGET_STEP_DB: f32 = 0.02;
const TARGETS_PER_BLOCK: usize = 64;
const SPREAD_REPORT_HZ: [f64; 8] = [30.0, 100.0, 500.0, 1000.0, 3000.0, 6000.0, 10000.0, 16000.0];

struct Options {
	scrape: PathBuf,
	dest: PathBuf,
	step: f32,
	curves_per_block: usize,
	aliases: Option<PathBuf>,
	/// Models whose kind was checked by hand.
	kinds: PathBuf,
	/// Models whose kind was checked outside the measurement sites, for the kind model.
	kind_seed: PathBuf,
	review: Option<PathBuf>,
	targets: PathBuf,
	/// Well-known targets with their rigs, listed by hand.
	registry: PathBuf,
	include_dev_only: bool,
}

fn options() -> Result<Options, String> {
	let mut options = Options {
		scrape: PathBuf::from("scraper/out"),
		dest: PathBuf::from("web/public/db"),
		step: DEFAULT_STEP_DB,
		curves_per_block: DEFAULT_CURVES_PER_BLOCK,
		aliases: Some(PathBuf::from("crates/eq-db-pack/aliases.json")),
		kinds: PathBuf::from("crates/eq-db-pack/kinds.json"),
		kind_seed: PathBuf::from("crates/eq-db-pack/kind_seed.json"),
		review: None,
		targets: PathBuf::from("crates/eq-db-pack/targets.json"),
		registry: PathBuf::from("crates/eq-db-pack/target_registry.json"),
		include_dev_only: false,
	};
	let mut arguments = std::env::args().skip(1);
	while let Some(flag) = arguments.next() {
		let mut value = || arguments.next().ok_or_else(|| format!("{flag} needs a value"));
		match flag.as_str() {
			"--scrape" => options.scrape = value()?.into(),
			"--dest" => options.dest = value()?.into(),
			"--step" => options.step = value()?.parse().map_err(|_| "--step takes dB, like 0.2")?,
			"--block" => options.curves_per_block = value()?.parse().map_err(|_| "--block takes a curve count")?,
			"--aliases" => options.aliases = Some(value()?.into()),
			"--kinds" => options.kinds = value()?.into(),
			"--kind-seed" => options.kind_seed = value()?.into(),
			"--review" => options.review = Some(value()?.into()),
			"--targets" => options.targets = value()?.into(),
			"--registry" => options.registry = value()?.into(),
			// For the dev server: targets like the Headphones.com bounds, which can't ship yet.
			"--include-dev-only" => options.include_dev_only = true,
			other => return Err(format!("unknown flag {other}")),
		}
	}
	Ok(options)
}

fn compress(bytes: &[u8]) -> Vec<u8> {
	zstd::bulk::compress(bytes, ZSTD_LEVEL).expect("zstd compresses in memory")
}

fn run() -> Result<(), String> {
	let options = options()?;
	let started = Instant::now();
	let scrape = Scrape::new(&options.scrape);
	let records = scrape.records()?;
	let sites = scrape.sites()?;
	let targets = scrape.targets()?;
	eprintln!("read {} records, {} sites, {} site targets", records.len(), sites.len(), targets.len());

	let curves: Vec<[Option<Vec<f32>>; 3]> = records
		.par_iter()
		.map(|record| {
			let channel =
				|name: &str| record.channels.contains_key(name).then(|| scrape.curve(record, name)).flatten().map(|curve| curve.values);
			[channel("L"), channel("R"), channel("avg")]
		})
		.collect();
	let unreadable = curves.iter().filter(|pair| pair.iter().all(Option::is_none)).count();
	eprintln!("resampled curves in {:.1}s, {unreadable} measurements had no readable curve", started.elapsed().as_secs_f64());

	let aliases = match &options.aliases {
		Some(path) if path.exists() => grouping::Aliases::load(path)?,
		_ => grouping::Aliases::default(),
	};
	let site_target_curves: Vec<Option<Vec<f32>>> = targets.par_iter().map(|record| scrape.target(record).map(|curve| curve.values)).collect();
	let kind_corrections = kinds::Corrections::load(&options.kinds)?;
	let kind_seed = kind_seed::Seed::load(&options.kind_seed)?;
	let hand_kept = grouping::HandKept { aliases, kind_corrections, kind_seed };
	let mut grouped = grouping::group(&records, &curves, &sites, &hand_kept, &targets, &site_target_curves);
	let mut target_curves = TargetCurves::default();
	let listed = targets::load(&options.targets, Path::new("."), options.include_dev_only, &mut target_curves)?;
	let registry = target_registry::load(&options.registry, &grouped.catalog)?;
	let from_sites = site_targets::collect(&targets, &site_target_curves, &grouped, &registry, &mut target_curves);
	eprintln!("{} well-known targets from {} copies", registry.entries.len() - from_sites.unmatched.len(), from_sites.copies_listed);
	if !from_sites.unmatched.is_empty() {
		eprintln!("  No site carries: {}", from_sites.unmatched.join(", "));
	}
	eprintln!(
		"{} listed targets ({} dev-only left out), {} site targets after merging {} copies",
		listed.targets.len(),
		listed.left_out,
		from_sites.targets.len(),
		from_sites.copies_merged
	);
	let count = |source: TargetDf| from_sites.targets.iter().filter(|target| target.df_source == source).count();
	eprintln!(
		"  Site target DFs: {} exact, {} from the sites that carry them, {} guessed, {} compensated, {} unknown, {} listed by hand",
		count(TargetDf::Exact),
		count(TargetDf::Sites),
		count(TargetDf::Guessed),
		count(TargetDf::Compensated),
		count(TargetDf::Unknown),
		count(TargetDf::Listed)
	);
	let spreads: Vec<Target> = grouped
		.spreads
		.iter()
		.map(|spread| {
			eprintln!(
				"{:?} spread from {} products, {} site averages, in the reference domain. {}",
				spread.category,
				spread.products,
				spread.sites,
				sd_report(&spread::sd_of(&spread.variance))
			);
			let first_curve = target_curves.push(spread::sd_of(&spread.variance));
			let credit = format!("{} products measured on two or more sites", spread.products);
			model_target(format!("{:?} measurement spread", spread.category), TargetKind::Spread, spread.category, credit, first_curve)
		})
		.collect();
	let populations: Vec<Target> = grouped
		.populations
		.iter()
		.map(|population| {
			eprintln!(
				"{:?} population from {} products, {} measurements. How products differ: {}",
				population.category,
				population.products,
				population.measurements,
				sd_report(&population.sd_db)
			);
			let first_curve = target_curves.push(population.mean.clone());
			target_curves.push(population.sd_db.clone());
			let credit = format!("{} products, {} measurements", population.products, population.measurements);
			model_target(format!("{:?} population", population.category), TargetKind::Population, population.category, credit, first_curve)
		})
		.collect();
	grouped.catalog.targets = listed.targets.into_iter().chain(from_sites.targets).chain(spreads).chain(populations).collect();
	let count = |kind: Compensation| grouped.catalog.measurements.compensation.iter().filter(|&&how| how == kind).count();
	eprintln!(
		"{} measurements take off the DF on the list for the rig their site states, and {} the stand-in for a rig without one",
		count(Compensation::Rig),
		count(Compensation::StandIn)
	);
	print_label_checks(&grouped);
	print_kind_checks(&grouped);
	print_name_changes(&grouped.name_changes);
	print_kind_votes(&grouped);
	print_kind_model(&grouped);
	if let Some(training) = grouped.training.take() {
		let df_count = training.guesser.outputs.iter().filter(|output| matches!(output, GuessOutput::Measurement { .. })).count();
		eprintln!(
			"Curve guesser: {df_count} kinds of raw measurement from {} examples, real and made up, {} of them real targets. On held-out sites it guesses {:.0}% of raw measurements right among their kind's DFs and {:.0}% among every DF, against {:.0}% for always the commonest.",
			training.examples,
			training.real_targets,
			training.held_out_accuracy * 100.0,
			training.kind_blind_accuracy * 100.0,
			training.commonest_accuracy * 100.0
		);
		eprintln!(
			"  It puts {:.0}% of raw measurements and {:.0}% of raw targets down as the right kind of headphone. It calls {:.0}% of real targets a target and gives {:.0}% of raw ones the right DF",
			training.measurement_kind_right * 100.0,
			training.target_kind_right * 100.0,
			training.targets_found * 100.0,
			training.target_dfs_right * 100.0
		);
		eprintln!(
			"  It calls {:.0}% of made-up compensated measurements, {:.0}% of made-up compensated targets and {:.0}% of made-up unknowns that, and {:.1}% of real raw measurements something else, {:.1}% when it can call them a target",
			training.compensated_measurements_found * 100.0,
			training.compensated_targets_found * 100.0,
			training.unknowns_found * 100.0,
			training.false_alarms * 100.0,
			training.kind_blind_false_alarms * 100.0
		);
		for &(category, sureness, caught, wrongly) in &training.kind_prompts {
			eprintln!(
				"  Asking at {:.0}% sure, uploaded to the other workspace {:.0}% of {category:?} measurements get asked to move, and in their own {:.1}% do when they shouldn't",
				sureness * 100.0,
				caught * 100.0,
				wrongly * 100.0
			);
		}
		for bin in &training.calibration {
			eprintln!(
				"  {:.0}% to {:.0}% sure: {} raw curves, it says {:.0}% on average and is right {:.0}%, each site counting the same",
				bin.from * 100.0,
				bin.to * 100.0,
				bin.curves,
				bin.said * 100.0,
				bin.right * 100.0
			);
		}
		eprintln!(
			"  At {:.0}% sure or more it gives a DF to {:.0}% of raw curves and gets {:.0}% of those right, each site counting the same. {} curves got a guessed DF and {} have none",
			df_training::MIN_GUESS_SURENESS * 100.0,
			training.sure_enough * 100.0,
			training.sure_enough_right * 100.0,
			grouped.catalog.measurements.compensation.iter().filter(|&&how| how == Compensation::Guessed).count(),
			grouped.catalog.measurements.df.iter().filter(|df| df.is_none()).count()
		);
		for &(category, df, right, sites) in &training.sites_right {
			eprintln!("  {category:?} on the {}: {right} of {sites} sites guessed right", grouped.catalog.diffuse_fields[df as usize].name);
		}
		for &(site, own, guess) in &training.sites_missed {
			let entry = &grouped.catalog.sites[site];
			let name = |df: Option<u32>| df.map_or("none", |df| grouped.catalog.diffuse_fields[df as usize].name.as_str());
			eprintln!(
				"  missed {} {}: takes off {}, guessed {}",
				entry.name,
				grouped.site_folders[site],
				name(Some(own)),
				name(Some(guess))
			);
		}
		let output_name = |output: &GuessOutput| match output {
			GuessOutput::Measurement { df, category } => format!("{category:?} on the {}", grouped.catalog.diffuse_fields[*df as usize].name),
			GuessOutput::Target { df, category } => format!("{category:?} target on the {}", grouped.catalog.diffuse_fields[*df as usize].name),
			other => format!("{other:?}"),
		};
		for confusion in &training.confusion {
			eprintln!("  Held out, what {:?} curves taking off each DF get guessed as, each site counting the same:", confusion.category);
			for (df, (row, curves)) in confusion.rows.iter().zip(&confusion.curves).enumerate() {
				if *curves == 0 {
					continue;
				}
				let shares: Vec<String> = row
					.iter()
					.zip(&training.guesser.outputs)
					.filter(|(share, _)| **share >= 0.005)
					.map(|(share, output)| format!("{} {:.0}%", output_name(output), share * 100.0))
					.collect();
				eprintln!("    {} ({curves} curves): {}", output_name(&training.guesser.outputs[df]), shares.join(", "));
			}
		}
		for &(site, looks) in &grouped.flagged_sites {
			eprintln!(
				"  {} {} doesn't state its rig and its curves mostly look {looks:?}",
				grouped.catalog.sites[site].name, grouped.site_folders[site]
			);
		}
		grouped.catalog.df_guesser = Some(training.guesser);
	}
	let field_count = grouped.catalog.diffuse_fields.len();
	let new_df_index = diffuse_fields::drop_unused(&mut grouped.catalog, &mut grouped.diffuse_field_curves);
	eprintln!("{} of {field_count} DFs are used. Measurements per DF:", grouped.catalog.diffuse_fields.len());
	for (field, curve) in grouped.catalog.diffuse_fields.iter_mut().zip(&grouped.diffuse_field_curves) {
		field.curve = target_curves.push(curve.clone());
		eprintln!("  {}: {}", field.name, field.measurements);
	}
	for conversion in &grouped.conversions {
		let (Some(from), Some(to)) = (new_df_index[conversion.from as usize], new_df_index[conversion.to as usize]) else { continue };
		let name = |df: u32| grouped.catalog.diffuse_fields[df as usize].name.clone();
		let report: Vec<String> =
			SPREAD_REPORT_HZ.iter().map(|&hz| format!("{hz} Hz {:+.1}", conversion.gain[eq_db::grid::index_below(hz)])).collect();
		let basis = if conversion.products == 0 { "the same rig".to_string() } else { format!("{} products", conversion.products) };
		eprintln!("{:?} {} to {} from {basis}, in dB: {}", conversion.category, name(from), name(to), report.join(", "));
		let curve = target_curves.push(conversion.gain.clone());
		grouped.catalog.rig_conversions.push(RigConversion {
			category: conversion.category,
			from,
			to,
			curve,
			products: conversion.products,
		});
	}
	eprintln!(
		"{} measurements in {} products ({} models), {} peqDB and AutoEQ copies of other sources dropped",
		grouped.catalog.measurement_count(),
		grouped.catalog.products.len(),
		grouped.family_count,
		grouped.dropped_copies
	);
	for (measurer, count) in &grouped.superseded_copies {
		eprintln!("  {count} copies of {measurer} gave way to their own site's measurement on the same rig");
	}

	let quantized: Vec<Vec<i16>> = grouped.curves.iter().map(|curve| codec::quantize(curve, options.step)).collect();
	let layout = BlobLayout { points: GRID_POINTS, step: options.step, curves_per_block: options.curves_per_block };
	let curve_file = blob::write(&quantized, &layout, compress).map_err(|error| error.0)?;
	let catalog_json = serde_json::to_vec(&grouped.catalog).map_err(|error| error.to_string())?;
	let catalog_file = compress(&catalog_json);
	let shapes_file = compress(&similar::write(&grouped.shapes));
	let target_layout = BlobLayout { points: GRID_POINTS, step: TARGET_STEP_DB, curves_per_block: TARGETS_PER_BLOCK };
	let quantized_targets: Vec<Vec<i16>> = target_curves.curves.iter().map(|curve| codec::quantize(curve, TARGET_STEP_DB)).collect();
	let targets_file = blob::write(&quantized_targets, &target_layout, compress).map_err(|error| error.0)?;

	fs::create_dir_all(&options.dest).map_err(|error| format!("{}: {error}", options.dest.display()))?;
	let files = [(CURVES_FILE, &curve_file), (CATALOG_FILE, &catalog_file), (SHAPES_FILE, &shapes_file), (TARGETS_FILE, &targets_file)];
	for (name, bytes) in files {
		fs::write(options.dest.join(name), bytes).map_err(|error| format!("{name}: {error}"))?;
	}
	let megabytes = |bytes: usize| bytes as f64 / 1e6;
	eprintln!(
		"wrote {} curves: {:.2} MB ({:.0} B each), catalog {:.2} MB ({:.2} MB as JSON), shapes {:.2} MB, {} target curves {:.2} MB, in {:.1}s",
		quantized.len(),
		megabytes(curve_file.len()),
		curve_file.len() as f64 / quantized.len() as f64,
		megabytes(catalog_file.len()),
		megabytes(catalog_json.len()),
		megabytes(shapes_file.len()),
		target_curves.curves.len(),
		megabytes(targets_file.len()),
		started.elapsed().as_secs_f64()
	);
	if let Some(path) = &options.review {
		fs::write(path, grouping::review(&grouped)).map_err(|error| format!("{}: {error}", path.display()))?;
		eprintln!("wrote naming review to {}", path.display());
	}
	Ok(())
}

/// A spread or population, which ships as a target so its curves load with the targets.
fn model_target(name: String, kind: TargetKind, category: Category, credit: String, first_curve: u32) -> Target {
	Target {
		name,
		kind,
		category,
		credit,
		url: String::new(),
		first_curve,
		df: None,
		df_source: TargetDf::Compensated,
		guess_sureness: 0,
		sites: 1,
		dev_only: false,
		rig: None,
		rank: None,
	}
}

fn sd_report(sd_db: &[f32]) -> String {
	let report: Vec<String> = SPREAD_REPORT_HZ.iter().map(|&hz| format!("{hz} Hz {:.1}", sd_db[eq_db::grid::index_below(hz)])).collect();
	format!("SD in dB: {}", report.join(", "))
}

fn main() -> ExitCode {
	match run() {
		Ok(()) => ExitCode::SUCCESS,
		Err(message) => {
			eprintln!("eq-db-pack: {message}");
			ExitCode::FAILURE
		}
	}
}

fn span_text(span: Option<(f64, f64)>) -> String {
	span.map_or("undated".into(), |(first, last)| measured_at::describe_span(first, last))
}

/// Which stated DFs the guesser learned from and which it didn't, and why.
/// Brand spellings that moved onto another, leaving out changes of letter case alone, and
/// line words put back on models.
fn print_name_changes(changes: &brand_names::Changes) {
	let moved: Vec<&(String, String)> = changes.brands.iter().filter(|(from, to)| naming::compact(from) != naming::compact(to)).collect();
	eprintln!("{} brand spellings moved onto another, besides letter case:", moved.len());
	for (from, to) in moved {
		eprintln!("  {from} -> {to}");
	}
	eprintln!("{} line words put back on models that dropped them:", changes.line_words.len());
	for (brand, line, models) in &changes.line_words {
		eprintln!("  {brand}: {line} on {models}");
	}
}

/// How each model's kind was settled, and every model whose sites disagree, for review.
fn print_kind_votes(grouped: &grouping::Grouped) {
	let votes = &grouped.kind_votes;
	let mut tally: BTreeMap<&str, usize> = BTreeMap::new();
	for model in &votes.models {
		let how = match model.settled {
			kinds::Settled::Corrected => "corrected by hand",
			kinds::Settled::Seeded => "in the checked seed",
			kinds::Settled::Agreed { sites: 1 } => "filed by one site",
			kinds::Settled::Agreed { .. } => "agreed on by several sites",
			kinds::Settled::Outvoted { .. } => "outvoted a disagreeing site",
			kinds::Settled::Tied { .. } => "tied between sites",
			kinds::Settled::Unlabeled => "filed by no site",
		};
		*tally.entry(how).or_default() += 1;
	}
	eprintln!("Kinds of {} models: {tally:?}", votes.models.len());
	for (index, model) in votes.models.iter().enumerate() {
		if let kinds::Settled::Outvoted { sites, against } | kinds::Settled::Tied { sites: sites @ against } = model.settled {
			eprintln!("  {} ({}): {:?}, {sites} sites to {against}", grouped.family_names[index], grouped.family_keys[index], model.kind);
		}
	}
	let unlabeled: Vec<String> = (0..votes.models.len())
		.filter(|&index| votes.models[index].settled == kinds::Settled::Unlabeled)
		.map(|index| format!("{} ({})", grouped.family_names[index], grouped.family_keys[index]))
		.collect();
	eprintln!("  Filed by no site, so taken for in-ears: {}", unlabeled.join(", "));
	if !votes.unused_corrections.is_empty() {
		eprintln!("  Kind corrections for models the pack never saw: {}", votes.unused_corrections.join(", "));
	}
}

/// Models the kind model leans against, below its sure share, listed most doubtful first.
const KIND_REVIEW_LISTED: usize = 60;
const PERCENT: f64 = 100.0;

/// How the kind model did on seed sites it never saw, which seed labels it doubts, and where it
/// doubts the sites.
fn print_kind_model(grouped: &grouping::Grouped) {
	let check = &grouped.kind_check;
	let name = |model: usize| format!("{} ({})", grouped.family_names[model], grouped.family_keys[model]);
	let Some(report) = &check.report else {
		eprintln!("Kind model: the seed needs both kinds to train");
		return;
	};
	let kinds = kind_model::KINDS.map(|kind| format!("{kind:?}"));
	eprintln!(
		"Kind model: seeded with {:?} models of {kinds:?} ({:?} curves). On sites it never saw it puts {:?}% of models down right ({:?}% of curves). Of {} seed models it was at least {:.0}% sure were in-ears or not, it got {:.1}% right.",
		report.seed_models,
		report.seed_curves,
		report.models_right.map(|share| (share * PERCENT).round()),
		report.curves_right.map(|share| (share * PERCENT).round()),
		report.sure_models,
		kinds::MODEL_SURE_SHARE * 100.0,
		report.sure_right * PERCENT,
	);
	eprintln!("  Seed models it doubts, below {:.0}% for their checked kind:", kind_model::SEED_DOUBT_SHARE * 100.0);
	for &(model, share) in &report.doubted {
		eprintln!("    {}: {:.0}%", name(model), share * 100.0);
	}
	for &model in &check.seed_conflicts {
		eprintln!("  Hand correction disagrees with the seed: {}", name(model));
	}
	eprintln!("  Seed models the sites file as the other kind, {}:", check.sites_against_seed.len());
	for (model, vote) in &check.sites_against_seed {
		eprintln!("    {}: sites say {:?}, {:?}", name(*model), vote.kind, vote.settled);
	}
	print_source_checks(grouped);
	if !check.unused_seed_rules.is_empty() {
		eprintln!("  Seed rules matching no model: {}", check.unused_seed_rules.join(", "));
	}
	eprintln!("  Sure the sites are wrong on {} models, kept for review:", check.sites_doubted.len());
	for doubted in &check.sites_doubted {
		eprintln!("    {}: filed {:?}, looks {:?}, {:.0}% sure", name(doubted.model), doubted.from, doubted.to, doubted.share * 100.0);
	}
	let mut leaning: Vec<(usize, f32)> = (0..grouped.kind_votes.models.len())
		.filter_map(|model| {
			let in_ear_share = kind_model::in_ear_share(&check.kind_shares[model]?);
			let kind = grouped.kind_votes.models[model];
			let own_share = if kind.kind == Category::Iem { in_ear_share } else { 1.0 - in_ear_share };
			(own_share < 0.5 && !matches!(kind.settled, kinds::Settled::Corrected | kinds::Settled::Seeded)).then_some((model, own_share))
		})
		.collect();
	leaning.sort_by(|a, b| a.1.total_cmp(&b.1));
	eprintln!("  {} models the kind model leans against without being sure, for review:", leaning.len());
	for &(model, own_share) in leaning.iter().take(KIND_REVIEW_LISTED) {
		eprintln!("    {} filed {:?}: {:.0}% that", name(model), grouped.kind_votes.models[model].kind, own_share * 100.0);
	}
}

/// Sites with fewer seed models than this aren't listed one by one.
const SOURCE_CHECK_MIN_MODELS: usize = 20;

/// How often the sites and the kind model call seed models right.
fn print_source_checks(grouped: &grouping::Grouped) {
	let check = &grouped.kind_check;
	let mut all_sites = kind_sources::Tally::default();
	check.site_tallies.iter().for_each(|tally| all_sites.merge(tally));
	let line = |tally: &kind_sources::Tally| {
		format!(
			"{} of {} right ({:.1}%): in-ears {} of {}, headphones {} of {}",
			tally.right(),
			tally.total(),
			tally.right() as f64 * PERCENT / tally.total().max(1) as f64,
			tally.in_ears_called_in_ear,
			tally.in_ears,
			tally.headphones_called_headphones,
			tally.headphones
		)
	};
	eprintln!("  Site votes on seed models, every site: {}", line(&all_sites));
	let mut listed: Vec<(usize, &kind_sources::Tally)> = check.site_tallies.iter().enumerate().filter(|(_, tally)| tally.total() >= SOURCE_CHECK_MIN_MODELS).collect();
	listed.sort_by(|a, b| (a.1.right() as f64 / a.1.total() as f64).total_cmp(&(b.1.right() as f64 / b.1.total() as f64)));
	for (site, tally) in listed {
		eprintln!("    {} {}: {}", grouped.catalog.sites[site].name, grouped.site_folders[site], line(tally));
	}
	let Some(report) = &check.report else { return };
	eprintln!("  Kind model held out on seed models, by how sure it was of in-ear:");
	for (bin, counts) in report.calibration.iter().enumerate().filter(|(_, counts)| counts.models > 0) {
		eprintln!(
			"    {:>3}-{:>3}%: {} models, said {:.0}% on average, {:.1}% really in-ears",
			bin * 100 / kind_sources::CALIBRATION_BINS,
			(bin + 1) * 100 / kind_sources::CALIBRATION_BINS,
			counts.models,
			counts.share_sum * PERCENT / counts.models as f64,
			counts.in_ears as f64 * PERCENT / counts.models as f64
		);
	}
}

/// Held-out measurements at least this likely to be the other kind are listed.
const KIND_DOUBT_SHARE: f32 = 0.9;
/// Products named per line of the kind checks.
const KIND_CHECK_EXAMPLES: usize = 6;

/// Where measurements may be filed under the wrong kind of headphone: per site, the held-out
/// measurements the guesser is sure are the other kind, and the headphones taking off an IEM
/// DF, by site and rig.
fn print_kind_checks(grouped: &grouping::Grouped) {
	let catalog = &grouped.catalog;
	let measurements = &catalog.measurements;
	let product_name = |measurement: usize| {
		let product = &catalog.products[measurements.product[measurement] as usize];
		format!("{} {} {}", catalog.brands[product.brand as usize], product.model, product.variant).trim().to_string()
	};
	let category_of = |measurement: usize| catalog.products[measurements.product[measurement] as usize].category;
	let site_name = |site: usize| format!("{} {}", catalog.sites[site].name, grouped.site_folders[site]);
	let examples = |members: &[usize]| {
		let mut names: Vec<String> = members.iter().map(|&member| product_name(member)).collect();
		names.dedup();
		names.into_iter().take(KIND_CHECK_EXAMPLES).collect::<Vec<_>>().join(", ")
	};

	if let Some(training) = &grouped.training {
		let mut per_site: BTreeMap<(usize, Category), (usize, Vec<usize>)> = BTreeMap::new();
		for &(measurement, other_share) in &training.other_kind_shares {
			let entry = per_site.entry((measurements.site[measurement] as usize, category_of(measurement))).or_default();
			entry.0 += 1;
			if other_share >= KIND_DOUBT_SHARE {
				entry.1.push(measurement);
			}
		}
		let doubted: usize = per_site.values().map(|(_, doubts)| doubts.len()).sum();
		eprintln!(
			"Kind checks: {doubted} of {} held-out raw measurements look at least {:.0}% like the other kind of headphone. By site:",
			training.other_kind_shares.len(),
			KIND_DOUBT_SHARE * 100.0
		);
		let mut sites: Vec<_> = per_site.iter().filter(|(_, (_, doubts))| !doubts.is_empty()).collect();
		sites.sort_by_key(|(_, (_, doubts))| std::cmp::Reverse(doubts.len()));
		for (&(site, category), (total, doubts)) in sites {
			eprintln!("  {} filed {category:?}: {} of {total}, like {}", site_name(site), doubts.len(), examples(doubts));
		}
	}

	let mut on_iem_df: BTreeMap<(usize, u8), Vec<usize>> = BTreeMap::new();
	for measurement in 0..measurements.product.len() {
		let stated = matches!(measurements.compensation[measurement], Compensation::Rig | Compensation::StandIn);
		let iem_df = measurements.df[measurement].is_some_and(|df| catalog.diffuse_fields[df as usize].category == Category::Iem);
		if stated && iem_df && category_of(measurement) == Category::Headphones {
			on_iem_df.entry((measurements.site[measurement] as usize, measurements.rig[measurement])).or_default().push(measurement);
		}
	}
	let total: usize = on_iem_df.values().map(Vec::len).sum();
	eprintln!("Headphones taking off an IEM DF by their stated rig: {total}. By site and rig:");
	for ((site, rig), members) in &on_iem_df {
		eprintln!("  {} on {}: {}, like {}", site_name(*site), catalog.rigs[*rig as usize].id, members.len(), examples(members));
	}
}

fn print_label_checks(grouped: &grouping::Grouped) {
	let catalog = &grouped.catalog;
	let df_name = |df: u32| catalog.diffuse_fields[df as usize].name.as_str();
	let output_name = |output: GuessOutput| match output {
		GuessOutput::Measurement { df, category } => format!("{category:?} on the {}", df_name(df)),
		other => format!("{other:?}"),
	};
	let site_name = |site: usize| format!("{} {}", catalog.sites[site].name, grouped.site_folders[site]);
	if let (Some(trust), Some(accuracy)) = (&grouped.trust, grouped.stated_accuracy) {
		let left_out: Vec<&label_trust::Check> = trust.checks.iter().filter(|check| !check.trusted).collect();
		let curves = |checks: &[&label_trust::Check]| checks.iter().map(|check| check.segment.members.len()).sum::<usize>();
		let all: Vec<&label_trust::Check> = trust.checks.iter().collect();
		eprintln!(
			"Stated DFs, checked before the guesser learns from them: networks trained on all of them guess {:.0}% of raw curves right on sites they never saw. {} runs of {} curves, {} runs of {} curves left out, and {} more curves that held out surely look like something else",
			accuracy * 100.0,
			all.len(),
			curves(&all),
			left_out.len(),
			curves(&left_out),
			trust.dissenting
		);
		for check in left_out {
			let segment = &check.segment;
			let fit = check.fit.as_ref().map_or(String::new(), |fit| {
				format!(
					", on {} curves of products other sites measured its DF is {:.2} dB from them and {} {:.2} dB",
					fit.shared_curves,
					fit.own_db,
					df_name(fit.best_df),
					fit.best_db
				)
			});
			eprintln!(
				"  left out {} ({}, {} curves), states {}: held out it looks {} and gives its own DF {:.0}%{fit}",
				site_name(segment.site),
				span_text(segment.span),
				segment.members.len(),
				df_name(segment.stated_df.unwrap_or_default()),
				output_name(check.looks_like),
				check.agreement * 100.0
			);
		}
		let mut changes: BTreeMap<(usize, u32), usize> = BTreeMap::new();
		for &(member, df, _) in &trust.rig_changes {
			*changes.entry((catalog.measurements.site[member] as usize, df)).or_default() += 1;
		}
		for ((site, df), count) in changes {
			eprintln!("  rig change: {count} curves of {} take {} instead of the DF its site states", site_name(site), df_name(df));
		}
	}
	for run in &grouped.split_runs {
		eprintln!(
			"  {} splits by date: {} ({} curves) looks {} at {:.0}%",
			site_name(run.site),
			span_text(run.span),
			run.curves,
			output_name(run.looks_like),
			run.share * 100.0
		);
	}
	eprintln!("{} curves without a sure guess of their own took their run's", grouped.run_fallbacks);
}


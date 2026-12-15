//! Builds the packed measurement database from the scraper's output.
//!
//! cargo run --release -p eq-db-pack -- --scrape scraper/out --dest web/public/db

#[macro_use]
mod report;

mod brand_names;
mod compensation;
mod curve_math;
mod curve_problems;
mod derive;
mod df_guessing;
mod df_training;
mod diffuse_fields;
mod grouping;
mod identify;
mod input;
mod kind_curves;
mod kind_report;
mod kind_seed;
mod kind_settling;
mod kind_sources;
mod kinds;
mod label_trust;
mod matching;
mod measured_at;
mod model_variants;
mod naming;
mod network_cache;
mod network_fit;
mod population;
mod product_check;
mod review;
mod rig_conversion;
mod segments;
mod site_rigs;
mod site_targets;
mod spread;
mod switch_settings;
mod target_registry;
mod targets;
mod variants;

use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use eq_db::blob::{self, BlobLayout};
use eq_db::codec;
use eq_db::grid::GRID_POINTS;
use eq_db::similar;
use rayon::prelude::*;

use eq_db::catalog::{Category, Compensation, RigConversion, Target, TargetDf, TargetKind, SECONDS_PER_DAY};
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
	/// Rigs looked up for sites that don't state one.
	site_rigs: PathBuf,
	review: Option<PathBuf>,
	targets: PathBuf,
	/// Well-known targets with their rigs, listed by hand.
	registry: PathBuf,
	include_dev_only: bool,
	/// Fitted networks from earlier runs. None fits every one fresh.
	network_cache: Option<PathBuf>,
	/// Where every detail of the run goes. None keeps only the summary.
	report: Option<PathBuf>,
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
		site_rigs: PathBuf::from("crates/eq-db-pack/site_rigs.json"),
		review: None,
		targets: PathBuf::from("crates/eq-db-pack/targets.json"),
		registry: PathBuf::from("crates/eq-db-pack/target_registry.json"),
		include_dev_only: false,
		network_cache: Some(PathBuf::from("target/network-cache")),
		report: Some(PathBuf::from("target/pack-report.txt")),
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
			"--site-rigs" => options.site_rigs = value()?.into(),
			"--review" => options.review = Some(value()?.into()),
			"--targets" => options.targets = value()?.into(),
			"--registry" => options.registry = value()?.into(),
			// For the dev server: targets like the Headphones.com bounds, which can't ship yet.
			"--include-dev-only" => options.include_dev_only = true,
			"--network-cache" => options.network_cache = Some(value()?.into()),
			"--no-network-cache" => options.network_cache = None,
			"--report" => options.report = Some(value()?.into()),
			"--no-report" => options.report = None,
			other => return Err(format!("unknown flag {other}")),
		}
	}
	Ok(options)
}

fn compress(bytes: &[u8]) -> Vec<u8> {
	zstd::bulk::compress(bytes, ZSTD_LEVEL).expect("zstd compresses in memory")
}

fn compress_blocks(blocks: Vec<Vec<u8>>) -> Vec<Vec<u8>> {
	blocks.par_iter().map(|block| compress(block)).collect()
}

fn run() -> Result<(), String> {
	let options = options()?;
	if let Some(folder) = &options.network_cache {
		network_cache::use_folder(folder.clone());
	}
	if let Some(path) = &options.report {
		report::write_to(path)?;
	}
	let started = Instant::now();
	let scrape = Scrape::new(&options.scrape);
	let mut records = scrape.records()?;
	let looked_up = site_rigs::SiteRigs::load(&options.site_rigs)?.apply(&mut records);
	let sites = scrape.sites()?;
	let targets = scrape.targets()?;
	summary!("read {} records, {} sites, {} site targets", records.len(), sites.len(), targets.len());
	detail!("  {looked_up} records take a rig looked up for their site");

	let curves: Vec<[Option<Vec<f32>>; 3]> = records
		.par_iter()
		.map(|record| {
			let channel =
				|name: &str| record.channels.contains_key(name).then(|| scrape.curve(record, name)).flatten().map(|curve| curve.values);
			[channel("L"), channel("R"), channel("avg")]
		})
		.collect();
	let unreadable = curves.iter().filter(|pair| pair.iter().all(Option::is_none)).count();
	summary!("resampled curves in {:.1}s, {unreadable} measurements had no readable curve", started.elapsed().as_secs_f64());

	let aliases = match &options.aliases {
		Some(path) if path.exists() => identify::Aliases::load(path)?,
		_ => identify::Aliases::default(),
	};
	let site_target_curves: Vec<Option<Vec<f32>>> =
		targets.par_iter().map(|record| scrape.target(record).map(|curve| curve.values)).collect();
	let kind_corrections = kinds::Corrections::load(&options.kinds)?;
	let kind_seed = kind_seed::Seed::load(&options.kind_seed)?;
	let hand_kept = grouping::HandKept { aliases, kind_corrections, kind_seed };
	let mut grouped = grouping::group(&records, &curves, &sites, &hand_kept, &targets, &site_target_curves);
	let mut target_curves = TargetCurves::default();
	let listed = targets::load(&options.targets, Path::new("."), options.include_dev_only, &mut target_curves)?;
	let registry = target_registry::load(&options.registry, &grouped.catalog)?;
	let from_sites = site_targets::collect(&targets, &site_target_curves, &grouped, &registry, &mut target_curves);
	summary!("{} well-known targets from {} copies", registry.entries.len() - from_sites.unmatched.len(), from_sites.copies_listed);
	if !from_sites.unmatched.is_empty() {
		detail!("  No site carries: {}", from_sites.unmatched.join(", "));
	}
	summary!(
		"{} listed targets ({} dev-only left out), {} site targets after merging {} copies",
		listed.targets.len(),
		listed.left_out,
		from_sites.targets.len(),
		from_sites.copies_merged
	);
	let count = |source: TargetDf| from_sites.targets.iter().filter(|target| target.df_source == source).count();
	detail!(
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
			detail!(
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
			detail!(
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
	detail!(
		"{} measurements take off the DF on the list for the rig their site states, and {} the stand-in for a rig without one",
		count(Compensation::Rig),
		count(Compensation::StandIn)
	);
	report::print_checks(&grouped);
	if let Some(training) = grouped.training.take() {
		report::print_training(&grouped, &training);
		grouped.catalog.df_guesser = Some(training.guesser);
	}
	let field_count = grouped.catalog.diffuse_fields.len();
	let new_df_index = diffuse_fields::drop_unused(&mut grouped.catalog, &mut grouped.diffuse_field_curves);
	let taken_off = grouped.catalog.diffuse_fields.iter().filter(|field| field.measurements > 0).count();
	summary!("{} of {field_count} DFs kept, {taken_off} of them taken off by measurements", grouped.catalog.diffuse_fields.len());
	detail!("Measurements per DF:");
	for (field, curve) in grouped.catalog.diffuse_fields.iter_mut().zip(&grouped.diffuse_field_curves) {
		field.curve = target_curves.push(curve.clone());
		detail!("  {}: {}", field.name, field.measurements);
	}
	for conversion in &grouped.conversions {
		let (Some(from), Some(to)) = (new_df_index[conversion.from as usize], new_df_index[conversion.to as usize]) else { continue };
		let name = |df: u32| grouped.catalog.diffuse_fields[df as usize].name.clone();
		let report: Vec<String> =
			SPREAD_REPORT_HZ.iter().map(|&hz| format!("{hz} Hz {:+.1}", conversion.gain[eq_db::grid::index_below(hz)])).collect();
		let basis = if conversion.products == 0 { "the same rig".to_string() } else { format!("{} products", conversion.products) };
		detail!("{:?} {} to {} from {basis}, in dB: {}", conversion.category, name(from), name(to), report.join(", "));
		for fit in &conversion.fits {
			let (Some(fit_from), Some(fit_to)) = (new_df_index[fit.from as usize], new_df_index[fit.to as usize]) else { continue };
			detail!(
				"  with {} and {} off, products stay {:.2} dB RMS apart below 6 kHz and {:.2} from 6 to 12 kHz",
				name(fit_from),
				name(fit_to),
				fit.below_6k,
				fit.from_6k_to_12k
			);
		}
		let curve = target_curves.push(conversion.gain.clone());
		grouped.catalog.rig_conversions.push(RigConversion {
			category: conversion.category,
			from,
			to,
			curve,
			products: conversion.products,
		});
	}
	summary!(
		"{} measurements in {} products ({} models), {} copies of other sources dropped",
		grouped.catalog.measurement_count(),
		grouped.catalog.products.len(),
		grouped.family_count,
		grouped.dropped_copies
	);
	for (measurer, count) in &grouped.superseded_copies {
		detail!("  {count} copies of {measurer} gave way to their own site's measurement on the same rig");
	}
	for (measurer, count) in &grouped.reposted_copies {
		detail!("  {count} of {measurer}'s curves were the same take another site posted");
	}

	let quantized: Vec<Vec<i16>> = grouped.curves.iter().map(|curve| codec::quantize(curve, options.step)).collect();
	let layout = BlobLayout { points: GRID_POINTS, step: options.step, curves_per_block: options.curves_per_block };
	let curve_file = blob::write(&quantized, &layout, compress_blocks).map_err(|error| error.0)?;
	let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|since| since.as_secs()).unwrap_or_default();
	grouped.catalog.updated = now;
	let today = (now / SECONDS_PER_DAY) as u32;
	let new_today = grouped.catalog.measurements.added.iter().filter(|&&day| day == today).count();
	summary!("{new_today} measurements first fetched today");
	let catalog_json = serde_json::to_vec(&grouped.catalog).map_err(|error| error.to_string())?;
	let catalog_file = compress(&catalog_json);
	let shapes_file = compress(&similar::write(&grouped.shapes));
	let target_layout = BlobLayout { points: GRID_POINTS, step: TARGET_STEP_DB, curves_per_block: TARGETS_PER_BLOCK };
	let quantized_targets: Vec<Vec<i16>> = target_curves.curves.iter().map(|curve| codec::quantize(curve, TARGET_STEP_DB)).collect();
	let targets_file = blob::write(&quantized_targets, &target_layout, compress_blocks).map_err(|error| error.0)?;

	fs::create_dir_all(&options.dest).map_err(|error| format!("{}: {error}", options.dest.display()))?;
	let files = [(CURVES_FILE, &curve_file), (CATALOG_FILE, &catalog_file), (SHAPES_FILE, &shapes_file), (TARGETS_FILE, &targets_file)];
	for (name, bytes) in files {
		fs::write(options.dest.join(name), bytes).map_err(|error| format!("{name}: {error}"))?;
	}
	let megabytes = |bytes: usize| bytes as f64 / 1e6;
	summary!(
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
		fs::write(path, review::review(&grouped)).map_err(|error| format!("{}: {error}", path.display()))?;
		summary!("wrote naming review to {}", path.display());
	}
	report::finish();
	if let Some(path) = &options.report {
		eprintln!("every detail is in {}", path.display());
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

//! What the pack says about a run. A few lines go to the terminal with `summary!`. Everything
//! else goes with `detail!` to the report file, when there is one.

use std::collections::BTreeMap;
use std::fmt::Arguments;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::sync::Mutex;

use eq_db::catalog::{Category, Compensation};
use eq_db::df_guess::GuessOutput;

use crate::df_training::{self, Training};
use crate::grouping::Grouped;
use crate::{brand_names, kind_report, kinds, label_trust, measured_at, naming};

static FILE: Mutex<Option<BufWriter<File>>> = Mutex::new(None);

/// Sends `detail!` lines to this file from now on.
pub fn write_to(path: &Path) -> Result<(), String> {
	if let Some(folder) = path.parent() {
		std::fs::create_dir_all(folder).map_err(|error| format!("{}: {error}", folder.display()))?;
	}
	let file = File::create(path).map_err(|error| format!("{}: {error}", path.display()))?;
	*FILE.lock().expect("report lock") = Some(BufWriter::new(file));
	Ok(())
}

pub fn line(text: Arguments) {
	if let Some(file) = FILE.lock().expect("report lock").as_mut() {
		let _ = writeln!(file, "{text}");
	}
}

pub fn finish() {
	if let Some(file) = FILE.lock().expect("report lock").as_mut() {
		let _ = file.flush();
	}
}

/// A line for the report file only.
#[macro_export]
macro_rules! detail {
	($($argument:tt)*) => { $crate::report::line(format_args!($($argument)*)) };
}

/// A line for the terminal and the report file.
#[macro_export]
macro_rules! summary {
	($($argument:tt)*) => {{
		eprintln!($($argument)*);
		$crate::report::line(format_args!($($argument)*));
	}};
}

/// Every check on names, kinds and stated DFs.
pub fn print_checks(grouped: &Grouped) {
	print_label_checks(grouped);
	print_kind_checks(grouped);
	print_name_changes(&grouped.name_changes);
	print_kind_votes(grouped);
	kind_report::print_kind_check(grouped);
	kind_report::print_guesser_kinds(grouped);
	print_curve_problems(grouped);
}

/// What the guesser learned and how it does on sites it never saw.
pub fn print_training(grouped: &Grouped, training: &Training) {
	let df_count = training.guesser.outputs.iter().filter(|output| matches!(output, GuessOutput::Measurement { .. })).count();
	summary!(
		"Curve guesser: {df_count} kinds of raw measurement from {} examples, real and made up, {} of them real targets. On held-out sites it guesses {:.0}% of raw measurements right among their kind's DFs and {:.0}% among every DF, against {:.0}% for always the commonest.",
		training.examples,
		training.real_targets,
		training.held_out_accuracy * 100.0,
		training.kind_blind_accuracy * 100.0,
		training.commonest_accuracy * 100.0
	);
	detail!(
		"  It puts {:.0}% of raw measurements and {:.0}% of raw targets down as the right kind of headphone. It calls {:.0}% of real targets a target and gives {:.0}% of raw ones the right DF",
		training.measurement_kind_right * 100.0,
		training.target_kind_right * 100.0,
		training.targets_found * 100.0,
		training.target_dfs_right * 100.0
	);
	detail!(
		"  It calls {:.0}% of made-up compensated measurements, {:.0}% of made-up compensated targets and {:.0}% of made-up unknowns that, and {:.1}% of real raw measurements something else, {:.1}% when it can call them a target",
		training.compensated_measurements_found * 100.0,
		training.compensated_targets_found * 100.0,
		training.unknowns_found * 100.0,
		training.false_alarms * 100.0,
		training.kind_blind_false_alarms * 100.0
	);
	for &(category, sureness, caught, wrongly) in &training.kind_prompts {
		detail!(
			"  Asking at {:.0}% sure, uploaded to the other workspace {:.0}% of {category:?} measurements get asked to move, and in their own {:.1}% do when they shouldn't",
			sureness * 100.0,
			caught * 100.0,
			wrongly * 100.0
		);
	}
	for bin in &training.calibration {
		detail!(
			"  {:.0}% to {:.0}% sure: {} raw curves, it says {:.0}% on average and is right {:.0}%, each site counting the same",
			bin.from * 100.0,
			bin.to * 100.0,
			bin.curves,
			bin.said * 100.0,
			bin.right * 100.0
		);
	}
	detail!(
		"  At {:.0}% sure or more it gives a DF to {:.0}% of raw curves and gets {:.0}% of those right, each site counting the same. {} curves got a guessed DF and {} have none",
		df_training::MIN_GUESS_SURENESS * 100.0,
		training.sure_enough * 100.0,
		training.sure_enough_right * 100.0,
		grouped.catalog.measurements.compensation.iter().filter(|&&how| how == Compensation::Guessed).count(),
		grouped.catalog.measurements.df.iter().filter(|df| df.is_none()).count()
	);
	for &(category, df, right, sites) in &training.sites_right {
		detail!("  {category:?} on the {}: {right} of {sites} sites guessed right", grouped.catalog.diffuse_fields[df as usize].name);
	}
	for &(site, own, guess) in &training.sites_missed {
		let entry = &grouped.catalog.sites[site];
		let name = |df: Option<u32>| df.map_or("none", |df| grouped.catalog.diffuse_fields[df as usize].name.as_str());
		detail!("  missed {} {}: takes off {}, guessed {}", entry.name, grouped.site_folders[site], name(Some(own)), name(Some(guess)));
	}
	let output_name = |output: &GuessOutput| match output {
		GuessOutput::Measurement { df, category } => format!("{category:?} on the {}", grouped.catalog.diffuse_fields[*df as usize].name),
		GuessOutput::Target { df, category } => format!("{category:?} target on the {}", grouped.catalog.diffuse_fields[*df as usize].name),
		other => format!("{other:?}"),
	};
	for confusion in &training.confusion {
		detail!("  Held out, what {:?} curves taking off each DF get guessed as, each site counting the same:", confusion.category);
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
			detail!("    {} ({curves} curves): {}", output_name(&training.guesser.outputs[df]), shares.join(", "));
		}
	}
	for &(site, looks) in &grouped.flagged_sites {
		detail!(
			"  {} {} doesn't state its rig and its curves mostly look {looks:?}",
			grouped.catalog.sites[site].name,
			grouped.site_folders[site]
		);
	}
}

fn span_text(span: Option<(f64, f64)>) -> String {
	span.map_or("undated".into(), |(first, last)| measured_at::describe_span(first, last))
}

/// Brand spellings that moved onto another, leaving out changes of letter case alone, and
/// line words put back on models.
fn print_name_changes(changes: &brand_names::Changes) {
	let moved: Vec<&(String, String)> = changes.brands.iter().filter(|(from, to)| naming::compact(from) != naming::compact(to)).collect();
	detail!("{} brand spellings moved onto another, besides letter case:", moved.len());
	for (from, to) in moved {
		detail!("  {from} -> {to}");
	}
	detail!("{} line words put back on models that dropped them:", changes.line_words.len());
	for (brand, line, models) in &changes.line_words {
		detail!("  {brand}: {line} on {models}");
	}
}

/// How each model's kind was settled, and every model whose sites disagree, for review.
fn print_kind_votes(grouped: &Grouped) {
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
	summary!("Kinds of {} models: {tally:?}", votes.models.len());
	for (index, model) in votes.models.iter().enumerate() {
		if let kinds::Settled::Outvoted { sites, against } | kinds::Settled::Tied { sites: sites @ against } = model.settled {
			detail!("  {} ({}): {:?}, {sites} sites to {against}", grouped.family_names[index], grouped.family_keys[index], model.kind);
		}
	}
	let unlabeled: Vec<String> = (0..votes.models.len())
		.filter(|&index| votes.models[index].settled == kinds::Settled::Unlabeled)
		.map(|index| format!("{} ({})", grouped.family_names[index], grouped.family_keys[index]))
		.collect();
	detail!("  Filed by no site, so taken for in-ears: {}", unlabeled.join(", "));
	if !votes.unused_corrections.is_empty() {
		detail!("  Kind corrections for models the pack never saw: {}", votes.unused_corrections.join(", "));
	}
}

/// Held-out measurements at least this likely to be the other kind are listed.
const KIND_DOUBT_SHARE: f32 = 0.9;
/// Products named per line of the kind checks.
const KIND_CHECK_EXAMPLES: usize = 6;

/// Where measurements may be filed under the wrong kind of headphone: per site, the held-out
/// measurements the guesser is sure are the other kind, and the headphones taking off an IEM
/// DF, by site and rig.
fn print_kind_checks(grouped: &Grouped) {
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
		detail!(
			"Kind checks: {doubted} of {} held-out raw measurements look at least {:.0}% like the other kind of headphone. By site:",
			training.other_kind_shares.len(),
			KIND_DOUBT_SHARE * 100.0
		);
		let mut sites: Vec<_> = per_site.iter().filter(|(_, (_, doubts))| !doubts.is_empty()).collect();
		sites.sort_by_key(|(_, (_, doubts))| std::cmp::Reverse(doubts.len()));
		for (&(site, category), (total, doubts)) in sites {
			detail!("  {} filed {category:?}: {} of {total}, like {}", site_name(site), doubts.len(), examples(doubts));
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
	detail!("Headphones taking off an IEM DF by their stated rig: {total}. By site and rig:");
	for ((site, rig), members) in &on_iem_df {
		detail!("  {} on {}: {}, like {}", site_name(*site), catalog.rigs[*rig as usize].id, members.len(), examples(members));
	}
}

/// Measurements far from other people's of the same product, left out of its average, and the
/// most per site, since many from one site points at the site rather than the curves.
fn print_curve_problems(grouped: &Grouped) {
	let catalog = &grouped.catalog;
	let measurements = &catalog.measurements;
	let mut by_reason: BTreeMap<String, usize> = BTreeMap::new();
	let mut by_site: BTreeMap<&str, usize> = BTreeMap::new();
	for (measurement, problem) in measurements.problem.iter().enumerate() {
		let Some(problem) = problem else { continue };
		let category = catalog.products[measurements.product[measurement] as usize].category;
		*by_reason.entry(format!("{category:?} {problem:?}")).or_default() += 1;
		*by_site.entry(catalog.sites[measurements.site[measurement] as usize].name.as_str()).or_default() += 1;
	}
	let total: usize = by_reason.values().sum();
	let reasons: Vec<String> = by_reason.iter().map(|(reason, count)| format!("{count} {reason}")).collect();
	summary!("Curves far from other people's of the same product, left out of its average: {total}, {}", reasons.join(", "));
	let mut sites: Vec<(&str, usize)> = by_site.into_iter().collect();
	sites.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
	for (site, count) in sites.iter().take(SITES_WITH_MOST_PROBLEMS) {
		detail!("  {count} from {site}");
	}
}

const SITES_WITH_MOST_PROBLEMS: usize = 5;

fn print_label_checks(grouped: &Grouped) {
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
		summary!(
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
			detail!(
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
		for &(member, df, _) in &trust.unverified {
			*changes.entry((catalog.measurements.site[member] as usize, df)).or_default() += 1;
		}
		for ((site, df), count) in changes {
			detail!("  unverified: {count} curves of {} take {} as a guess", site_name(site), df_name(df));
		}
	}
	for run in &grouped.split_runs {
		detail!(
			"  {} splits by date: {} ({} curves) looks {} at {:.0}%",
			site_name(run.site),
			span_text(run.span),
			run.curves,
			output_name(run.looks_like),
			run.share * 100.0
		);
	}
	summary!("{} curves changed guess with their run's mix of rigs as the prior", grouped.changed_by_run);
}

//! Regression fixtures from the prototype (`fixtures/*.json`). Each solve has to match or beat
//! the prototype's cost, land inside the bounds or tolerance, and produce an EQ of the same shape.

use eq_cli::job::{load_curve, Job};
use eq_core::filter::FilterType;
use eq_core::profile::ValueRange;
use eq_core::solver::{self, Report, Solution, Stage, TypeLimits, Volume};
use serde::Deserialize;
use std::ops::ControlFlow;
use std::path::{Path, PathBuf};

/// A solve may cost at most this much more than the prototype's.
const MAX_COST_RATIO: f64 = 1.03;
const OUTSIDE_BEFORE_TOLERANCE_PERCENT: f64 = 1.5;
const ERROR_SD_BEFORE_TOLERANCE_DB: f64 = 0.05;
/// SD of (our EQ - prototype EQ) over 50 Hz to 10 kHz. The level can differ, the shape shouldn't.
const MAX_EQ_SHAPE_DIFFERENCE_DB: f64 = 0.5;
const EQ_COMPARE_RANGE_HZ: (f64, f64) = (50.0, 10000.0);

#[derive(Deserialize)]
struct Fixture {
	expected: Expected,
}

#[derive(Deserialize)]
struct Expected {
	prototype_cost: Option<f64>,
	outside_before_percent: f64,
	outside_after_max_percent: f64,
	error_sd_before_db: Option<f64>,
	error_sd_after_max_db: Option<f64>,
	prototype_curves: Option<PathBuf>,
	/// Max pointwise EQ difference, for presets where the EQ should match exactly.
	max_eq_difference_db: Option<f64>,
}

/// Equalizer APO with a low shelf, 8 peaks and a high shelf in fixed slots. A test layout,
/// since the app's Equalizer APO lets any slot be a shelf.
const SHELVES_PROFILE: &str = "apo_shelves_profile.json";

fn fixtures_dir() -> PathBuf {
	Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures")
}

fn load(name: &str) -> (Job, Expected) {
	let path = fixtures_dir().join(format!("{name}.json"));
	let job = Job::load(&path).unwrap();
	let fixture: Fixture = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
	(job, fixture.expected)
}

/// The prototype's summed EQ, resampled onto our grid.
fn prototype_eq(path: &Path, frequencies: &[f64]) -> Vec<f64> {
	let text = std::fs::read_to_string(path).unwrap();
	let mut lines = text.lines();
	let header: Vec<&str> = lines.next().unwrap().split(',').collect();
	let column = header.iter().position(|h| *h == "eq").expect("an eq column");
	let rows: Vec<(f64, f64)> = lines
		.map(|line| {
			let fields: Vec<f64> = line.split(',').map(|v| v.parse().unwrap()).collect();
			(fields[0], fields[column])
		})
		.collect();
	let (f, eq): (Vec<f64>, Vec<f64>) = rows.into_iter().unzip();
	eq_core::grid::interp_log(frequencies, &f, &eq)
}

fn eq_shape_difference(report: &Report, prototype: &[f64]) -> f64 {
	let differences: Vec<f64> = (0..report.frequencies.len())
		.filter(|&i| (EQ_COMPARE_RANGE_HZ.0..=EQ_COMPARE_RANGE_HZ.1).contains(&report.frequencies[i]))
		.map(|i| report.eq[i] - prototype[i])
		.collect();
	let mean = differences.iter().sum::<f64>() / differences.len() as f64;
	(differences.iter().map(|d| (d - mean).powi(2)).sum::<f64>() / differences.len() as f64).sqrt()
}

fn check_report(name: &str, report: &Report, expected: &Expected) {
	let (before, after) = (&report.before_stats, &report.after_stats);
	println!(
		"{name}: outside {:.1}% -> {:.1}%, error SD {:.2} -> {:.2} dB",
		before.outside_percent, after.outside_percent, before.error_sd_db, after.error_sd_db
	);
	assert!(
		(before.outside_percent - expected.outside_before_percent).abs() <= OUTSIDE_BEFORE_TOLERANCE_PERCENT,
		"{name}: outside before {:.1}%",
		before.outside_percent
	);
	assert!(after.outside_percent <= expected.outside_after_max_percent, "{name}: outside after {:.1}%", after.outside_percent);
	if let Some(sd) = expected.error_sd_before_db {
		assert!((before.error_sd_db - sd).abs() <= ERROR_SD_BEFORE_TOLERANCE_DB, "{name}: error SD before {:.3}", before.error_sd_db);
	}
	if let Some(max_sd) = expected.error_sd_after_max_db {
		assert!(after.error_sd_db <= max_sd, "{name}: error SD after {:.3}", after.error_sd_db);
	}
}

/// Every filter sits inside its slot's limits and on the slot's grid.
fn check_profile_limits(name: &str, job: &Job, solution: &Solution) {
	let request = job.request().unwrap();
	let slots = request.profile.slots();
	assert_eq!(solution.filters.len(), slots.len(), "{name}: filter count");
	let on_grid = |range: &ValueRange, value: f64| match range {
		ValueRange::Continuous { min, max } => value >= min - 1e-9 && value <= max + 1e-9,
		_ => (range.snap(value) - value).abs() < 1e-9,
	};
	// Uniform profiles come back sorted by frequency, so compare against any slot.
	for filter in &solution.filters {
		let fits = slots.iter().any(|slot| {
			on_grid(&slot.fc, filter.frequency)
				&& on_grid(&slot.gain, filter.gain)
				&& on_grid(&slot.q, filter.q)
				&& filter.filter_type == slot.slot_type.into()
		});
		assert!(fits, "{name}: {filter:?} breaks the profile");
	}
}

fn run_solve_fixture(name: &str) {
	let (job, expected) = load(name);
	let solution = solver::solve(&job.request().unwrap()).unwrap();
	let prototype_cost = expected.prototype_cost.unwrap();
	println!("{name}: cost {:.5} (prototype {prototype_cost})", solution.cost);
	assert!(solution.cost <= prototype_cost * MAX_COST_RATIO, "{name}: cost {:.5} vs prototype {prototype_cost}", solution.cost);
	check_report(name, &solution.report, &expected);
	check_profile_limits(name, &job, &solution);
	if let Some(path) = &expected.prototype_curves {
		let difference = eq_shape_difference(&solution.report, &prototype_eq(&fixtures_dir().join(path), &solution.report.frequencies));
		println!("{name}: EQ shape differs from the prototype by {difference:.2} dB SD");
		assert!(difference <= MAX_EQ_SHAPE_DIFFERENCE_DB, "{name}: EQ shape differs by {difference:.2} dB");
	}
}

#[test]
fn logitech_bounds() {
	run_solve_fixture("logitech_bounds");
}

#[test]
fn nothing_ear3_iem_bounds() {
	run_solve_fixture("nothing_ear3_iem_bounds");
}

#[test]
fn logitech_to_ft1() {
	run_solve_fixture("logitech_to_ft1");
}

#[test]
fn ft1_oratory1990_preset() {
	let (job, expected) = load("ft1_oratory1990");
	let preset = job.load_preset().unwrap().unwrap();
	let report = solver::evaluate(&job.request().unwrap(), &preset).unwrap();
	check_report("ft1_oratory1990", &report, &expected);
	let prototype = prototype_eq(&fixtures_dir().join(expected.prototype_curves.unwrap()), &report.frequencies);
	let worst = report.eq.iter().zip(&prototype).map(|(a, b)| (a - b).abs()).fold(0.0, f64::max);
	println!("ft1_oratory1990: EQ within {worst:.4} dB of the prototype");
	assert!(worst <= expected.max_eq_difference_db.unwrap(), "EQ differs by {worst:.4} dB");
}

#[test]
fn same_answer_on_one_thread_or_many() {
	let (job, _) = load("nothing_ear3_iem_bounds");
	let request = job.request().unwrap();
	let one_thread = rayon::ThreadPoolBuilder::new().num_threads(1).build().unwrap();
	let single = one_thread.install(|| solver::solve(&request).unwrap());
	let many = solver::solve(&request).unwrap();
	assert_eq!(single.filters, many.filters);
	assert_eq!(single.cost, many.cost);
}

#[test]
fn progress_runs_through_the_stages_in_order() {
	let (job, _) = load("logitech_bounds");
	let mut stages = Vec::new();
	let mut last = None;
	let solution = solver::solve_watched(&job.request().unwrap(), |progress| {
		if stages.last() != Some(&progress.stage) {
			stages.push(progress.stage);
		}
		last = Some(progress.clone());
		ControlFlow::Continue(())
	})
	.unwrap();
	println!("stages: {stages:?}");
	assert_eq!(stages.first(), Some(&Stage::Pursuit));
	assert_eq!(stages.last(), Some(&Stage::Done));
	assert!(stages.contains(&Stage::Fit));
	let last = last.unwrap();
	assert_eq!(last.cost, solution.cost);
	assert_eq!(last.filters, solution.filters);
}

#[test]
fn stopping_early_still_gives_a_valid_preset() {
	let (job, _) = load("nothing_ear3_iem_bounds");
	let mut steps = 0;
	let solution = solver::solve_watched(&job.request().unwrap(), |progress| {
		steps += 1;
		if progress.stage == Stage::Fit {
			ControlFlow::Break(())
		} else {
			ControlFlow::Continue(())
		}
	})
	.unwrap();
	println!("stopped after {steps} reports, cost {:.5}", solution.cost);
	check_profile_limits("stopped early", &job, &solution);
	assert!(solution.cost.is_finite());
}

#[test]
fn a_different_seed_still_solves() {
	let (job, expected) = load("nothing_ear3_iem_bounds");
	let mut request = job.request().unwrap();
	request.options.seed = 7;
	let solution = solver::solve(&request).unwrap();
	println!("seed 7: cost {:.5}", solution.cost);
	assert!(solution.cost <= expected.prototype_cost.unwrap() * MAX_COST_RATIO);
}

#[test]
fn shelves_solve_and_stay_in_their_slots() {
	let (mut job, _) = load("logitech_bounds");
	job.profile = fixtures_dir().join(SHELVES_PROFILE).to_string_lossy().into_owned();
	let solution = solver::solve(&job.request().unwrap()).unwrap();
	println!("shelves: cost {:.5}, outside {:.1}%", solution.cost, solution.report.after_stats.outside_percent);
	assert!(solution.report.after_stats.outside_percent <= 1.0);
	check_profile_limits("shelves", &job, &solution);
	// With a preamp the preset has to leave headroom for its biggest boost.
	assert!((solution.preamp + solution.report.max_eq_db.max(0.0)).abs() < 1e-9);
}

#[test]
fn zero_mean_holds_loudness_and_fit_cap_ignores_the_treble() {
	let (job, _) = load("logitech_bounds");
	let mut request = job.request().unwrap();
	request.options.volume = Volume::KeepVolume;
	request.options.fit_range = (20.0, 10000.0);
	let solution = solver::solve(&request).unwrap();
	println!("zero mean: ERB mean {:+.3} dB, cost {:.5}", solution.report.eq_erb_mean_db, solution.cost);
	assert!(solution.report.eq_erb_mean_db.abs() < 0.1);
	assert!(solution.report.after_stats.outside_percent <= 1.0);
}

#[test]
fn keep_shape_changes_less_than_centering() {
	let (job, _) = load("logitech_bounds");
	let centered = solver::solve(&job.request().unwrap()).unwrap();
	let mut request = job.request().unwrap();
	let eq_core::Goal::BoundsCenter { upper, lower } = request.goal.clone() else { panic!() };
	request.goal = eq_core::Goal::KeepShape { upper, lower };
	let kept = solver::solve(&request).unwrap();
	let size = |s: &Solution| (s.report.eq.iter().map(|v| v * v).sum::<f64>() / s.report.eq.len() as f64).sqrt();
	println!("rms EQ: centered {:.2} dB, keep shape {:.2} dB", size(&centered), size(&kept));
	assert!(kept.report.after_stats.outside_percent <= 2.0);
	assert!(size(&kept) < size(&centered));
}

#[test]
fn left_and_right_average_matches_the_prototype_file() {
	let data = fixtures_dir().join("data");
	let left = load_curve(&data.join("Nothing Ear (3) L.txt")).unwrap();
	let right = load_curve(&data.join("Nothing Ear (3) R.txt")).unwrap();
	let average = eq_core::curve_math::average(&[&left, &right], eq_core::smoothing::Averaging::Db);
	let reference = load_curve(&data.join("nothing_ear3_LR_average.txt")).unwrap();
	for (frequency, value) in reference.frequencies.iter().zip(&reference.values) {
		assert!((average.value_at(*frequency) - value).abs() < 0.01, "{frequency} Hz");
	}
}

#[test]
fn a_graphic_eq_export_scores_like_the_parametric_preset() {
	use eq_core::parse::preset::{parse_preset, to_graphic_eq, ParsedPreset};
	let (job, _) = load("nothing_ear3_iem_bounds");
	let request = job.request().unwrap();
	let solution = solver::solve(&request).unwrap();
	let parametric = solver::evaluate(&request, &ParsedPreset::Parametric(solution.preset())).unwrap();
	let graphic_text = to_graphic_eq(&solution.preset(), request.profile.sample_rate);
	let graphic = parse_preset(&graphic_text).unwrap();
	assert!(matches!(graphic, ParsedPreset::Graphic(_)));
	let graphic = solver::evaluate(&request, &graphic).unwrap();
	let (a, b) = (&parametric.after_stats, &graphic.after_stats);
	println!("parametric rms z {:.4}, SD {:.3} dB; graphic rms z {:.4}, SD {:.3} dB", a.rms_z, a.error_sd_db, b.rms_z, b.error_sd_db);
	assert!((a.rms_z - b.rms_z).abs() < 0.02 && (a.error_sd_db - b.error_sd_db).abs() < 0.05);
	assert!(graphic.filters.is_empty());
}

/// Solves the Logitech bounds with `volume`, on a profile with or without a preamp.
fn solve_with_volume(volume: Volume, preamp: bool) -> Solution {
	let (mut job, _) = load("logitech_bounds");
	job.profile = fixtures_dir().join(SHELVES_PROFILE).to_string_lossy().into_owned();
	let mut request = job.request().unwrap();
	request.profile.preamp = preamp;
	request.options.volume = volume;
	let solution = solver::solve(&request).unwrap();
	let report = &solution.report;
	println!(
		"{volume:?}, preamp {preamp}: peak {:+.2}, average {:+.2}, preamp {:+.2}, volume change {:+.2} dB, outside {:.1}%",
		report.max_eq_db, report.eq_erb_mean_db, report.preamp, report.volume_change_db, report.after_stats.outside_percent
	);
	assert!((report.volume_change_db - (report.eq_erb_mean_db + report.preamp)).abs() < 1e-9);
	solution
}

#[test]
fn avoiding_clipping_without_a_preamp_only_cuts() {
	let solution = solve_with_volume(Volume::AvoidClipping, false);
	assert_eq!(solution.preamp, 0.0);
	assert!(solution.filters.iter().all(|filter| filter.gain <= 0.0));
	assert!(solution.report.max_eq_db <= 1e-6);
}

#[test]
fn avoiding_clipping_with_a_preamp_lowers_the_peak_to_0_db() {
	let solution = solve_with_volume(Volume::AvoidClipping, true);
	// Boosts cost nothing extra here, so the EQ should use them and lean on the preamp.
	assert!(solution.report.max_eq_db > 1.0);
	assert!((solution.preamp + solution.report.max_eq_db.max(0.0)).abs() < 1e-9);
}

#[test]
fn keeping_the_volume_with_a_preamp_cancels_the_average() {
	let solution = solve_with_volume(Volume::KeepVolume, true);
	assert!((solution.preamp + solution.report.eq_erb_mean_db).abs() < 1e-9);
	assert!(solution.report.volume_change_db.abs() < 1e-9);
	assert!(solution.report.after_stats.outside_percent <= 1.0);
}

#[test]
fn keeping_the_volume_without_a_preamp_fits_filters_that_average_0_db() {
	let solution = solve_with_volume(Volume::KeepVolume, false);
	assert_eq!(solution.preamp, 0.0);
	assert!(solution.report.volume_change_db.abs() < 0.1);
}

/// Solves the Logitech bounds on plain Equalizer APO with 10 filters, letting the solver pick
/// each type under `limits`. Returns the solution and how many of each type it used.
fn solve_with_free_types(fixture: &str, limits: TypeLimits) -> (Solution, [usize; 3]) {
	let (mut job, _) = load(fixture);
	job.profile = "Equalizer APO".into();
	job.filter_count = Some(10);
	let mut request = job.request().unwrap();
	request.options.free_types = Some(limits);
	let solution = solver::solve(&request).unwrap();
	let used = |filter_type: FilterType| solution.filters.iter().filter(|f| f.filter_type == filter_type && f.gain.abs() >= 0.05).count();
	let counts = [used(FilterType::Peak), used(FilterType::LowShelf), used(FilterType::HighShelf)];
	println!(
		"{fixture} {limits:?}: cost {:.5}, outside {:.1}%, error SD {:.2} dB, {} peaks, {} low shelves, {} high shelves",
		solution.cost,
		solution.report.after_stats.outside_percent,
		solution.report.after_stats.error_sd_db,
		counts[0],
		counts[1],
		counts[2]
	);
	(solution, counts)
}

const ANY_MIX: TypeLimits = TypeLimits { peak: None, low_shelf: None, high_shelf: None };
const ONE_SHELF_EACH: TypeLimits = TypeLimits { peak: None, low_shelf: Some(1), high_shelf: Some(1) };
const PEAKS_ONLY: TypeLimits = TypeLimits { peak: None, low_shelf: Some(0), high_shelf: Some(0) };

#[test]
fn picking_types_stays_inside_the_limits() {
	for fixture in ["logitech_bounds", "logitech_to_ft1"] {
		let (_, any) = solve_with_free_types(fixture, ANY_MIX);
		assert!(any.iter().sum::<usize>() <= 10);
		let (one_each, counts) = solve_with_free_types(fixture, ONE_SHELF_EACH);
		assert!(counts[1] <= 1 && counts[2] <= 1);
		let (peaks_only, counts) = solve_with_free_types(fixture, PEAKS_ONLY);
		assert_eq!(counts[1] + counts[2], 0);
		for solution in [&one_each, &peaks_only] {
			assert_eq!(solution.filters.len(), 10);
		}
	}
}

#[test]
fn picking_types_fits_about_as_well_as_fixed_shelves() {
	let (mut job, _) = load("logitech_bounds");
	job.profile = fixtures_dir().join(SHELVES_PROFILE).to_string_lossy().into_owned();
	let fixed = solver::solve(&job.request().unwrap()).unwrap();
	let (picked, _) = solve_with_free_types("logitech_bounds", ONE_SHELF_EACH);
	println!("fixed shelves cost {:.5}, picked {:.5}", fixed.cost, picked.cost);
	assert!(picked.report.after_stats.outside_percent <= 1.0);
	assert!(picked.cost <= fixed.cost * 1.1);
}

#[test]
fn a_warm_start_over_the_limits_drops_its_extra_shelves() {
	let (with_shelves, counts) = solve_with_free_types("logitech_to_ft1", ANY_MIX);
	assert!(counts[1] + counts[2] > 0, "the warm start should have shelves to drop");
	let (mut job, _) = load("logitech_to_ft1");
	job.profile = "Equalizer APO".into();
	job.filter_count = Some(10);
	let mut request = job.request().unwrap();
	request.options.free_types = Some(PEAKS_ONLY);
	let warm_start = solver::Progress { stage: Stage::Done, cost: 0.0, filters: with_shelves.filters.clone(), offset_db: 0.0 };
	let mut stepper = solver::Solver::new(&request, &[], Some(&warm_start)).unwrap();
	while !stepper.is_done() {
		stepper.step();
	}
	let solution = stepper.into_solution().unwrap();
	let shelves = solution.filters.iter().filter(|f| f.filter_type != FilterType::Peak && f.gain.abs() >= 0.05).count();
	assert_eq!(shelves, 0);
}

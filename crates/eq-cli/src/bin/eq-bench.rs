//! Times the solver on a set of cases and compares each answer with the old 128-multistart
//! solver's, saved in `fixtures/bench_reference.json`. Run single-threaded for honest numbers:
//!
//!     RAYON_NUM_THREADS=1 cargo run --release --bin eq-bench

use eq_cli::job::Job;
use eq_core::grid::interp_log;
use eq_core::solver::{solve_watched, Report, Solution};
use eq_core::SolveRequest;
use serde::Deserialize;
use std::collections::HashMap;
use std::ops::ControlFlow;
use std::path::{Path, PathBuf};
use std::time::Instant;

/// Solves faster than this get timed several times and the fastest run is kept.
const RETIME_BELOW_MS: f64 = 300.0;
const RETIMES: usize = 5;
const SHAPE_RANGE_HZ: (f64, f64) = (50.0, 10000.0);
const NEAR_FINAL: f64 = 0.01;

#[derive(Deserialize)]
struct ReferenceFile {
	cases: HashMap<String, ReferenceCase>,
}

#[derive(Deserialize)]
struct ReferenceCase {
	cost: f64,
	frequencies: Vec<f64>,
	eq_plus_offset_db: Vec<f64>,
}

fn fixtures_dir() -> PathBuf {
	Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures")
}

fn fixture(name: &str) -> Job {
	Job::load(&fixtures_dir().join(format!("{name}.json"))).unwrap()
}

fn cases() -> Vec<(&'static str, SolveRequest)> {
	let request = |job: &Job| job.request().unwrap();
	let with_profile = |name: &str, profile: &str| {
		let mut job = fixture(name);
		job.profile = profile.into();
		request(&job)
	};
	let swap_measurement = |name: &str, file: &str| {
		let mut job = fixture(name);
		job.measurement = fixtures_dir().join("data").join(file);
		request(&job)
	};
	let mut zero_mean = request(&fixture("logitech_to_bounds_center"));
	zero_mean.options.volume = eq_core::solver::Volume::KeepVolume;
	zero_mean.options.fit_range = (20.0, 10000.0);
	vec![
		("Logitech, bounds center, G Hub", request(&fixture("logitech_to_bounds_center"))),
		("Ear (3), IEM bounds center, Nothing X", request(&fixture("nothing_ear3_to_iem_bounds_center"))),
		("Ear (3) L only, Nothing X", swap_measurement("nothing_ear3_to_iem_bounds_center", "Nothing Ear (3) L.txt")),
		("Logitech to FT1, G Hub", request(&fixture("logitech_to_ft1"))),
		(
			"Logitech, bounds center, APO shelves",
			with_profile("logitech_to_bounds_center", &fixtures_dir().join("apo_shelves_profile.json").to_string_lossy()),
		),
		("Synthetic V, bounds center, G Hub", swap_measurement("logitech_to_bounds_center", "synthetic_vshape.txt")),
		("FT1, bounds center, APO (preamp)", request(&fixture("ft1_oratory1990"))),
		("Logitech, zero mean, fit to 10k", zero_mean),
	]
}

/// SD and max of the EQ difference over 50 Hz to 10 kHz, after removing the level difference.
fn shape_difference(report: &Report, reference: &ReferenceCase) -> (f64, f64) {
	let reference_eq = interp_log(&report.frequencies, &reference.frequencies, &reference.eq_plus_offset_db);
	let differences: Vec<f64> = (0..report.frequencies.len())
		.filter(|&i| (SHAPE_RANGE_HZ.0..=SHAPE_RANGE_HZ.1).contains(&report.frequencies[i]))
		.map(|i| report.eq[i] + report.offset_after_db - reference_eq[i])
		.collect();
	let mean = differences.iter().sum::<f64>() / differences.len() as f64;
	let sd = (differences.iter().map(|d| (d - mean).powi(2)).sum::<f64>() / differences.len() as f64).sqrt();
	let max = differences.iter().map(|d| (d - mean).abs()).fold(0.0, f64::max);
	(sd, max)
}

struct Timed {
	solution: Solution,
	total_ms: f64,
	/// When a progress report first came within `NEAR_FINAL` of the final cost. That's when a
	/// UI drawing every report shows what is, to the ear, the final EQ.
	near_final_ms: f64,
}

fn time_once(request: &SolveRequest) -> Timed {
	let started = Instant::now();
	let mut reports = Vec::new();
	let solution = solve_watched(request, |progress| {
		reports.push((started.elapsed().as_secs_f64() * 1000.0, progress.cost));
		ControlFlow::Continue(())
	})
	.unwrap();
	let total_ms = started.elapsed().as_secs_f64() * 1000.0;
	let near_final_ms = reports.iter().find(|(_, cost)| *cost <= solution.cost * (1.0 + NEAR_FINAL)).map_or(total_ms, |(ms, _)| *ms);
	Timed { solution, total_ms, near_final_ms }
}

fn time(request: &SolveRequest) -> Timed {
	let mut best = time_once(request);
	if best.total_ms < RETIME_BELOW_MS {
		for _ in 1..RETIMES {
			let again = time_once(request);
			best.total_ms = best.total_ms.min(again.total_ms);
			best.near_final_ms = best.near_final_ms.min(again.near_final_ms);
		}
	}
	best
}

fn main() {
	let reference: ReferenceFile =
		serde_json::from_str(&std::fs::read_to_string(fixtures_dir().join("bench_reference.json")).unwrap()).unwrap();
	let threads = std::env::var("RAYON_NUM_THREADS").unwrap_or_else(|_| "all".into());
	println!("threads: {threads}\n");
	println!("| case | within 1% at ms | total ms | cost vs old | outside after | EQ diff SD | EQ diff max |");
	println!("|---|---|---|---|---|---|---|");
	let (mut ratios, mut totals, mut near_finals) = (Vec::new(), Vec::new(), Vec::new());
	for (name, request) in cases() {
		let timed = time(&request);
		let (near_ms, total_ms, outside) = (timed.near_final_ms, timed.total_ms, timed.solution.report.after_stats.outside_percent);
		// Cases added after the old solver was retired have nothing to compare with.
		match reference.cases.get(name) {
			Some(old) => {
				let ratio = timed.solution.cost / old.cost;
				let (sd, max) = shape_difference(&timed.solution.report, old);
				println!("| {name} | {near_ms:.0} | {total_ms:.0} | {ratio:.3} | {outside:.1}% | {sd:.2} dB | {max:.2} dB |");
				ratios.push(ratio);
			}
			None => println!("| {name} | {near_ms:.0} | {total_ms:.0} | new | {outside:.1}% | - | - |"),
		}
		totals.push(timed.total_ms);
		near_finals.push(timed.near_final_ms);
	}
	let median_and_worst = |values: &mut Vec<f64>| {
		values.sort_by(f64::total_cmp);
		(values[values.len() / 2], values[values.len() - 1])
	};
	let (median_ratio, worst_ratio) = median_and_worst(&mut ratios);
	let (median_ms, worst_ms) = median_and_worst(&mut totals);
	let (median_near_ms, worst_near_ms) = median_and_worst(&mut near_finals);
	println!(
		"\nmedian {median_ms:.0} ms (worst {worst_ms:.0}), within 1% at {median_near_ms:.0} ms (worst {worst_near_ms:.0}), cost vs old: median {median_ratio:.3}, worst {worst_ratio:.3}"
	);
}

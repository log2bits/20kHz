//! Locks, the quick refit used while dragging, and the stepping solver.

use eq_cli::job::Job;
use eq_core::solver::{Lock, Progress, Refitter, Solver, Stage};
use eq_core::SolveRequest;
use std::path::Path;

const LOCKED_SLOT: usize = 2;
const WEAK_FILTER_DB: f64 = 1.5;

fn request(fixture: &str, profile: Option<&str>) -> SolveRequest {
	let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("../../fixtures/{fixture}.json"));
	let mut job = Job::load(&path).unwrap();
	if let Some(profile) = profile {
		job.profile = profile.into();
	}
	job.request().unwrap()
}

/// Runs a solver to the end and returns every report.
fn run(mut solver: Solver) -> (Solver, Vec<Progress>) {
	let mut reports = Vec::new();
	while !solver.is_done() {
		reports.extend(solver.step());
	}
	(solver, reports)
}

fn lock_at(frequency: f64, gain: f64, q: f64) -> Lock {
	Lock { slot: LOCKED_SLOT, frequency, gain, q, filter_type: None }
}

#[test]
fn a_locked_filter_stays_put_through_every_stage() {
	let shelves = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/apo_shelves_profile.json");
	let request = request("logitech_to_bounds_center", Some(&shelves.to_string_lossy()));
	let lock = lock_at(1000.0, 3.0, 1.0);
	let (solver, reports) = run(Solver::new(&request, &[lock], None).unwrap());
	let (done, steps) = reports.split_last().unwrap();
	assert_eq!(done.stage, Stage::Done);
	let solution = solver.solution().unwrap();
	let output_index = solution.slot_order.iter().position(|&slot| slot == LOCKED_SLOT).unwrap();
	let held_at = |filter: eq_core::Filter| {
		(filter.frequency - 1000.0).abs() < 1e-9 && (filter.gain - 3.0).abs() < 1e-9 && (filter.q - 1.0).abs() < 1e-9
	};
	assert!(steps.iter().all(|progress| held_at(progress.filters[LOCKED_SLOT])));
	assert!(held_at(done.filters[output_index]));
	assert!(solution.cost.is_finite());
}

#[test]
fn a_lock_off_the_device_grid_gets_snapped() {
	let request = request("logitech_to_bounds_center", None);
	let (solver, reports) = run(Solver::new(&request, &[lock_at(1234.5, 2.77, 1.33)], None).unwrap());
	let (done, steps) = reports.split_last().unwrap();
	// The final answer renumbers the filters, so find where the locked one went.
	let output_index = solver.solution().unwrap().slot_order.iter().position(|&slot| slot == LOCKED_SLOT).unwrap();
	let filter = done.filters[output_index];
	println!("locked filter snapped to {:.1} Hz, {:.2} dB, Q {:.3}", filter.frequency, filter.gain, filter.q);
	assert!((filter.frequency / 1234.5 - 1.0).abs() < 0.1);
	assert!((filter.gain - 2.77).abs() <= 0.5);
	for progress in steps {
		assert_eq!(progress.filters[LOCKED_SLOT], filter);
	}
}

#[test]
fn uniform_slots_come_out_by_frequency_with_unused_ones_last() {
	let request = request("nothing_ear3_to_iem_bounds_center", Some("Equalizer APO"));
	let (solver, reports) = run(Solver::new(&request, &[], None).unwrap());
	let solution = solver.solution().unwrap();
	assert_eq!(reports.last().unwrap().filters, solution.filters);
	let used: Vec<f64> = solution.filters.iter().filter(|f| f.gain.abs() >= 0.05).map(|f| f.frequency).collect();
	assert!(used.windows(2).all(|pair| pair[0] <= pair[1]));
	let first_unused = solution.filters.iter().position(|f| f.gain.abs() < 0.05).unwrap_or(solution.filters.len());
	assert!(solution.filters[first_unused..].iter().all(|f| f.gain.abs() < 0.05));
	let mut slots = solution.slot_order.clone();
	slots.sort();
	assert_eq!(slots, (0..solution.filters.len()).collect::<Vec<_>>());
}

#[test]
fn keep_order_leaves_the_filters_in_slot_order() {
	let mut request = request("nothing_ear3_to_iem_bounds_center", Some("Equalizer APO"));
	request.profile.keep_order = true;
	let (solver, reports) = run(Solver::new(&request, &[], None).unwrap());
	let solution = solver.solution().unwrap();
	assert_eq!(solution.slot_order, (0..solution.filters.len()).collect::<Vec<_>>());
	assert_eq!(reports.last().unwrap().filters, solution.filters);
}

#[test]
fn refit_moves_the_rest_and_holds_the_dragged_filter() {
	let request = request("nothing_ear3_to_iem_bounds_center", None);
	let (_, reports) = run(Solver::new(&request, &[], None).unwrap());
	let solved = reports.last().unwrap().clone();
	let refitter = Refitter::new(&request).unwrap();

	// Drag one filter a third of an octave up, a few pointer moves at a time.
	let original = solved.filters[LOCKED_SLOT];
	let mut current = solved.clone();
	for step in 1..=5 {
		let frequency = original.frequency * 2f64.powf(step as f64 / 15.0);
		current = refitter.refit(&current, &[lock_at(frequency, original.gain, original.q)]).unwrap();
	}
	let dragged = current.filters[LOCKED_SLOT];
	// The device snaps frequencies, so it lands near the pointer, not on it.
	assert!((dragged.frequency / (original.frequency * 2f64.powf(1.0 / 3.0)) - 1.0).abs() < 0.03);
	assert!(current.cost.is_finite());
	let report = refitter.report(&current, &[]).unwrap();
	assert_eq!(report.frequencies.len(), report.after.len());

	// Releasing settles from the drag. It shouldn't do worse than the drag left it, give or take
	// snapping, and the other filters should stay close to where they were.
	let lock = lock_at(dragged.frequency, dragged.gain, dragged.q);
	let (solver, _) = run(Solver::settle(&request, &[lock], &current).unwrap());
	let solution = solver.solution().unwrap();
	println!("after the drag {:.5}, after release {:.5}, before {:.5}", current.cost, solution.cost, solved.cost);
	assert!(solution.cost <= current.cost * 1.05);
	for (output_index, &slot) in solution.slot_order.iter().enumerate() {
		let (before, after) = (current.filters[slot], solution.filters[output_index]);
		let octaves = (after.frequency / before.frequency).log2().abs();
		println!("slot {slot}: {:.0} Hz {:.1} dB to {:.0} Hz {:.1} dB", before.frequency, before.gain, after.frequency, after.gain);
		// A weak filter can drift a long way without changing the sound much.
		let is_weak = before.gain.abs().max(after.gain.abs()) < WEAK_FILTER_DB;
		assert!((is_weak || octaves < 0.5) && (after.gain - before.gain).abs() < 3.0, "slot {slot} jumped");
	}
}

#[test]
fn stopping_mid_solve_gives_the_best_so_far() {
	let request = request("logitech_to_bounds_center", None);
	let mut solver = Solver::new(&request, &[], None).unwrap();
	let mut last = None;
	while last.as_ref().is_none_or(|progress: &Progress| progress.stage != Stage::Refine) {
		last = solver.step().or(last);
	}
	let done = solver.stop();
	assert_eq!(done.stage, Stage::Done);
	assert!(solver.is_done());
	assert!(solver.solution().unwrap().cost.is_finite());
	assert_eq!(solver.stop().cost, done.cost);
}

#[test]
fn a_lock_on_a_missing_slot_is_an_error() {
	let request = request("logitech_to_bounds_center", None);
	let lock = Lock { slot: 99, frequency: 1000.0, gain: 0.0, q: 1.0, filter_type: None };
	assert!(Solver::new(&request, &[lock], None).is_err());
	assert!(Refitter::new(&request)
		.unwrap()
		.refit(&Progress { stage: Stage::Fit, cost: 0.0, filters: Vec::new(), offset_db: 0.0 }, &[lock])
		.is_err());
}

#[test]
fn identical_slots_sort_around_a_switched_shelf() {
	let mut request = request("nothing_ear3_to_iem_bounds_center", Some("Equalizer APO"));
	request.profile = request.profile.with_slot_type(9, eq_core::profile::SlotType::HighShelf).unwrap();
	let (solver, _) = run(Solver::new(&request, &[], None).unwrap());
	let solution = solver.solution().unwrap();
	assert_eq!(solution.filters[9].filter_type, eq_core::FilterType::HighShelf);
	assert_eq!(solution.slot_order[9], 9);
	let used_peaks: Vec<f64> = solution.filters[..9].iter().filter(|f| f.gain.abs() >= 0.05).map(|f| f.frequency).collect();
	assert!(used_peaks.windows(2).all(|pair| pair[0] <= pair[1]), "{used_peaks:?}");
}

//! Locks, the quick refit used while dragging, and the stepping solver.

use eq_cli::job::Job;
use eq_core::solver::{Lock, Progress, Refitter, Solver, Stage};
use eq_core::SolveRequest;
use std::path::Path;

const LOCKED_SLOT: usize = 2;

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
	Lock { slot: LOCKED_SLOT, frequency, gain, q }
}

#[test]
fn a_locked_filter_stays_put_through_every_stage() {
	let request = request("logitech_bounds", Some("Equalizer APO with shelves"));
	let lock = lock_at(1000.0, 3.0, 1.0);
	let (solver, reports) = run(Solver::new(&request, &[lock], None).unwrap());
	assert_eq!(reports.last().unwrap().stage, Stage::Done);
	for progress in &reports {
		let filter = progress.filters[LOCKED_SLOT];
		assert!((filter.frequency - 1000.0).abs() < 1e-9 && (filter.gain - 3.0).abs() < 1e-9 && (filter.q - 1.0).abs() < 1e-9);
	}
	assert!(solver.solution().unwrap().cost.is_finite());
}

#[test]
fn a_lock_off_the_device_grid_gets_snapped() {
	let request = request("logitech_bounds", None);
	let (_, reports) = run(Solver::new(&request, &[lock_at(1234.5, 2.77, 1.33)], None).unwrap());
	let done = reports.last().unwrap();
	let filter = done.filters[LOCKED_SLOT];
	println!("locked filter snapped to {:.1} Hz, {:.2} dB, Q {:.3}", filter.frequency, filter.gain, filter.q);
	assert!((filter.frequency / 1234.5 - 1.0).abs() < 0.1);
	assert!((filter.gain - 2.77).abs() <= 0.5);
	for progress in &reports {
		assert_eq!(progress.filters[LOCKED_SLOT], filter);
	}
}

#[test]
fn refit_moves_the_rest_and_holds_the_dragged_filter() {
	let request = request("nothing_ear3_iem_bounds", None);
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
	let report = refitter.report(&current);
	assert_eq!(report.frequencies.len(), report.after.len());

	// Releasing runs a full solve with the lock, warm-started from the drag. It shouldn't do
	// worse than the drag left it, give or take the coarse search grid and snapping.
	let lock = lock_at(dragged.frequency, dragged.gain, dragged.q);
	let (solver, _) = run(Solver::new(&request, &[lock], Some(&current)).unwrap());
	let released = solver.solution().unwrap().cost;
	println!("after the drag {:.5}, after release {released:.5}, before {:.5}", current.cost, solved.cost);
	assert!(released <= current.cost * 1.05);
}

#[test]
fn stopping_mid_solve_gives_the_best_so_far() {
	let request = request("logitech_bounds", None);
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
	let request = request("logitech_bounds", None);
	let lock = Lock { slot: 99, frequency: 1000.0, gain: 0.0, q: 1.0 };
	assert!(Solver::new(&request, &[lock], None).is_err());
	assert!(Refitter::new(&request)
		.unwrap()
		.refit(&Progress { stage: Stage::Fit, cost: 0.0, filters: Vec::new(), offset_db: 0.0 }, &[lock])
		.is_err());
}

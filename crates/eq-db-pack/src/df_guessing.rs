//! Each measurement's DF and how it was found: from its stated rig, from the guesser when no
//! rig says, or from a rig change the trust check found.

use std::collections::HashMap;

use eq_db::catalog::{Category, Compensation};
use eq_db::df_guess::GuessOutput;

use crate::compensation::Measured;
use crate::df_training::{self, Training};
use crate::diffuse_fields;
use crate::label_trust::Trust;
use crate::segments;

/// Per measurement, its DF, how it's taken off, and how sure a guess of it was.
pub struct DfColumns {
	pub df: Vec<Option<u32>>,
	pub compensation: Vec<Compensation>,
	pub sureness: Vec<u8>,
}

impl DfColumns {
	/// The DF each measurement's stated rig takes for its kind. `rig_ids` is per measurement.
	pub fn stated(measured: &[Measured], rig_ids: &[&str]) -> DfColumns {
		let (df, compensation) = measured.iter().zip(rig_ids).map(|(entry, rig)| diffuse_fields::stated(rig, entry.category)).unzip();
		DfColumns { df, compensation, sureness: vec![0; measured.len()] }
	}

	/// Back to its stated rig's DF, for a measurement whose kind changed.
	pub fn restate(&mut self, measurement: usize, rig: &str, category: Category) {
		(self.df[measurement], self.compensation[measurement]) = diffuse_fields::stated(rig, category);
	}

	fn guessed(&mut self, measurement: usize, df: u32, sureness: f32) {
		self.df[measurement] = Some(df);
		self.compensation[measurement] = Compensation::Guessed;
		self.sureness[measurement] = df_training::shown_sureness(sureness);
	}
}

/// One run of a site's curves without a stated rig, for the log.
pub struct RunSummary {
	pub site: usize,
	pub span: Option<(f64, f64)>,
	pub curves: usize,
	pub looks_like: GuessOutput,
	pub share: f32,
}

pub struct Guessing {
	/// Sites without a stated rig whose curves mostly look compensated or not like
	/// measurements, with which.
	pub flagged_sites: Vec<(usize, GuessOutput)>,
	/// Measurements whose own guess wasn't sure but their run's was, so they took the run's.
	pub run_fallbacks: usize,
	/// Runs of sites without a stated rig whose dated curves split into more than one.
	pub split_runs: Vec<RunSummary>,
}

/// Guesses a DF for every measurement without one: its own guess when it's sure, or else its
/// run's when that's sure. `order` is per measurement, when it's dated.
pub fn guess_unstated(training: &Training, measured: &[Measured], order: &[Option<f64>], columns: &mut DfColumns, site_count: usize) -> Guessing {
	let flagged_sites = df_training::flag_sites(&training.guesser, measured, &columns.df, site_count);
	let outputs = &training.guesser.outputs;
	let probabilities = df_training::probabilities(&training.guesser, measured, &columns.df);
	let members: Vec<segments::Member> = measured
		.iter()
		.enumerate()
		.map(|(index, entry)| segments::Member {
			site: entry.site,
			category: entry.category,
			stated_df: None,
			order: order[index],
			probabilities: probabilities[index].as_deref(),
		})
		.collect();
	let runs = segments::find(&members);
	let mut runs_per_site: HashMap<(usize, Category), usize> = HashMap::new();
	runs.iter().filter(|run| run.span.is_some()).for_each(|run| *runs_per_site.entry((run.site, run.category)).or_default() += 1);
	let split_runs = runs
		.iter()
		.filter(|run| runs_per_site.get(&(run.site, run.category)).is_some_and(|&count| count > 1) && run.span.is_some())
		.map(|run| {
			let likeliest = segments::likeliest(&run.vote);
			RunSummary { site: run.site, span: run.span, curves: run.members.len(), looks_like: outputs[likeliest], share: run.vote[likeliest] }
		})
		.collect();
	let mut run_fallbacks = 0;
	for run in runs {
		let run_guess = df_training::sure_df(outputs, &run.vote);
		for &member in &run.members {
			let own_guess = probabilities[member].as_deref().and_then(|own| df_training::sure_df(outputs, own));
			run_fallbacks += usize::from(own_guess.is_none() && run_guess.is_some());
			if let Some((df, sureness)) = own_guess.or(run_guess) {
				columns.guessed(member, df, sureness);
			}
		}
	}
	Guessing { flagged_sites, run_fallbacks, split_runs }
}

/// The DFs of runs the trust check found came off another rig. A model that changed kind was
/// checked as the other one, so it's left out. `reweighed` is per measurement.
pub fn apply_rig_changes(trust: &Trust, reweighed: &[bool], columns: &mut DfColumns) {
	for &(member, df, sureness) in trust.rig_changes.iter().filter(|(member, _, _)| !reweighed[*member]) {
		columns.guessed(member, df, sureness);
	}
}

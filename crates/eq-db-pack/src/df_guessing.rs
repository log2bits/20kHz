//! Each measurement's DF and how it was found: from its stated rig, from the guesser when no
//! rig says, or from a rig change the trust check found.

use std::collections::{BTreeMap, HashMap};

use rayon::prelude::*;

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

#[derive(Default)]
pub struct Guessing {
	/// Sites without a stated rig whose curves mostly look compensated or not like
	/// measurements, with which.
	pub flagged_sites: Vec<(usize, GuessOutput)>,
	/// Measurements whose guess changed once their run's mix of rigs was its prior: an odd
	/// curve in a run off one rig, or one that wasn't sure on its own.
	pub changed_by_run: usize,
	/// Runs of sites without a stated rig whose dated curves split into more than one.
	pub split_runs: Vec<RunSummary>,
}

/// Per measurement, a number shared by every measurement one measurer took of one model on one
/// site, which were taken on one rig whatever variation each is of.
pub fn same_rig_groups(sites: &[u16], measurers: &[u16], families: &[u32]) -> Vec<usize> {
	let mut groups: BTreeMap<(u16, u16, u32), usize> = BTreeMap::new();
	let mut next = 0;
	sites
		.iter()
		.zip(measurers)
		.zip(families)
		.map(|((&site, &measurer), &family)| {
			*groups.entry((site, measurer, family)).or_insert_with(|| {
				next += 1;
				next - 1
			})
		})
		.collect()
}

/// Each measurement's probabilities replaced by its group's geometric mean, so ANC on and off
/// of one headphone get one guess, as sure as its curves agree on it.
fn pooled(probabilities: &[Option<Vec<f32>>], same_rig: &[usize]) -> Vec<Option<Vec<f32>>> {
	let mut log_sums: BTreeMap<usize, (Vec<f64>, usize)> = BTreeMap::new();
	for (own, &group) in probabilities.iter().zip(same_rig) {
		let Some(own) = own else { continue };
		let (sums, count) = log_sums.entry(group).or_insert_with(|| (vec![0.0; own.len()], 0));
		sums.iter_mut().zip(own).for_each(|(sum, &probability)| *sum += f64::from(probability.max(f32::MIN_POSITIVE)).ln());
		*count += 1;
	}
	let means: BTreeMap<usize, Vec<f32>> = log_sums
		.into_iter()
		.map(|(group, (sums, count))| {
			let unnormalized: Vec<f64> = sums.iter().map(|sum| (sum / count as f64).exp()).collect();
			let total: f64 = unnormalized.iter().sum();
			(group, unnormalized.iter().map(|value| (value / total) as f32).collect())
		})
		.collect();
	probabilities.iter().zip(same_rig).map(|(own, group)| own.as_ref().map(|_| means[group].clone())).collect()
}

/// Other evidence on one measurement's probabilities, given its index and the guesser's
/// outputs, like other people's measurements of its product.
pub type Weigh<'a> = dyn Fn(usize, &[f32], &[GuessOutput]) -> Vec<f32> + Sync + 'a;

/// Guesses a DF for every measurement without one, from its group's guess with its run's mix
/// of rigs as the prior, after `weigh`. Scored on sites held out by person, the prior took
/// in-ears from 97.1% to 99.0% right and headphones from 89.4% to 95.0%, where taking a sure
/// guess of a curve's own over its run's left lone 5128 guesses all through sites on a 711.
/// `order` is per measurement, when it's dated, and `same_rig` is from `same_rig_groups`.
pub fn guess_unstated(
	training: &Training,
	measured: &[Measured],
	order: &[Option<f64>],
	same_rig: &[usize],
	weigh: &Weigh,
	columns: &mut DfColumns,
	site_count: usize,
) -> Guessing {
	let outputs = &training.guesser.outputs;
	let curve_alone = df_training::probabilities(&training.guesser, measured, &columns.df);
	let flagged_sites = df_training::flag_sites(outputs, measured, &curve_alone, site_count);
	let own: Vec<Option<Vec<f32>>> = curve_alone
		.into_par_iter()
		.enumerate()
		.map(|(measurement, probabilities)| probabilities.map(|probabilities| weigh(measurement, &probabilities, outputs)))
		.collect();
	let probabilities = pooled(&own, same_rig);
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
			RunSummary {
				site: run.site,
				span: run.span,
				curves: run.members.len(),
				looks_like: outputs[likeliest],
				share: run.vote[likeliest],
			}
		})
		.collect();
	let mut changed_by_run = 0;
	for run in runs {
		let mix: Vec<f64> = segments::mix(&run.members, &members).iter().map(|&share| f64::from(share)).collect();
		for &member in &run.members {
			let Some(own) = probabilities[member].as_deref() else { continue };
			let with_run: Vec<f32> = segments::with_prior(own, &mix).iter().map(|&probability| probability as f32).collect();
			let guess = df_training::sure_df(outputs, &with_run);
			changed_by_run += usize::from(df_training::sure_df(outputs, own).map(|(df, _)| df) != guess.map(|(df, _)| df));
			if let Some((df, sureness)) = guess {
				columns.guessed(member, df, sureness);
			}
		}
	}
	Guessing { flagged_sites, changed_by_run, split_runs }
}

/// The DFs of runs whose labels failed the trust check, as guesses. A run can hold some of a
/// group and not the rest, so each group then takes the DF most of it has.
pub fn apply_unverified(trust: &Trust, same_rig: &[usize], columns: &mut DfColumns) {
	for &(member, df, sureness) in &trust.unverified {
		columns.guessed(member, df, sureness);
	}
	share_within_groups(same_rig, columns);
}

/// Every unstated measurement of a group gets the DF most of its guessed members have, ties
/// going to the surer guess. Groups with a stated rig already share it.
fn share_within_groups(same_rig: &[usize], columns: &mut DfColumns) {
	let unstated = |compensation: Compensation| matches!(compensation, Compensation::Guessed | Compensation::None);
	let mut members: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
	same_rig.iter().enumerate().for_each(|(measurement, &group)| members.entry(group).or_default().push(measurement));
	for group in members.values().filter(|group| group.len() > 1) {
		if !group.iter().all(|&member| unstated(columns.compensation[member])) {
			continue;
		}
		let mut counts: BTreeMap<u32, (usize, u8)> = BTreeMap::new();
		for &member in group.iter().filter(|&&member| columns.compensation[member] == Compensation::Guessed) {
			let Some(df) = columns.df[member] else { continue };
			let (count, sureness) = counts.entry(df).or_default();
			*count += 1;
			*sureness = (*sureness).max(columns.sureness[member]);
		}
		let Some((&df, &(_, sureness))) = counts.iter().max_by_key(|(&df, &(count, sureness))| (count, sureness, std::cmp::Reverse(df)))
		else {
			continue;
		};
		for &member in group {
			columns.df[member] = Some(df);
			columns.compensation[member] = Compensation::Guessed;
			columns.sureness[member] = sureness;
		}
	}
}

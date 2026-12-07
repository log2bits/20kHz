//! Each model's chance of being an in-ear from everything known about it. Every site that
//! files it is a witness, trusted as far as that site's calls on seed models earn, and its
//! curves are another, as the curve guesser reads them. A logistic fit on seed models sets
//! how much each kind of witness counts, so the chance is calibrated.

use std::collections::BTreeMap;

use eq_db::catalog::Category;
use eq_db::df_guess::log_odds;

use crate::kind_sources::{self, Tally};
use crate::kinds::{self, Label};
use crate::logistic::{self, Point};

/// Seed models are split this many ways, so a model's own label never scores it.
const FOLDS: usize = 5;
/// How many seed models' worth of the all-site average a site's own record starts from.
/// The one that scores best on held-out seed models is used.
const PSEUDO_MODEL_CHOICES: [f64; 6] = [1.0, 3.0, 10.0, 30.0, 100.0, 300.0];
/// Keeps a site's share of right calls off exactly 0 or 1, which would make one call certain.
const RIGHT_SHARE_LIMIT: f64 = 1e-4;

/// What's known of one model: which kind each site files it as, and its curves' mean in-ear
/// share from the guesser, when it has curves the guesser could read.
pub struct ModelEvidence {
	pub calls: Vec<(usize, Category)>,
	pub curve_share: Option<f32>,
}

/// Per model, one vote per site, the kind it files most of its curves of that model as.
pub fn site_calls(labels: &[Label], model_count: usize) -> Vec<Vec<(usize, Category)>> {
	let mut counts: Vec<BTreeMap<usize, std::collections::HashMap<Category, usize>>> = vec![BTreeMap::new(); model_count];
	for label in labels {
		if let Some(kind) = label.kind {
			*counts[label.model].entry(label.site).or_default().entry(kind).or_default() += 1;
		}
	}
	counts.iter().map(|sites| sites.iter().map(|(&site, kinds_filed)| (site, kinds::most_counted(kinds_filed))).collect()).collect()
}

/// How one way of weighing did on seed models it never saw.
pub struct Check {
	pub name: &'static str,
	pub log_loss: f64,
	pub right: f64,
}

pub struct Weighing {
	/// Per model, what was weighed.
	pub evidence: Vec<ModelEvidence>,
	/// Per model, the calibrated chance it's an in-ear.
	pub in_ear_chance: Vec<f32>,
	/// Per site, how much its calling a model an in-ear, then a headphone, moves the log odds.
	pub site_weights: Vec<[f64; 2]>,
	pub pseudo_models: f64,
	/// For the sites' summed log odds, the curves' log odds, and a constant.
	pub weights: Vec<f64>,
	pub checks: Vec<Check>,
}

/// The log odds a site's call adds, from its record on seed models pulled toward the average
/// over every site by `pseudo_models`.
fn site_weights(tallies: &[Tally], pseudo_models: f64) -> Vec<[f64; 2]> {
	let mut all = Tally::default();
	tallies.iter().for_each(|tally| all.merge(tally));
	let share = |right: usize, total: usize| right as f64 / total.max(1) as f64;
	let (average_in_ears, average_headphones) =
		(share(all.in_ears_called_in_ear, all.in_ears), share(all.headphones_called_headphones, all.headphones));
	tallies
		.iter()
		.map(|tally| {
			let in_ears_right = (tally.in_ears_called_in_ear as f64 + pseudo_models * average_in_ears) / (tally.in_ears as f64 + pseudo_models);
			let headphones_right =
				(tally.headphones_called_headphones as f64 + pseudo_models * average_headphones) / (tally.headphones as f64 + pseudo_models);
			let in_ears_right = in_ears_right.clamp(RIGHT_SHARE_LIMIT, 1.0 - RIGHT_SHARE_LIMIT);
			let headphones_right = headphones_right.clamp(RIGHT_SHARE_LIMIT, 1.0 - RIGHT_SHARE_LIMIT);
			[(in_ears_right / (1.0 - headphones_right)).ln(), ((1.0 - in_ears_right) / headphones_right).ln()]
		})
		.collect()
}

fn sites_log_odds(calls: &[(usize, Category)], weights: &[[f64; 2]]) -> f64 {
	calls.iter().map(|&(site, kind)| weights[site][usize::from(kind == Category::Headphones)]).sum()
}

fn curve_log_odds(evidence: &ModelEvidence) -> f64 {
	evidence.curve_share.map_or(0.0, |share| f64::from(log_odds(share)))
}

/// Per seed model, its sites' log odds from tallies that left out its fold of the seed.
fn held_out_site_log_odds(
	evidence: &[ModelEvidence],
	labels: &[Label],
	seed: &[Option<Category>],
	site_count: usize,
	pseudo_models: f64,
) -> Vec<f64> {
	let mut log_odds = vec![0.0; evidence.len()];
	for fold in 0..FOLDS {
		let without_fold: Vec<Option<Category>> =
			seed.iter().enumerate().map(|(model, kind)| if model % FOLDS == fold { None } else { *kind }).collect();
		let weights = site_weights(&kind_sources::site_tallies(labels, &without_fold, site_count), pseudo_models);
		for model in (fold..evidence.len()).step_by(FOLDS).filter(|&model| seed[model].is_some()) {
			log_odds[model] = sites_log_odds(&evidence[model].calls, &weights);
		}
	}
	log_odds
}

/// Each seed model's chance from weights fitted on the other folds, then scored.
fn held_out_check(name: &'static str, points: &[(usize, Point)]) -> Check {
	let size = points.first().map_or(0, |(_, point)| point.features.len());
	let mut chances = Vec::new();
	for fold in 0..FOLDS {
		let training: Vec<Point> = points
			.iter()
			.filter(|(model, _)| model % FOLDS != fold)
			.map(|(_, point)| Point { features: point.features.clone(), positive: point.positive })
			.collect();
		let weights = logistic::fit(&training, vec![0.0; size]);
		chances.extend(
			points.iter().filter(|(model, _)| model % FOLDS == fold).map(|(_, point)| (logistic::chance(&weights, &point.features), point.positive)),
		);
	}
	let right = chances.iter().filter(|&&(chance, positive)| (chance >= 0.5) == positive).count() as f64 / chances.len().max(1) as f64;
	Check { name, log_loss: logistic::mean_log_loss(chances.into_iter()), right }
}

/// Points for the seed models, with features picked from (sites, curves, constant).
fn seed_points(seed: &[Option<Category>], features: impl Fn(usize) -> Vec<f64>) -> Vec<(usize, Point)> {
	seed.iter()
		.enumerate()
		.filter_map(|(model, kind)| Some((model, Point { features: features(model), positive: (*kind)? == Category::Iem })))
		.collect()
}

pub fn weigh(evidence: Vec<ModelEvidence>, labels: &[Label], seed: &[Option<Category>], site_count: usize) -> Weighing {
	let curves: Vec<f64> = evidence.iter().map(curve_log_odds).collect();
	let both = |sites: &[f64]| seed_points(seed, |model| vec![sites[model], curves[model], 1.0]);
	let (_, pseudo_models, held_out_sites) = PSEUDO_MODEL_CHOICES
		.iter()
		.map(|&pseudo_models| {
			let sites = held_out_site_log_odds(&evidence, labels, seed, site_count, pseudo_models);
			(held_out_check("", &both(&sites)).log_loss, pseudo_models, sites)
		})
		.min_by(|a, b| a.0.total_cmp(&b.0))
		.expect("choices aren't empty");
	let checks = vec![
		held_out_check("sites alone", &seed_points(seed, |model| vec![held_out_sites[model], 1.0])),
		held_out_check("curves alone", &seed_points(seed, |model| vec![curves[model], 1.0])),
		held_out_check("sites and curves", &both(&held_out_sites)),
	];
	let fitted_on: Vec<Point> = both(&held_out_sites).into_iter().map(|(_, point)| point).collect();
	let weights = logistic::fit(&fitted_on, vec![0.0; 3]);
	let site_weights = site_weights(&kind_sources::site_tallies(labels, seed, site_count), pseudo_models);
	let in_ear_chance = evidence
		.iter()
		.zip(&curves)
		.map(|(model, &curve)| logistic::chance(&weights, &[sites_log_odds(&model.calls, &site_weights), curve, 1.0]) as f32)
		.collect();
	Weighing { evidence, in_ear_chance, site_weights, pseudo_models, weights, checks }
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_site_that_files_everything_as_in_ears_says_little_when_it_does() {
		// Site 0 calls every seed model an in-ear, site 1 calls them all right.
		let tallies = [
			Tally { in_ears: 50, in_ears_called_in_ear: 50, headphones: 50, headphones_called_headphones: 0 },
			Tally { in_ears: 50, in_ears_called_in_ear: 50, headphones: 50, headphones_called_headphones: 50 },
		];
		let weights = site_weights(&tallies, 1.0);
		assert!(weights[0][0] < 0.1, "{weights:?}");
		assert!(weights[1][0] > 3.0, "{weights:?}");
	}
}

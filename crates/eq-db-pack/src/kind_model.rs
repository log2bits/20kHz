//! Tells headphones, sealed in-ears and earbuds apart by a curve's shape. It learns only from
//! models in the seed, whose kind was checked outside the measurement sites, and is scored on
//! sites it never saw.

use std::collections::HashMap;

use eq_db::df_guess::{average_probabilities, inputs, Network};
use rayon::prelude::*;

use crate::kinds::{Kind, MODEL_SURE_SHARE};
use crate::network_fit::{self, Sample};

const SEED: u64 = 0x00c1_a551;
const NETWORKS: u64 = 5;
/// Fewer networks per fold, since held-out shares are only for checking.
const HELD_OUT_NETWORKS: u64 = 2;
const FOLDS: usize = 5;
/// Classes in the order the networks give them.
pub const KINDS: [Kind; 3] = [Kind::Headphones, Kind::Iem, Kind::Earbuds];
const CLASSES: usize = KINDS.len();
/// Seed models the held-out networks give less than this share of their own kind are listed.
pub const SEED_DOUBT_SHARE: f32 = 0.2;

/// Probabilities in `KINDS` order.
pub type KindShares = [f32; CLASSES];

/// One measurement's curve, as it was measured.
pub struct Curve<'a> {
	pub model: usize,
	pub site: usize,
	pub curve: &'a [f32],
}

pub struct KindModel {
	networks: Vec<Network>,
}

impl KindModel {
	pub fn shares(&self, curve: &[f32]) -> KindShares {
		to_shares(&average_probabilities(&self.networks, &inputs(curve)))
	}
}

fn to_shares(probabilities: &[f32]) -> KindShares {
	[probabilities[0], probabilities[1], probabilities[2]]
}

pub fn class_of(kind: Kind) -> usize {
	KINDS.iter().position(|each| *each == kind).expect("every kind has a class")
}

/// The share a model's curves give in-ears and earbuds together, the catalog's in-ear kind.
pub fn in_ear_share(shares: &KindShares) -> f32 {
	shares[class_of(Kind::Iem)] + shares[class_of(Kind::Earbuds)]
}

pub struct Trained {
	pub model: KindModel,
	/// Each curve's shares from networks that never saw its site, for seed curves only.
	pub held_out: Vec<Option<KindShares>>,
	pub report: Report,
}

/// Counts and shares are per class, in `KINDS` order.
pub struct Report {
	pub seed_models: [usize; CLASSES],
	pub seed_curves: [usize; CLASSES],
	/// Shares of seed models and curves the held-out networks put down as their kind.
	pub models_right: [f64; CLASSES],
	pub curves_right: [f64; CLASSES],
	/// Of held-out seed models at least `MODEL_SURE_SHARE` sure whether they're in-ears, how
	/// many there are and the share it got right.
	pub sure_models: usize,
	pub sure_right: f64,
	/// Seed models whose held-out share of their own kind is below `SEED_DOUBT_SHARE`.
	pub doubted: Vec<(usize, f32)>,
}

/// `seed` gives each model's checked kind, by `Curve::model`.
pub fn train(curves: &[Curve], seed: &[Option<Kind>]) -> Option<Trained> {
	let seeded: Vec<usize> = (0..curves.len()).filter(|&index| seed[curves[index].model].is_some()).collect();
	let seed_class = |model: usize| class_of(seed[model].expect("seeded"));
	let mut curves_per_model: HashMap<usize, usize> = HashMap::new();
	seeded.iter().for_each(|&index| *curves_per_model.entry(curves[index].model).or_default() += 1);
	let mut models_per_class = [0usize; CLASSES];
	curves_per_model.keys().for_each(|&model| models_per_class[seed_class(model)] += 1);
	if models_per_class.contains(&0) {
		return None;
	}
	let input_rows: Vec<Vec<f32>> = seeded.par_iter().map(|&index| inputs(curves[index].curve)).collect();
	// Headphones and in-ears count the same, and within each every model the same, however many
	// curves it has. Earbuds share the in-ear side by model count, since the seed has few.
	let models_on_side = |class: usize| if KINDS[class] == Kind::Headphones { models_per_class[class] } else { models_per_class[class_of(Kind::Iem)] + models_per_class[class_of(Kind::Earbuds)] };
	let samples: Vec<Sample> = seeded
		.iter()
		.zip(&input_rows)
		.map(|(&index, row)| {
			let model = curves[index].model;
			let class = seed_class(model);
			let weight = 1.0 / (curves_per_model[&model] * models_on_side(class)) as f32;
			Sample { inputs: row, class, weight }
		})
		.collect();

	let mut held_out = vec![None; curves.len()];
	for fold in 0..FOLDS {
		let in_fold = |position: usize| curves[seeded[position]].site % FOLDS == fold;
		let training: Vec<Sample> = (0..samples.len()).filter(|&position| !in_fold(position)).map(|position| copy(&samples[position])).collect();
		let networks = fit_networks(&training, HELD_OUT_NETWORKS, fold as u64);
		for position in (0..samples.len()).filter(|&position| in_fold(position)) {
			held_out[seeded[position]] = Some(to_shares(&average_probabilities(&networks, samples[position].inputs)));
		}
	}
	let report = report(curves, seed, &seeded, &held_out, models_per_class);
	let model = KindModel { networks: fit_networks(&samples, NETWORKS, FOLDS as u64) };
	Some(Trained { model, held_out, report })
}

/// Each model's mean shares over its curves, held out for seed curves. None for a model with
/// no curves.
pub fn model_shares(trained: &Trained, curves: &[Curve], model_count: usize) -> Vec<Option<KindShares>> {
	let shares: Vec<KindShares> =
		curves.par_iter().zip(&trained.held_out).map(|(curve, held_out)| held_out.unwrap_or_else(|| trained.model.shares(curve.curve))).collect();
	mean_per_model(curves.iter().map(|curve| curve.model).zip(shares), model_count)
}

fn mean_per_model(shares: impl Iterator<Item = (usize, KindShares)>, model_count: usize) -> Vec<Option<KindShares>> {
	let mut sums = vec![([0.0f32; CLASSES], 0usize); model_count];
	for (model, each) in shares {
		sums[model].0.iter_mut().zip(each).for_each(|(sum, share)| *sum += share);
		sums[model].1 += 1;
	}
	sums.into_iter().map(|(sum, count)| (count > 0).then(|| sum.map(|value| value / count as f32))).collect()
}

fn copy<'a>(sample: &Sample<'a>) -> Sample<'a> {
	Sample { inputs: sample.inputs, class: sample.class, weight: sample.weight }
}

fn fit_networks(samples: &[Sample], count: u64, offset: u64) -> Vec<Network> {
	(0..count).map(|network| network_fit::fit(samples, CLASSES, SEED + offset * NETWORKS + network)).collect()
}

fn report(curves: &[Curve], seed: &[Option<Kind>], seeded: &[usize], held_out: &[Option<KindShares>], models_per_class: [usize; CLASSES]) -> Report {
	let class_of_model = |model: usize| class_of(seed[model].expect("seeded"));
	let mut curves_right = [0usize; CLASSES];
	let mut seed_curves = [0usize; CLASSES];
	for &index in seeded {
		let class = class_of_model(curves[index].model);
		let shares = held_out[index].expect("every seed curve is held out once");
		seed_curves[class] += 1;
		curves_right[class] += usize::from(highest(&shares) == class);
	}
	let per_model = mean_per_model(seeded.iter().map(|&index| (curves[index].model, held_out[index].expect("held out"))), seed.len());
	let mut models_right = [0usize; CLASSES];
	let (mut sure_models, mut sure_right) = (0usize, 0usize);
	let mut doubted = Vec::new();
	for (model, shares) in per_model.iter().enumerate().filter_map(|(model, shares)| Some((model, (*shares)?))) {
		let class = class_of_model(model);
		models_right[class] += usize::from(highest(&shares) == class);
		let in_ear = in_ear_share(&shares);
		if in_ear.max(1.0 - in_ear) >= MODEL_SURE_SHARE {
			sure_models += 1;
			sure_right += usize::from((in_ear >= 0.5) == (KINDS[class] != Kind::Headphones));
		}
		if shares[class] < SEED_DOUBT_SHARE {
			doubted.push((model, shares[class]));
		}
	}
	doubted.sort_by(|a, b| a.1.total_cmp(&b.1));
	let share = |right: [usize; CLASSES], total: [usize; CLASSES]| [0, 1, 2].map(|class| right[class] as f64 / total[class].max(1) as f64);
	Report {
		seed_models: models_per_class,
		seed_curves,
		models_right: share(models_right, models_per_class),
		curves_right: share(curves_right, seed_curves),
		sure_models,
		sure_right: sure_right as f64 / sure_models.max(1) as f64,
		doubted,
	}
}

pub fn highest(shares: &KindShares) -> usize {
	(0..CLASSES).max_by(|&a, &b| shares[a].total_cmp(&shares[b])).unwrap_or(0)
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::network_fit::Random;
	use eq_db::grid::GRID_POINTS;

	/// Each kind gets a strong peak in its own place, with plenty of noise.
	fn curve(kind: Kind, random: &mut Random) -> Vec<f32> {
		let peak = GRID_POINTS * (2 + class_of(kind)) / 5;
		(0..GRID_POINTS).map(|index| 10.0 * (-((index as f32 - peak as f32) / 20.0).powi(2)).exp() + 2.0 * random.normal()).collect()
	}

	#[test]
	fn learns_kinds_from_the_seed_and_flags_a_wrong_seed_label() {
		let mut random = Random(11);
		let mut rows = Vec::new();
		let mut seed = Vec::new();
		for model in 0..60 {
			let kind = KINDS[model % CLASSES];
			seed.push(Some(kind));
			for site in 0..5 {
				rows.push((model, site, curve(kind, &mut random)));
			}
		}
		// Model 60 is filed as headphones but measures like an in-ear.
		seed.push(Some(Kind::Headphones));
		for site in 0..5 {
			rows.push((60, site, curve(Kind::Iem, &mut random)));
		}
		let curves: Vec<Curve> = rows.iter().map(|(model, site, curve)| Curve { model: *model, site: *site, curve }).collect();
		let trained = train(&curves, &seed).expect("every kind is seeded");
		assert!(trained.report.models_right.iter().all(|&share| share > 0.95), "{:?}", trained.report.models_right);
		assert_eq!(trained.report.doubted.first().map(|(model, _)| *model), Some(60));
		assert_eq!(highest(&trained.model.shares(&curve(Kind::Earbuds, &mut random))), class_of(Kind::Earbuds));
	}
}

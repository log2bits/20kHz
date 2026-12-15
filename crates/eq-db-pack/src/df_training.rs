//! Trains the curve guesser. It learns raw measurements from every measurement whose site
//! states its rig, with the DF for that rig, and raw targets from every site target whose DF is
//! certain. Big sites would drown out small ones, so each site counts the same in total. That's
//! also how it's checked: each fifth of the sites is guessed by networks trained on the rest,
//! which is what a curve from somewhere new looks like.
//!
//! The other outputs are learned from made-up curves as well. A compensated measurement is a
//! real one with its DF taken off, some tilted the way sites show them. A made-up target is a
//! smooth preference shape, with a DF in it for a raw target and without for a compensated
//! one, and real targets with their DF off are compensated targets too. Unknown is speakers,
//! flat lines, noise, EQ peaks, impedance-like curves, and real curves turned upside down or
//! end to end. Each made-up class counts as much as an average DF does.
//!
//! IEMs and headphones share the networks, so the guess says which kind a curve is from. The
//! held-out guesses also set how sure it should sound, so its probabilities match how often
//! guesses at each level were right.
//!
//! Each DF within a kind counts the same as well. Without that, the few sites with 5128 IEMs
//! taught it they're rare, and it called them ISO 11904-1.
//!
//! Tried and dropped, scored that way: taking each DF off and picking the one that leaves the
//! most typical headphone, or the closest match to another measurement (14% to 58% right, as
//! rigs differ by much more than their DFs), nearest neighbors (78%), a linear model (79%),
//! bigger or deeper networks, dropout, and training on curves with random bass, tilt and
//! smoothing added. Before targets were outputs, one network for every kind of headphone got
//! 79% and separate IEM and headphone groups of 5 got 81%, against 73.5% for always the
//! commonest. Later, with cleaner labels, separate groups got 97%. Sharing networks for both
//! kinds got 92% with each DF tied to one kind, since headphones on an IEM coupler then had
//! no output, and 95% with an output per kind and DF. Weighting each kind the same got 96%. With JM-1 as its own
//! class and each DF counting the same, it got 81% of 5128 IEMs and 90% of 711 ones, where
//! before it learned no 5128 IEMs at all.
//!
//! Other architectures, held out by person in tools/rig-labels/context.py: a small CNN and
//! ROCKET's random convolutions with a linear model beat this network by about a point on a
//! curve alone (98.2% and 98.1% of IEMs against 97.1%, 91.7% and 90.7% of headphones against
//! 89.4%). ResNet, InceptionTime and boosted trees did no better. With the run's mix as the
//! prior the gap shrinks to under a point for IEMs and 1.5 points for headphones.

use std::collections::{BTreeMap, BTreeSet};

use eq_db::catalog::Category;
use eq_db::df_guess::{
	average_probabilities, category_share, inputs, only_category, only_measurements, sharpened, DfGuesser, GuessOutput, Network,
};
use eq_db::grid::GRID_POINTS;
use rayon::prelude::*;

use crate::compensation::Measured;
use crate::network_cache;
use crate::network_fit::{self, ClassSet, Random, Sample};

mod made_up;
mod scores;

use made_up::*;
use scores::*;

/// The check splits sites into this many folds and guesses each with networks trained on
/// the others.
const FOLDS: usize = 5;
const SEED: u64 = 0x005e_eddf;
/// Networks trained from different random starts, whose guesses are averaged.
const NETWORKS: u64 = 5;
/// Seed curves whose rig isn't known teach only the kind. Together they count this much
/// against all the curves whose rig is known.
const KIND_ONLY_SHARE: f32 = 1.0;
/// The class of an example that only says its kind, which has no one class.
const NO_SINGLE_CLASS: usize = usize::MAX;

/// One real curve in this many also becomes an already compensated example.
const COMPENSATED_EVERY: usize = 3;
/// Made-up curves of each kind, split into pretend sites this big so they spread over the folds.
const MADE_UP_TARGETS_PER_DF: usize = 1000;
const MADE_UP_COMPENSATED_TARGETS: usize = 2000;
const UNKNOWNS: usize = 8000;
const MADE_UP_PER_SITE: usize = 50;
/// Sharpness is searched over this range in these steps.
const SHARPNESS_RANGE: (f32, f32) = (0.3, 3.0);
const SHARPNESS_STEP: f32 = 0.05;
/// A curve gets the guesser's DF only when it's at least this sure. Below that it's left
/// without one, so the app can say it doesn't know rather than pass off a coin flip.
pub const MIN_GUESS_SURENESS: f32 = 0.7;
/// A guess is never shown as 100% sure, since even its surest guesses miss sometimes.
const MAX_SHOWN_SURENESS: u8 = 99;
/// A curve counts as the kind of headphone it's likelier to be.
const KIND_DECIDED_SHARE: f32 = 0.5;
/// How sure of a kind of headphone the report checks the app's upload prompt at.
const KIND_PROMPT_SHARES: [f32; 5] = [0.8, 0.9, 0.95, 0.98, 0.99];

/// A guess's probability as the percent the app shows.
pub fn shown_sureness(probability: f32) -> u8 {
	((probability * 100.0).round() as u8).min(MAX_SHOWN_SURENESS)
}

/// A site target whose DF is certain, to learn targets from. `df` is None for one with no DF
/// in it.
pub struct TrainingTarget {
	pub site: usize,
	pub category: Category,
	pub curve: Vec<f32>,
	pub df: Option<u32>,
}

/// What's known of a measurement's kind, parallel to the measurements.
#[derive(Debug, Clone, Copy)]
pub struct KindInfo {
	/// Its product family, so held-out guesses can be scored per product.
	pub family: usize,
	/// Its kind from the checked seed, which lets a seed curve without a DF still teach its kind.
	pub seed: Option<Category>,
}

#[derive(Clone, Copy, PartialEq)]
enum Source {
	/// A real measurement whose DF is known, by index.
	Measurement(usize),
	/// A real measurement whose DF isn't known, teaching only its seed kind, by index.
	KindOnly(usize),
	Target,
	MadeUp,
}

struct Example {
	inputs: Vec<f32>,
	/// The kind of headphone, for real curves.
	category: Option<Category>,
	/// The class reports score it against, or `NO_SINGLE_CLASS`.
	class: usize,
	/// The classes training rewards it for.
	allowed: ClassSet,
	site: usize,
	source: Source,
	weight: f32,
}

/// A kind of headphone and a DF it's measured with, as the guesser names DFs.
type Field = (Category, u32);

/// Where each kind of output sits among the networks' outputs: a raw measurement per field, a
/// raw target per field, then the three without a DF.
struct Classes {
	fields: Vec<Field>,
}

impl Classes {
	fn target(&self, field: usize) -> usize {
		self.fields.len() + field
	}
	fn compensated_measurement(&self) -> usize {
		2 * self.fields.len()
	}
	fn compensated_target(&self) -> usize {
		2 * self.fields.len() + 1
	}
	fn unknown(&self) -> usize {
		2 * self.fields.len() + 2
	}
	fn count(&self) -> usize {
		2 * self.fields.len() + 3
	}
	fn is_measurement(&self, class: usize) -> bool {
		class < self.fields.len()
	}
	fn is_target(&self, class: usize) -> bool {
		(self.fields.len()..2 * self.fields.len()).contains(&class) || class == self.compensated_target()
	}
}

/// One sureness bin, from held-out guesses of real curves.
pub struct CalibrationBin {
	pub from: f32,
	pub to: f32,
	pub curves: usize,
	/// The average probability it gave its guess.
	pub said: f64,
	/// The share of those guesses that were right.
	pub right: f64,
}

pub struct Training {
	pub guesser: DfGuesser,
	pub examples: usize,
	/// Held out, each site counting the same, for real raw measurements: the share guessed
	/// right among the outputs for a measurement of their kind, as the pack guesses them, and
	/// among every output, as an upload of unknown kind is guessed.
	pub held_out_accuracy: f64,
	pub kind_blind_accuracy: f64,
	/// The same for always guessing the commonest DF.
	pub commonest_accuracy: f64,
	/// Held out, the share of real measurements and of real raw targets put down as the right
	/// kind of headphone.
	pub measurement_kind_right: f64,
	pub target_kind_right: f64,
	/// Held out, the share of real targets called a target of any kind, and of real raw targets
	/// given the right DF.
	pub targets_found: f64,
	pub target_dfs_right: f64,
	/// Held out, the share of each made-up kind of curve called that.
	pub compensated_measurements_found: f64,
	pub compensated_targets_found: f64,
	pub unknowns_found: f64,
	/// Held out, the share of real raw measurements called something other than a raw
	/// measurement, among the outputs for a measurement of their kind and among every output.
	pub false_alarms: f64,
	pub kind_blind_false_alarms: f64,
	pub real_targets: usize,
	/// Held out, per kind of headphone and sureness, as the app's upload check sees real raw
	/// measurements: the share sure enough of their own kind to be moved there from the other
	/// workspace, and the share sure enough of the other kind to be asked to move when they
	/// shouldn't.
	pub kind_prompts: Vec<(Category, f32, f64, f64)>,
	/// Held out, each real raw measurement by index, with how likely the guess says the other
	/// kind of headphone is, to find measurements filed under the wrong kind.
	pub other_kind_shares: Vec<(usize, f32)>,
	pub calibration: Vec<CalibrationBin>,
	/// Held out, the share of real raw curves sure enough to get a DF, and the share of those
	/// it got right, each site counting the same.
	pub sure_enough: f64,
	pub sure_enough_right: f64,
	/// Per kind of headphone and DF, how many of its sites got it back with their
	/// measurements' guesses averaged, as the guesser fills in a site, and how many sites
	/// there were.
	pub sites_right: Vec<(Category, u32, usize, usize)>,
	/// Sites whose averaged guess missed, with the DF they take off and the DF guessed.
	pub sites_missed: Vec<(usize, u32, u32)>,
	/// Per kind of headphone, held out: for each DF taken off, the share of its curves given
	/// each output, each site counting the same. Rows are DFs in `guesser.outputs` order.
	pub confusion: Vec<Confusion>,
	/// Real curves guessed by networks that never saw their site.
	pub kind_by_site: Vec<KindHeldOut>,
}

/// One real curve's in-ear share from networks that never saw it.
#[derive(Debug, Clone, Copy)]
pub struct KindHeldOut {
	pub measurement: usize,
	pub in_ear_share: f32,
}

pub struct Confusion {
	pub category: Category,
	pub rows: Vec<Vec<f64>>,
	pub curves: Vec<usize>,
}

/// One held-out guess.
#[derive(Clone)]
struct HeldOut {
	class: usize,
	allowed: ClassSet,
	site: usize,
	category: Option<Category>,
	source: Source,
	weight: f32,
	/// Calibrated, over every output.
	probabilities: Vec<f32>,
	/// The same over the outputs that fit what's known about the curve: its kind of headphone,
	/// and for a real measurement, that it's a measurement.
	as_kind: Vec<f32>,
}

/// Real curves with the class the guesser learns for them, the made-up ones, and what the
/// networks output.
struct Prepared {
	classes: Classes,
	outputs: Vec<GuessOutput>,
	examples: Vec<Example>,
}

/// The measurements with a DF in `measurement_df` and `targets`, as training examples, plus
/// seed measurements without one, which teach only their kind. Each DF is the one the guesser
/// names for it, so DFs that look the same on a curve share one. A measurement outside the seed
/// keeps its site's kind, since sites file 99.4% of seed models right. None when fewer than two
/// DFs have measurements.
fn prepare(
	measured: &[Measured],
	measurement_df: &[Option<u32>],
	kind_info: &[KindInfo],
	df_curves: &[Vec<f32>],
	targets: &[TrainingTarget],
) -> Option<Prepared> {
	let on_grid = || measured.iter().zip(measurement_df).zip(kind_info).enumerate().filter(|(_, ((entry, _), _))| is_on_grid(entry.curve));
	let labeled: Vec<Labeled> = on_grid()
		.filter_map(|(measurement, ((entry, df), _))| {
			let df = (*df)?;
			Some(Labeled { measurement, entry, df })
		})
		.collect();
	let fields: Vec<Field> =
		labeled.iter().map(|label| (label.entry.category, label.df)).collect::<BTreeSet<Field>>().into_iter().collect();
	if fields.len() < 2 {
		return None;
	}
	let kind_only: Vec<KindOnly> = on_grid()
		.filter(|(_, ((_, df), _))| df.is_none())
		.filter_map(|(measurement, ((entry, _), info))| {
			let kind = info.seed?;
			let allowed = ClassSet::of(fields.iter().enumerate().filter(|(_, field)| field.0 == kind).map(|(class, _)| class));
			(!allowed.is_empty()).then_some(KindOnly { measurement, entry, kind, allowed })
		})
		.collect();
	let outputs: Vec<GuessOutput> = fields
		.iter()
		.map(|&(category, df)| GuessOutput::Measurement { df, category })
		.chain(fields.iter().map(|&(category, df)| GuessOutput::Target { df, category }))
		.chain([GuessOutput::CompensatedMeasurement, GuessOutput::CompensatedTarget, GuessOutput::Unknown])
		.collect();
	let classes = Classes { fields };
	let mut examples = examples(&labeled, targets, &classes, df_curves);
	set_weights(&mut examples, &classes);
	let with_rig_total: f32 =
		examples.iter().filter(|example| matches!(example.source, Source::Measurement(_))).map(|example| example.weight).sum();
	let mut kind_examples = kind_only_examples(&kind_only);
	set_kind_only_weights(&mut kind_examples, with_rig_total);
	// The kind-only curves add to the raw measurements, so the other classes grow with them to
	// keep their share.
	for example in examples.iter_mut().filter(|example| !classes.is_measurement(example.class)) {
		example.weight *= 1.0 + KIND_ONLY_SHARE;
	}
	examples.extend(kind_examples);
	Some(Prepared { classes, outputs, examples })
}

/// A seed measurement without a DF.
struct KindOnly<'a> {
	measurement: usize,
	entry: &'a Measured<'a>,
	kind: Category,
	allowed: ClassSet,
}

fn kind_only_examples(kind_only: &[KindOnly]) -> Vec<Example> {
	kind_only
		.iter()
		.map(|each| Example {
			inputs: inputs(each.entry.curve),
			category: Some(each.kind),
			class: NO_SINGLE_CLASS,
			allowed: each.allowed,
			site: each.entry.site,
			source: Source::KindOnly(each.measurement),
			weight: 0.0,
		})
		.collect()
}

/// Like the curves with a known rig: each site counts the same, then each kind. Then the whole
/// group is scaled to `KIND_ONLY_SHARE` of `with_rig_total`.
fn set_kind_only_weights(examples: &mut [Example], with_rig_total: f32) {
	let mut site_counts: BTreeMap<usize, usize> = BTreeMap::new();
	examples.iter().for_each(|example| *site_counts.entry(example.site).or_default() += 1);
	examples.iter_mut().for_each(|example| example.weight = 1.0 / site_counts[&example.site] as f32);
	let mut kind_totals: BTreeMap<Category, f32> = BTreeMap::new();
	examples.iter().for_each(|example| *kind_totals.entry(example.category.expect("seeded")).or_default() += example.weight);
	examples.iter_mut().for_each(|example| example.weight /= kind_totals[&example.category.expect("seeded")]);
	let total: f32 = examples.iter().map(|example| example.weight).sum();
	examples.iter_mut().for_each(|example| example.weight *= KIND_ONLY_SHARE * with_rig_total / total.max(f32::MIN_POSITIVE));
}

fn is_on_grid(curve: &[f32]) -> bool {
	curve.len() == GRID_POINTS && curve.iter().all(|value| value.is_finite())
}

struct Labeled<'a> {
	measurement: usize,
	entry: &'a Measured<'a>,
	df: u32,
}

/// Every example guessed by networks that never saw its site, before calibration. The trust
/// check reads these for the stated DFs, and training reuses them for the curves it keeps.
pub struct CrossValidation {
	prepared: Prepared,
	measurement_df: Vec<Option<u32>>,
	held_out: Vec<HeldOut>,
}

/// Cross-validates the measurements with a DF in `measurement_df`, and `targets`. None when
/// fewer than two DFs have measurements.
pub fn cross_validate(
	measured: &[Measured],
	measurement_df: &[Option<u32>],
	kind_info: &[KindInfo],
	df_curves: &[Vec<f32>],
	targets: &[TrainingTarget],
) -> Option<CrossValidation> {
	let prepared = prepare(measured, measurement_df, kind_info, df_curves, targets)?;
	let held_out = guess_by_site(&prepared);
	Some(CrossValidation { prepared, measurement_df: measurement_df.to_vec(), held_out })
}

fn guess_by_site(prepared: &Prepared) -> Vec<HeldOut> {
	guess_by_fold(prepared, |example| example.site % FOLDS, NETWORKS)
}

/// Fits the sharpness on held-out guesses and applies it.
fn calibrated(mut held_out: Vec<HeldOut>, prepared: &Prepared) -> (Vec<HeldOut>, f32) {
	let sharpness = fitted_sharpness(held_out.iter(), &prepared.outputs);
	calibrate(&mut held_out, prepared, sharpness);
	(held_out, sharpness)
}

/// The earlier held-out guesses that still stand for `prepared`: every one, less real curves
/// whose DF changed or went, so their old label doesn't score them. None when the outputs
/// changed, as when a DF lost all its curves.
fn reusable(earlier: &CrossValidation, prepared: &Prepared, measurement_df: &[Option<u32>]) -> Option<Vec<HeldOut>> {
	if earlier.prepared.outputs != prepared.outputs {
		return None;
	}
	let still_labeled = |guess: &&HeldOut| match guess.source {
		Source::Measurement(measurement) => measurement_df[measurement] == earlier.measurement_df[measurement],
		_ => true,
	};
	Some(earlier.held_out.iter().filter(still_labeled).cloned().collect())
}

/// Every example guessed by networks trained on the other folds, before calibration.
fn guess_by_fold(prepared: &Prepared, fold_of: impl Fn(&Example) -> usize + Sync, networks: u64) -> Vec<HeldOut> {
	let guess_fold = |fold: usize| -> Vec<HeldOut> {
		let in_fold = |example: &&Example| fold_of(example) == fold;
		let training: Vec<&Example> = prepared.examples.iter().filter(|example| !in_fold(example)).collect();
		let networks = fit_networks(&training, prepared.classes.count(), networks);
		prepared
			.examples
			.par_iter()
			.filter(in_fold)
			.map(|example| HeldOut {
				class: example.class,
				allowed: example.allowed,
				site: example.site,
				category: example.category,
				source: example.source,
				weight: example.weight,
				probabilities: average_probabilities(&networks, &example.inputs),
				as_kind: Vec::new(),
			})
			.collect()
	};
	(0..FOLDS).into_par_iter().flat_map_iter(guess_fold).collect()
}

fn calibrate(held_out: &mut [HeldOut], prepared: &Prepared, sharpness: f32) {
	for guess in held_out {
		guess.probabilities = sharpened(&guess.probabilities, sharpness);
		guess.as_kind = match (guess.category, guess.source) {
			(Some(category), Source::Measurement(_)) => only_measurements(&guess.probabilities, &prepared.outputs, category),
			(Some(category), _) => only_category(&guess.probabilities, &prepared.outputs, category),
			(None, _) => guess.probabilities.clone(),
		};
	}
}

/// Each real curve's in-ear share among the held-out guesses.
fn kind_held_out(held_out: &[HeldOut], outputs: &[GuessOutput]) -> Vec<KindHeldOut> {
	held_out
		.iter()
		.filter_map(|guess| {
			let (Source::Measurement(measurement) | Source::KindOnly(measurement)) = guess.source else { return None };
			let in_ear_share = category_share(&guess.probabilities, outputs, Category::Iem)?;
			Some(KindHeldOut { measurement, in_ear_share })
		})
		.collect()
}

/// What networks that never saw a measurement's site make of it, for every measurement with a
/// stated DF, to check those DFs against.
pub struct HeldOutGuesses {
	pub outputs: Vec<GuessOutput>,
	/// Per measurement, calibrated probabilities of each output that fits a measurement of its kind.
	pub probabilities: Vec<Option<Vec<f32>>>,
	/// The share of raw curves guessed right, each site counting the same.
	pub accuracy: f64,
}

pub fn held_out_guesses(cross_validation: &CrossValidation) -> HeldOutGuesses {
	let (held_out, _) = calibrated(cross_validation.held_out.clone(), &cross_validation.prepared);
	let mut probabilities = vec![None; cross_validation.measurement_df.len()];
	let mut real_guesses = Vec::new();
	for guess in &held_out {
		if let Source::Measurement(measurement) = guess.source {
			probabilities[measurement] = Some(guess.as_kind.clone());
			real_guesses.push(guess);
		}
	}
	let accuracy = site_accuracy(&real_guesses, |guess| highest(&guess.as_kind));
	HeldOutGuesses { outputs: cross_validation.prepared.outputs.clone(), probabilities, accuracy }
}

/// Learns from the measurements with a DF in `measurement_df` and from `targets`. `df_curves`
/// are the DFs, as both index them. None when fewer than two DFs have measurements.
pub fn train(
	earlier: Option<&CrossValidation>,
	measured: &[Measured],
	measurement_df: &[Option<u32>],
	kind_info: &[KindInfo],
	df_curves: &[Vec<f32>],
	targets: &[TrainingTarget],
) -> Option<Training> {
	let prepared = prepare(measured, measurement_df, kind_info, df_curves, targets)?;
	let raw = earlier.and_then(|earlier| reusable(earlier, &prepared, measurement_df)).unwrap_or_else(|| guess_by_site(&prepared));
	let (held_out, sharpness) = calibrated(raw, &prepared);
	let kind_by_site = kind_held_out(&held_out, &prepared.outputs);
	let Prepared { classes, outputs, examples } = prepared;
	let from = |wanted: Source| -> Vec<&HeldOut> { held_out.iter().filter(|guess| guess.source == wanted).collect() };
	let real_guesses: Vec<&HeldOut> = held_out.iter().filter(|guess| matches!(guess.source, Source::Measurement(_))).collect();
	let target_guesses = from(Source::Target);
	let raw_target_guesses: Vec<&HeldOut> =
		target_guesses.iter().copied().filter(|guess| guess.class != classes.compensated_target()).collect();
	let made_up = from(Source::MadeUp);
	let found = |wanted: &dyn Fn(usize) -> bool| {
		share_right(made_up.iter().copied().filter(|guess| wanted(guess.class)), |guess| highest(&guess.probabilities))
	};
	let kind_right = |guess: &HeldOut| {
		guess.category.is_some_and(|category| {
			category_share(&guess.probabilities, &outputs, category).is_some_and(|share| share > KIND_DECIDED_SHARE)
		})
	};
	let alarm_share = |probabilities: &dyn Fn(&HeldOut) -> &[f32]| {
		real_guesses.iter().filter(|guess| !classes.is_measurement(highest(probabilities(guess)))).count() as f64
			/ real_guesses.len().max(1) as f64
	};
	let false_alarms = alarm_share(&|guess| &guess.as_kind);
	let kind_blind_false_alarms = alarm_share(&|guess| &guess.probabilities);
	let commonest = commonest_class(&examples.iter().filter(|example| classes.is_measurement(example.class)).collect::<Vec<_>>());
	let df_count = classes.fields.len();
	let SiteResults { right: sites_right, missed: sites_missed } = site_results(&real_guesses, &classes.fields);
	let (sure_enough, sure_enough_right) = sure_enough(&real_guesses, df_count);
	let confusion = [Category::Iem, Category::Headphones]
		.into_iter()
		.map(|category| confusion(&real_guesses, category, df_count, outputs.len()))
		.collect();

	let looks_measured_as = |guess: &HeldOut, kind: Category, sureness: f32| {
		let top = guess.probabilities.iter().zip(&outputs).max_by(|a, b| a.0.total_cmp(b.0));
		top.is_some_and(|(_, output)| output.df().is_some())
			&& category_share(&guess.probabilities, &outputs, kind).is_some_and(|share| share >= sureness)
	};
	let kind_prompts = [Category::Iem, Category::Headphones]
		.into_iter()
		.flat_map(|category| KIND_PROMPT_SHARES.map(|sureness| (category, sureness)))
		.map(|(category, sureness)| {
			let other = if category == Category::Iem { Category::Headphones } else { Category::Iem };
			let of_kind: Vec<&HeldOut> = real_guesses.iter().copied().filter(|guess| guess.category == Some(category)).collect();
			let caught = site_share(&of_kind, |guess| looks_measured_as(guess, category, sureness));
			let wrongly = site_share(&of_kind, |guess| looks_measured_as(guess, other, sureness));
			(category, sureness, caught, wrongly)
		})
		.collect();
	let other_kind_shares = real_guesses
		.iter()
		.filter_map(|guess| {
			let (Source::Measurement(measurement), Some(category)) = (guess.source, guess.category) else { return None };
			let other = if category == Category::Iem { Category::Headphones } else { Category::Iem };
			Some((measurement, category_share(&guess.probabilities, &outputs, other)?))
		})
		.collect();
	let measurement_kind_right = site_share(&real_guesses, kind_right);
	let target_kind_right = site_share(&raw_target_guesses, kind_right);
	let all: Vec<&Example> = examples.iter().collect();
	let networks = fit_networks(&all, classes.count(), NETWORKS);
	Some(Training {
		guesser: DfGuesser { outputs, networks, sharpness },
		examples: examples.len(),
		held_out_accuracy: site_accuracy(&real_guesses, |guess| highest(&guess.as_kind)),
		kind_blind_accuracy: site_accuracy(&real_guesses, |guess| highest(&guess.probabilities)),
		commonest_accuracy: site_accuracy(&real_guesses, |_| commonest),
		measurement_kind_right,
		target_kind_right,
		targets_found: site_share(&target_guesses, |guess| classes.is_target(highest(&guess.probabilities))),
		target_dfs_right: site_accuracy(&raw_target_guesses, |guess| highest(&guess.as_kind)),
		compensated_measurements_found: found(&|class| class == classes.compensated_measurement()),
		compensated_targets_found: found(&|class| class == classes.compensated_target()),
		unknowns_found: found(&|class| class == classes.unknown()),
		false_alarms,
		kind_blind_false_alarms,
		kind_prompts,
		other_kind_shares,
		real_targets: target_guesses.len(),
		calibration: calibration(&real_guesses),
		sure_enough,
		sure_enough_right,
		sites_right,
		sites_missed,
		confusion,
		kind_by_site,
	})
}

/// Real curves with their class, plus the made-up ones. Pretend site numbers come in blocks
/// that are whole numbers of folds, so a curve made from a real one keeps that one's fold.
fn examples(labeled: &[Labeled], targets: &[TrainingTarget], classes: &Classes, df_curves: &[Vec<f32>]) -> Vec<Example> {
	let class_of: BTreeMap<Field, usize> = classes.fields.iter().enumerate().map(|(class, &field)| (field, class)).collect();
	let highest_site = labeled.iter().map(|label| label.entry.site).chain(targets.iter().map(|target| target.site)).max().unwrap_or(0);
	let site_block = highest_site.div_ceil(FOLDS) * FOLDS + FOLDS;
	let (compensated_block, target_block, made_up_block) = (site_block, 2 * site_block, 3 * site_block);
	let mut random = Random(SEED ^ 0xfab1_ca7e);
	let mut examples = Vec::new();
	let real = |curve: &[f32], category: Category, class: usize, site: usize, source: Source| Example {
		inputs: inputs(curve),
		category: Some(category),
		class,
		allowed: ClassSet::one(class),
		site,
		source,
		weight: 0.0,
	};

	for (index, label) in labeled.iter().enumerate() {
		let entry = label.entry;
		let class = class_of[&(entry.category, label.df)];
		examples.push(real(entry.curve, entry.category, class, entry.site, Source::Measurement(label.measurement)));
		if index % COMPENSATED_EVERY == 0 {
			let curve = compensated(entry.curve, &df_curves[label.df as usize], &mut random);
			examples.push(real(&curve, entry.category, classes.compensated_measurement(), entry.site + compensated_block, Source::MadeUp));
		}
	}

	for target in targets.iter().filter(|target| is_on_grid(&target.curve)) {
		let site = target.site + target_block;
		match target.df {
			Some(df) => {
				let Some(&field) = class_of.get(&(target.category, df)) else { continue };
				examples.push(real(&target.curve, target.category, classes.target(field), site, Source::Target));
				let without_df: Vec<f32> = target.curve.iter().zip(&df_curves[df as usize]).map(|(value, field)| value - field).collect();
				examples.push(real(&without_df, target.category, classes.compensated_target(), site, Source::MadeUp));
			}
			None => examples.push(real(&target.curve, target.category, classes.compensated_target(), site, Source::Target)),
		}
	}

	let mut made_up_count = 0;
	let mut made_up = |curve: Vec<f32>, class: usize, examples: &mut Vec<Example>| {
		examples.push(Example {
			inputs: inputs(&curve),
			category: None,
			class,
			allowed: ClassSet::one(class),
			site: made_up_block + made_up_count / MADE_UP_PER_SITE,
			source: Source::MadeUp,
			weight: 0.0,
		});
		made_up_count += 1;
	};
	for (field, &(_, df)) in classes.fields.iter().enumerate() {
		for _ in 0..MADE_UP_TARGETS_PER_DF {
			let shape = preference_shape(&mut random);
			made_up(
				shape.iter().zip(&df_curves[df as usize]).map(|(shape, field)| shape + field).collect(),
				classes.target(field),
				&mut examples,
			);
		}
	}
	for _ in 0..MADE_UP_COMPENSATED_TARGETS {
		made_up(preference_shape(&mut random), classes.compensated_target(), &mut examples);
	}
	for _ in 0..UNKNOWNS {
		let source = labeled[(random.next() % labeled.len() as u64) as usize].entry.curve;
		made_up(unknown_curve(source, &mut random), classes.unknown(), &mut examples);
	}
	examples
}

/// Each site counts the same in total, and then each kind of headphone, so the many IEM sites
/// don't drown out the headphone ones in the networks they share. Then each class that isn't a
/// raw measurement counts as much as an average raw one does.
fn set_weights(examples: &mut [Example], classes: &Classes) {
	let mut site_counts: BTreeMap<usize, usize> = BTreeMap::new();
	examples.iter().for_each(|example| *site_counts.entry(example.site).or_default() += 1);
	examples.iter_mut().for_each(|example| example.weight = 1.0 / site_counts[&example.site] as f32);
	let mut kind_totals: BTreeMap<Category, f32> = BTreeMap::new();
	for example in examples.iter().filter(|example| matches!(example.source, Source::Measurement(_))) {
		*kind_totals.entry(example.category.expect("real measurements have a kind")).or_default() += example.weight;
	}
	let average_kind = kind_totals.values().sum::<f32>() / kind_totals.len().max(1) as f32;
	for example in examples.iter_mut().filter(|example| matches!(example.source, Source::Measurement(_))) {
		example.weight *= average_kind / kind_totals[&example.category.expect("real measurements have a kind")];
	}
	// Then each DF within a kind counts the same, so a rig few sites use, like the 5128 for
	// IEMs, isn't guessed as the common one just for being rare.
	let mut class_totals: BTreeMap<usize, f32> = BTreeMap::new();
	examples
		.iter()
		.filter(|example| classes.is_measurement(example.class))
		.for_each(|example| *class_totals.entry(example.class).or_default() += example.weight);
	let mut kind_classes: BTreeMap<Category, usize> = BTreeMap::new();
	class_totals.keys().for_each(|&class| *kind_classes.entry(classes.fields[class].0).or_default() += 1);
	for example in examples.iter_mut().filter(|example| classes.is_measurement(example.class)) {
		let kind = classes.fields[example.class].0;
		example.weight *= average_kind / kind_classes[&kind] as f32 / class_totals[&example.class];
	}
	let mut totals: BTreeMap<usize, f32> = BTreeMap::new();
	examples.iter().for_each(|example| *totals.entry(example.class).or_default() += example.weight);
	let measurement_totals: Vec<f32> =
		totals.iter().filter(|(class, _)| classes.is_measurement(**class)).map(|(_, total)| *total).collect();
	let average_df = measurement_totals.iter().sum::<f32>() / measurement_totals.len().max(1) as f32;
	for example in examples.iter_mut().filter(|example| !classes.is_measurement(example.class)) {
		example.weight *= average_df / totals[&example.class];
	}
}

fn fit_networks(examples: &[&Example], classes: usize, count: u64) -> Vec<Network> {
	(0..count).into_par_iter().map(|seed| fit(examples, classes, SEED + seed)).collect()
}

/// The sharpness that makes held-out guesses likeliest as they're used, weighting them as in
/// training: a real measurement among its kind's outputs, since that's how its DF is guessed,
/// and anything else over its allowed classes. Kind has its own calibration.
fn fitted_sharpness<'a>(guesses: impl Iterator<Item = &'a HeldOut> + Clone, outputs: &[GuessOutput]) -> f32 {
	let (from, to) = SHARPNESS_RANGE;
	let steps = ((to - from) / SHARPNESS_STEP).round() as usize;
	let loss = |sharpness: f32| -> f64 {
		guesses
			.clone()
			.map(|guess| {
				let sharper = sharpened(&guess.probabilities, sharpness);
				let likelihood = match (guess.source, guess.category) {
					(Source::Measurement(_), Some(category)) => only_measurements(&sharper, outputs, category)[guess.class],
					_ => sharper
						.iter()
						.enumerate()
						.filter(|(class, _)| guess.allowed.contains(*class))
						.map(|(_, probability)| probability)
						.sum(),
				};
				-(guess.weight as f64) * (likelihood as f64).max(1e-9).ln()
			})
			.sum()
	};
	(0..=steps).map(|step| from + step as f32 * SHARPNESS_STEP).min_by(|&a, &b| loss(a).total_cmp(&loss(b))).unwrap_or(1.0)
}

/// Per measurement without a DF, the guesser's calibrated probabilities of each output that
/// fits a measurement of its kind of headphone.
pub fn probabilities(guesser: &DfGuesser, measured: &[Measured], measurement_df: &[Option<u32>]) -> Vec<Option<Vec<f32>>> {
	measured
		.par_iter()
		.zip(measurement_df)
		.map(|(entry, df)| {
			(df.is_none() && is_on_grid(entry.curve)).then(|| guesser.measurement_probabilities(entry.curve, entry.category))
		})
		.collect()
}

/// The DF these probabilities name and how sure they are, when the likeliest output is a raw
/// measurement at `MIN_GUESS_SURENESS` or more.
pub fn sure_df(outputs: &[GuessOutput], probabilities: &[f32]) -> Option<(u32, f32)> {
	let best = highest(probabilities);
	match outputs[best] {
		GuessOutput::Measurement { df, .. } if probabilities[best] >= MIN_GUESS_SURENESS => Some((df, probabilities[best])),
		_ => None,
	}
}

/// The sites whose measurements without a DF mostly look like something other than raw
/// measurements, with the guesser's probabilities summed over those measurements.
pub fn flag_sites(
	guesser: &DfGuesser,
	measured: &[Measured],
	measurement_df: &[Option<u32>],
	site_count: usize,
) -> Vec<(usize, GuessOutput)> {
	let guesses: Vec<(usize, Vec<f32>)> = measured
		.par_iter()
		.zip(measurement_df)
		.filter(|(entry, df)| df.is_none() && is_on_grid(entry.curve))
		.map(|(entry, _)| (entry.site, guesser.measurement_probabilities(entry.curve, entry.category)))
		.collect();
	let mut sums: Vec<Vec<f32>> = vec![Vec::new(); site_count];
	for (site, probabilities) in guesses {
		let sum = &mut sums[site];
		sum.resize(probabilities.len(), 0.0);
		sum.iter_mut().zip(probabilities).for_each(|(total, probability)| *total += probability);
	}
	sums.iter()
		.enumerate()
		.filter(|(_, sum)| !sum.is_empty())
		.map(|(site, sum)| (site, guesser.outputs[highest(sum)]))
		.filter(|(_, likeliest)| !matches!(likeliest, GuessOutput::Measurement { .. }))
		.collect()
}

fn fit(examples: &[&Example], classes: usize, seed: u64) -> Network {
	let samples: Vec<Sample> =
		examples.iter().map(|example| Sample { inputs: &example.inputs, allowed: example.allowed, weight: example.weight }).collect();
	network_cache::fit_or_load(&samples, classes, seed, || network_fit::fit(&samples, classes, seed))
}

fn highest(values: &[f32]) -> usize {
	(0..values.len()).max_by(|&a, &b| values[a].total_cmp(&values[b])).unwrap_or(0)
}

fn commonest_class(examples: &[&Example]) -> usize {
	let mut totals: BTreeMap<usize, f32> = BTreeMap::new();
	examples.iter().for_each(|example| *totals.entry(example.class).or_default() += example.weight);
	totals.into_iter().max_by(|a, b| a.1.total_cmp(&b.1).then(b.0.cmp(&a.0))).map_or(0, |(class, _)| class)
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::grid::frequency_at;

	/// Two rigs whose couplers resonate an octave apart, with headphones that vary a lot more
	/// than that in bass and tilt.
	fn rig_curve(resonance_hz: f64, random: &mut Random) -> Vec<f32> {
		let (bass, tilt) = (6.0 * random.normal(), 2.0 * random.normal());
		(0..GRID_POINTS)
			.map(|index| {
				let octaves = octaves_from_1k(index);
				let resonance = (frequency_at(index) / resonance_hz).log2() as f32;
				bass * (-octaves - 2.0).max(0.0) + tilt * octaves + 8.0 * (-resonance * resonance * 8.0).exp()
			})
			.collect()
	}

	#[test]
	fn learns_a_rig_from_where_its_resonance_sits() {
		let mut random = Random(7);
		let example = |class: usize, random: &mut Random| Example {
			inputs: inputs(&rig_curve(if class == 0 { 4000.0 } else { 8000.0 }, random)),
			category: Some(Category::Iem),
			class,
			allowed: ClassSet::one(class),
			site: class,
			source: Source::MadeUp,
			weight: 1.0,
		};
		let training: Vec<Example> = (0..400).map(|index| example(index % 2, &mut random)).collect();
		let network = fit(&training.iter().collect::<Vec<_>>(), 2, SEED);
		let guesser = DfGuesser {
			outputs: vec![
				GuessOutput::Measurement { df: 10, category: Category::Iem },
				GuessOutput::Measurement { df: 20, category: Category::Iem },
			],
			networks: vec![network],
			sharpness: 1.0,
		};
		let checks: Vec<Example> = (0..100).map(|index| example(index % 2, &mut random)).collect();
		let right = checks.iter().filter(|check| highest(&average_probabilities(&guesser.networks, &check.inputs)) == check.class).count();
		assert!(right >= 95, "{right} of 100");

		let unlabeled: Vec<Vec<f32>> = (0..10).map(|_| rig_curve(8000.0, &mut random)).collect();
		let measured: Vec<Measured> = unlabeled.iter().map(|curve| Measured { site: 1, category: Category::Iem, curve }).collect();
		let probabilities = probabilities(&guesser, &measured, &vec![None; measured.len()]);
		let guesses: Vec<Option<(u32, f32)>> =
			probabilities.iter().map(|each| each.as_deref().and_then(|each| sure_df(&guesser.outputs, each))).collect();
		assert!(guesses.iter().all(|guess| guess.is_some_and(|(df, _)| df == 20)), "these curves are the second rig's");
	}

	#[test]
	fn made_up_curves_fit_the_grid() {
		let mut random = Random(3);
		let real = rig_curve(4000.0, &mut random);
		for _ in 0..200 {
			assert!(is_on_grid(&unknown_curve(&real, &mut random)));
			assert!(is_on_grid(&preference_shape(&mut random)));
		}
		let flat_df = vec![1.0; GRID_POINTS];
		assert!(compensated(&real, &flat_df, &mut random).iter().all(|value| value.is_finite()));
	}

	#[test]
	fn sharpness_makes_overconfident_guesses_humbler() {
		// Says 90% every time but is right only 70% of the time.
		let guesses: Vec<HeldOut> = (0..100)
			.map(|index| HeldOut {
				class: usize::from(index % 10 >= 7),
				allowed: ClassSet::one(usize::from(index % 10 >= 7)),
				site: 0,
				category: None,
				source: Source::MadeUp,
				weight: 1.0,
				probabilities: vec![0.9, 0.1],
				as_kind: Vec::new(),
			})
			.collect();
		let outputs = [GuessOutput::Unknown, GuessOutput::CompensatedTarget];
		let sharpness = fitted_sharpness(guesses.iter(), &outputs);
		let said = sharpened(&[0.9, 0.1], sharpness)[0];
		assert!((said - 0.7).abs() < 0.05, "sharpness {sharpness} says {said}");
	}
}

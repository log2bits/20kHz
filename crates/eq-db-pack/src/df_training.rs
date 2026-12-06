//! Trains the DF guesser on every measurement from a site that states its rig, with the DF
//! for that rig, then guesses a DF for each site that doesn't. Big sites would drown out small
//! ones, so each site counts the same in total. That's also how it's checked: each fifth of
//! the sites is guessed by networks trained on the rest, which is what a curve from somewhere
//! new looks like.
//!
//! It also learns two outputs from made-up curves. "Already compensated" is real curves with
//! their DF taken off, some tilted the way sites show them. "Not a measurement" is flat lines,
//! noise, smooth made-up shapes like targets and EQ curves, impedance-like curves, and real
//! curves turned upside down or end to end. Those count as much as an average DF does.
//!
//! The held-out guesses also set how sure each group should sound, so its probabilities match
//! how often guesses at each level were right.
//!
//! Tried and dropped, scored that way: taking each DF off and picking the one that leaves the
//! most typical headphone, or the closest match to another measurement (14% to 58% right, as
//! rigs differ by much more than their DFs), nearest neighbors (78%), a linear model (79%),
//! bigger or deeper networks, dropout, and training on curves with random bass, tilt and
//! smoothing added. One network for every kind of headphone got 79%. Separate IEM and
//! headphone groups of 5 got 81%, against 73.5% for always the commonest.

use std::collections::{BTreeSet, HashMap};

use eq_db::catalog::Category;
use eq_db::df_guess::{average_probabilities, input_count, inputs, sharpened, softmax, DfGuesser, GuessOutput, Network, NetworkGroup};
use eq_db::grid::{frequency_at, GRID_POINTS};
use rayon::prelude::*;

use crate::compensation::Measured;
use crate::diffuse_fields;

const HIDDEN: usize = 32;
const EPOCHS: usize = 20;
const BATCH: usize = 512;
const LEARNING_RATE: f32 = 0.01;
/// Keeps weights small, so it leans on broad features instead of one site's quirks.
const WEIGHT_DECAY: f32 = 0.01;
const ADAM_MOMENTUM: f32 = 0.9;
const ADAM_SCALE_MEMORY: f32 = 0.999;
const ADAM_EPSILON: f32 = 1e-8;
/// The check splits sites into this many folds and guesses each with networks trained on
/// the others.
const FOLDS: usize = 5;
const SEED: u64 = 0x005e_eddf;
/// Networks per group, each from its own random start.
const NETWORKS: u64 = 5;
/// Significant digits kept in each stored weight.
const STORED_DIGITS: i32 = 4;
/// Kinds of headphone that share networks.
const CATEGORY_GROUPS: [&[Category]; 2] = [&[Category::Iem], &[Category::Headphones]];

/// One real curve in this many also becomes an already compensated example.
const COMPENSATED_EVERY: usize = 3;
/// Share of compensated examples shown flat, as most sites do. The rest get a tilt like a
/// site's "10 dB tilt" view, in dB per octave.
const UNTILTED_SHARE: f32 = 0.5;
const COMPENSATED_TILT_DB_PER_OCTAVE: (f32, f32) = (-1.2, 0.2);
/// Made-up curves that aren't measurements, per group, split into pretend sites this big so
/// they spread over the folds.
const NOT_MEASUREMENTS_PER_GROUP: usize = 4000;
const NOT_MEASUREMENTS_PER_SITE: usize = 50;
/// Sharpness is searched over this range in these steps.
const SHARPNESS_RANGE: (f32, f32) = (0.3, 3.0);
const SHARPNESS_STEP: f32 = 0.05;
/// A curve gets the guesser's DF only when it's at least this sure. Below that it's left
/// without one, so the app can say it doesn't know rather than pass off a coin flip.
pub const MIN_GUESS_SURENESS: f32 = 0.7;
/// A guess is never shown as 100% sure, since even its surest guesses miss sometimes.
const MAX_SHOWN_SURENESS: u8 = 99;

/// A guess's probability as the percent the app shows.
pub fn shown_sureness(probability: f32) -> u8 {
	((probability * 100.0).round() as u8).min(MAX_SHOWN_SURENESS)
}
/// Edges of the sureness bins the calibration report uses.
const CALIBRATION_EDGES: [f32; 6] = [0.0, 0.5, 0.7, 0.9, 0.97, 1.0001];

struct Example {
	inputs: Vec<f32>,
	category: Category,
	class: usize,
	site: usize,
	/// The measurement a real raw curve is.
	measurement: Option<usize>,
	weight: f32,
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
	/// Each site guessed by networks trained without its fold: the share of its measurements
	/// guessed right, averaging sites equally.
	pub held_out_accuracy: f64,
	/// The same for always guessing the commonest DF.
	pub commonest_accuracy: f64,
	/// Held out, the share of made-up compensated curves and of made-up not-measurements it
	/// called that.
	pub compensated_found: f64,
	pub not_measurements_found: f64,
	/// Held out, the share of real raw curves it called compensated or not a measurement.
	pub false_alarms: f64,
	pub calibration: Vec<CalibrationBin>,
	/// Held out, the share of real raw curves sure enough to get a DF, and the share of those
	/// it got right, each site counting the same.
	pub sure_enough: f64,
	pub sure_enough_right: f64,
	/// Per DF, how many of its sites got it back with their measurements' guesses averaged,
	/// as the guesser fills in a site, and how many sites there were.
	pub sites_right: Vec<(u32, usize, usize)>,
	/// Sites whose averaged guess missed, with the DF they take off and the DF guessed.
	pub sites_missed: Vec<(usize, u32, u32)>,
	/// Per category group, held out: for each DF taken off, the share of its curves given
	/// each output, each site counting the same. Rows are DFs in `guesser.outputs` order.
	pub confusion: Vec<Confusion>,
}

pub struct Confusion {
	pub categories: &'static [Category],
	pub rows: Vec<Vec<f64>>,
	pub curves: Vec<usize>,
}

/// One held-out guess.
struct HeldOut {
	group: usize,
	class: usize,
	site: usize,
	measurement: Option<usize>,
	weight: f32,
	probabilities: Vec<f32>,
}

/// Real curves with their DF and the class the guesser learns for it, the made-up ones, and
/// what the networks output.
struct Prepared {
	fields: Vec<u32>,
	outputs: Vec<GuessOutput>,
	examples: Vec<Example>,
}

/// The measurements with a DF in `measurement_df`, as training examples. Each class is the DF
/// the guesser names for that DF, so DFs that look the same on a curve share one. None when
/// fewer than two classes have measurements.
fn prepare(measured: &[Measured], measurement_df: &[Option<u32>], df_curves: &[Vec<f32>]) -> Option<Prepared> {
	let labeled: Vec<Labeled> = measured
		.iter()
		.zip(measurement_df)
		.enumerate()
		.filter(|(_, (entry, _))| entry.curve.len() == GRID_POINTS && entry.curve.iter().all(|value| value.is_finite()))
		.filter_map(|(measurement, (entry, df))| {
			let df = (*df)?;
			Some(Labeled { measurement, entry, df, class_df: diffuse_fields::guess_class(df) })
		})
		.collect();
	let fields: Vec<u32> = labeled.iter().map(|label| label.class_df).collect::<BTreeSet<u32>>().into_iter().collect();
	if fields.len() < 2 {
		return None;
	}
	let outputs: Vec<GuessOutput> =
		fields.iter().map(|&df| GuessOutput::Df(df)).chain([GuessOutput::Compensated, GuessOutput::NotMeasurement]).collect();
	let mut examples = examples(&labeled, &fields, df_curves);
	set_weights(&mut examples, fields.len());
	Some(Prepared { fields, outputs, examples })
}

struct Labeled<'a> {
	measurement: usize,
	entry: &'a Measured<'a>,
	df: u32,
	class_df: u32,
}

/// Guesses every example with networks trained on the other folds of sites, calibrated, and
/// the sharpness each category group got.
fn cross_validate(prepared: &Prepared) -> (Vec<HeldOut>, Vec<f32>) {
	let mut held_out: Vec<HeldOut> = Vec::new();
	for fold in 0..FOLDS {
		let in_fold = |example: &&Example| example.site % FOLDS == fold;
		let training: Vec<&Example> = prepared.examples.iter().filter(|example| !in_fold(example)).collect();
		let checking: Vec<&Example> = prepared.examples.iter().filter(in_fold).collect();
		let groups = fit_groups(&training, prepared.outputs.len());
		held_out.par_extend(checking.par_iter().filter_map(|example| {
			let group = group_of(example.category)?;
			let networks = &groups.iter().find(|fitted| fitted.categories.contains(&example.category))?.networks;
			Some(HeldOut {
				group,
				class: example.class,
				site: example.site,
				measurement: example.measurement,
				weight: example.weight,
				probabilities: average_probabilities(networks, &example.inputs),
			})
		}));
	}
	let sharpness: Vec<f32> =
		(0..CATEGORY_GROUPS.len()).map(|group| fitted_sharpness(held_out.iter().filter(|guess| guess.group == group))).collect();
	held_out.iter_mut().for_each(|guess| guess.probabilities = sharpened(&guess.probabilities, sharpness[guess.group]));
	(held_out, sharpness)
}

/// What networks that never saw a measurement's site make of it, for every measurement with a
/// DF in `measurement_df`, to check those DFs against.
pub struct HeldOutGuesses {
	pub outputs: Vec<GuessOutput>,
	/// Per measurement, calibrated probabilities of each output.
	pub probabilities: Vec<Option<Vec<f32>>>,
	/// The share of raw curves guessed right, each site counting the same.
	pub accuracy: f64,
}

pub fn held_out_guesses(measured: &[Measured], measurement_df: &[Option<u32>], df_curves: &[Vec<f32>]) -> Option<HeldOutGuesses> {
	let prepared = prepare(measured, measurement_df, df_curves)?;
	let (held_out, _) = cross_validate(&prepared);
	let mut probabilities = vec![None; measured.len()];
	let mut real_guesses = Vec::new();
	for guess in &held_out {
		if let Some(measurement) = guess.measurement {
			probabilities[measurement] = Some(guess.probabilities.clone());
			real_guesses.push(guess);
		}
	}
	let accuracy = site_accuracy(&real_guesses, |guess| highest(&guess.probabilities));
	Some(HeldOutGuesses { outputs: prepared.outputs, probabilities, accuracy })
}

/// Learns from the measurements with a DF in `measurement_df`. `df_curves` are the DFs, as
/// `measurement_df` indexes them. None when fewer than two DFs have measurements to learn from.
pub fn train(measured: &[Measured], measurement_df: &[Option<u32>], df_curves: &[Vec<f32>]) -> Option<Training> {
	let prepared = prepare(measured, measurement_df, df_curves)?;
	let (held_out, sharpness) = cross_validate(&prepared);
	let Prepared { fields, outputs, examples } = prepared;

	let real = |guess: &&HeldOut| guess.class < fields.len();
	let found = |class: usize| share_right(held_out.iter().filter(|guess| guess.class == class));
	let real_guesses: Vec<&HeldOut> = held_out.iter().filter(real).collect();
	let false_alarms =
		real_guesses.iter().filter(|guess| highest(&guess.probabilities) >= fields.len()).count() as f64 / real_guesses.len().max(1) as f64;
	let commonest = commonest_class(&examples.iter().filter(|example| example.class < fields.len()).collect::<Vec<_>>());
	let SiteResults { right: sites_right, missed: sites_missed } = site_results(&real_guesses, &fields);
	let (sure_enough, sure_enough_right) = sure_enough(&real_guesses, fields.len());
	let confusion = (0..CATEGORY_GROUPS.len()).map(|group| confusion(&real_guesses, group, fields.len(), outputs.len())).collect();

	let all: Vec<&Example> = examples.iter().collect();
	let mut groups = fit_groups(&all, outputs.len());
	for group in &mut groups {
		group.sharpness = group_of(group.categories[0]).map_or(1.0, |index| sharpness[index]);
	}
	Some(Training {
		guesser: DfGuesser { outputs, groups },
		examples: examples.len(),
		held_out_accuracy: site_accuracy(&real_guesses, |guess| highest(&guess.probabilities)),
		commonest_accuracy: site_accuracy(&real_guesses, |_| commonest),
		compensated_found: found(fields.len()),
		not_measurements_found: found(fields.len() + 1),
		false_alarms,
		calibration: calibration(&real_guesses),
		sure_enough,
		sure_enough_right,
		sites_right,
		sites_missed,
		confusion,
	})
}

/// Real curves with their class, plus the made-up ones. Each real site keeps its fold: its
/// compensated copies sit at the same place in the next block of site numbers, and take off
/// the curve's own DF.
fn examples(labeled: &[Labeled], fields: &[u32], df_curves: &[Vec<f32>]) -> Vec<Example> {
	let class_of: HashMap<u32, usize> = fields.iter().enumerate().map(|(class, &df)| (df, class)).collect();
	let (compensated_class, not_measurement_class) = (fields.len(), fields.len() + 1);
	let site_block = labeled.iter().map(|label| label.entry.site).max().unwrap_or(0).div_ceil(FOLDS) * FOLDS + FOLDS;
	let mut random = Random(SEED ^ 0xfab1_ca7e);
	let mut examples = Vec::new();
	for (index, label) in labeled.iter().enumerate() {
		let entry = label.entry;
		let example = |curve: &[f32], class: usize, site: usize, measurement: Option<usize>| Example {
			inputs: inputs(curve, entry.category),
			category: entry.category,
			class,
			site,
			measurement,
			weight: 0.0,
		};
		examples.push(example(entry.curve, class_of[&label.class_df], entry.site, Some(label.measurement)));
		if index % COMPENSATED_EVERY == 0 {
			let curve = compensated(entry.curve, &df_curves[label.df as usize], &mut random);
			examples.push(example(&curve, compensated_class, entry.site + site_block, None));
		}
	}
	for categories in CATEGORY_GROUPS {
		let members: Vec<&Measured> =
			labeled.iter().map(|label| label.entry).filter(|entry| categories.contains(&entry.category)).collect();
		if members.is_empty() {
			continue;
		}
		for count in 0..NOT_MEASUREMENTS_PER_GROUP {
			let real = members[(random.next() % members.len() as u64) as usize];
			examples.push(Example {
				inputs: inputs(&not_a_measurement(real.curve, &mut random), real.category),
				category: real.category,
				class: not_measurement_class,
				site: 2 * site_block + count / NOT_MEASUREMENTS_PER_SITE,
				measurement: None,
				weight: 0.0,
			});
		}
	}
	examples
}

/// Each site counts the same in total. Then, within each group, each made-up class counts as
/// much as an average DF does.
fn set_weights(examples: &mut [Example], df_count: usize) {
	let mut site_counts: HashMap<usize, usize> = HashMap::new();
	examples.iter().for_each(|example| *site_counts.entry(example.site).or_default() += 1);
	examples.iter_mut().for_each(|example| example.weight = 1.0 / site_counts[&example.site] as f32);
	let mut totals: HashMap<(Option<usize>, usize), f32> = HashMap::new();
	examples.iter().for_each(|example| *totals.entry((group_of(example.category), example.class)).or_default() += example.weight);
	for example in examples.iter_mut().filter(|example| example.class >= df_count) {
		let group = group_of(example.category);
		let real: Vec<f32> =
			totals.iter().filter(|((other, class), _)| *other == group && *class < df_count).map(|(_, total)| *total).collect();
		if !real.is_empty() {
			example.weight *= real.iter().sum::<f32>() / real.len() as f32 / totals[&(group, example.class)];
		}
	}
}

fn group_of(category: Category) -> Option<usize> {
	CATEGORY_GROUPS.iter().position(|categories| categories.contains(&category))
}

fn octaves_from_1k(index: usize) -> f32 {
	(frequency_at(index) / 1000.0).log2() as f32
}

/// A raw curve with its DF taken off, flat or tilted.
fn compensated(curve: &[f32], df: &[f32], random: &mut Random) -> Vec<f32> {
	let (lowest, highest) = COMPENSATED_TILT_DB_PER_OCTAVE;
	let tilt = if random.uniform() < UNTILTED_SHARE { 0.0 } else { random.between(lowest, highest) };
	curve.iter().zip(df).enumerate().map(|(index, (value, field))| value - field + tilt * octaves_from_1k(index)).collect()
}

/// The kinds of made-up curve that aren't measurements.
#[derive(Clone, Copy)]
enum Fake {
	Flat,
	Noise,
	/// A few smooth bumps and a tilt, like a target or an EQ curve.
	SmoothShape,
	UpsideDown,
	Backwards,
	/// A bass resonance and rising treble, like a driver's impedance.
	Impedance,
	/// A straight line on a linear frequency axis.
	LinearInHz,
	Zigzag,
}

const FAKES: [Fake; 8] =
	[Fake::Flat, Fake::Noise, Fake::SmoothShape, Fake::UpsideDown, Fake::Backwards, Fake::Impedance, Fake::LinearInHz, Fake::Zigzag];
const LOWEST_OCTAVE: f32 = -5.6;
const HIGHEST_OCTAVE: f32 = 4.3;

/// A curve that isn't a measurement, sometimes made from `real`.
fn not_a_measurement(real: &[f32], random: &mut Random) -> Vec<f32> {
	match FAKES[(random.next() % FAKES.len() as u64) as usize] {
		Fake::Flat => (0..GRID_POINTS).map(|_| 0.2 * random.normal()).collect(),
		Fake::Noise => {
			let size = 1.0 + 9.0 * random.uniform();
			(0..GRID_POINTS).map(|_| size * random.normal()).collect()
		}
		Fake::SmoothShape => {
			let bumps: Vec<(f32, f32, f32)> = (0..2 + random.next() % 7)
				.map(|_| (8.0 * random.normal(), random.between(LOWEST_OCTAVE, HIGHEST_OCTAVE), random.between(0.1, 1.5)))
				.collect();
			let tilt = random.normal();
			(0..GRID_POINTS)
				.map(|index| {
					let octave = octaves_from_1k(index);
					tilt * octave
						+ bumps.iter().map(|(height, center, width)| height * (-((octave - center) / width).powi(2)).exp()).sum::<f32>()
				})
				.collect()
		}
		Fake::UpsideDown => real.iter().map(|value| -value).collect(),
		Fake::Backwards => real.iter().rev().copied().collect(),
		Fake::Impedance => {
			let (resonance, height, width) = (random.between(-5.0, -2.7), random.between(6.0, 30.0), random.between(0.2, 0.6));
			let (rise_from, rise) = (random.between(1.0, 3.0), random.between(2.0, 10.0));
			(0..GRID_POINTS)
				.map(|index| {
					let octave = octaves_from_1k(index);
					height * (-((octave - resonance) / width).powi(2)).exp() + rise * (octave - rise_from).max(0.0)
				})
				.collect()
		}
		Fake::LinearInHz => {
			let slope = 20.0 * random.normal();
			(0..GRID_POINTS).map(|index| slope * (frequency_at(index) / 20000.0) as f32).collect()
		}
		Fake::Zigzag => {
			let (period, size) = (2 + (random.next() % 19) as usize, random.between(1.0, 10.0));
			(0..GRID_POINTS).map(|index| if (index / period) % 2 == 0 { size } else { -size }).collect()
		}
	}
}

fn fit_groups(examples: &[&Example], classes: usize) -> Vec<NetworkGroup> {
	CATEGORY_GROUPS
		.iter()
		.filter_map(|categories| {
			let members: Vec<&Example> = examples.iter().copied().filter(|example| categories.contains(&example.category)).collect();
			if members.is_empty() {
				return None;
			}
			let networks = (0..NETWORKS).map(|seed| fit(&members, classes, SEED + seed)).collect();
			Some(NetworkGroup { categories: categories.to_vec(), networks, sharpness: 1.0 })
		})
		.collect()
}

/// The sharpness that makes held-out guesses likeliest, weighting them as in training.
fn fitted_sharpness<'a>(guesses: impl Iterator<Item = &'a HeldOut> + Clone) -> f32 {
	let (from, to) = SHARPNESS_RANGE;
	let steps = ((to - from) / SHARPNESS_STEP).round() as usize;
	let loss = |sharpness: f32| -> f64 {
		guesses
			.clone()
			.map(|guess| -(guess.weight as f64) * (sharpened(&guess.probabilities, sharpness)[guess.class] as f64).max(1e-9).ln())
			.sum()
	};
	(0..=steps).map(|step| from + step as f32 * SHARPNESS_STEP).min_by(|&a, &b| loss(a).total_cmp(&loss(b))).unwrap_or(1.0)
}

fn share_right<'a>(guesses: impl Iterator<Item = &'a HeldOut>) -> f64 {
	let (right, total) =
		guesses.fold((0, 0), |(right, total), guess| (right + usize::from(highest(&guess.probabilities) == guess.class), total + 1));
	right as f64 / total.max(1) as f64
}

/// Each bin weighs curves as training does, so every site counts the same, which is what the
/// sharpness was fitted to.
fn calibration(guesses: &[&HeldOut]) -> Vec<CalibrationBin> {
	let sureness = |guess: &HeldOut| guess.probabilities.iter().copied().fold(0.0, f32::max);
	CALIBRATION_EDGES
		.windows(2)
		.map(|edges| {
			let inside: Vec<&&HeldOut> = guesses.iter().filter(|guess| (edges[0]..edges[1]).contains(&sureness(guess))).collect();
			let weight = inside.iter().map(|guess| guess.weight as f64).sum::<f64>().max(f64::MIN_POSITIVE);
			let weighted =
				|value: &dyn Fn(&HeldOut) -> f64| inside.iter().map(|guess| guess.weight as f64 * value(guess)).sum::<f64>() / weight;
			CalibrationBin {
				from: edges[0],
				to: edges[1].min(1.0),
				curves: inside.len(),
				said: weighted(&|guess| sureness(guess) as f64),
				right: weighted(&|guess| f64::from(u8::from(highest(&guess.probabilities) == guess.class))),
			}
		})
		.collect()
}

/// The share of guesses whose likeliest output is a DF at `MIN_GUESS_SURENESS` or more, and
/// the share of those that are right, weighted so every site counts the same.
fn sure_enough(guesses: &[&HeldOut], df_count: usize) -> (f64, f64) {
	let (mut total, mut sure, mut right) = (0.0, 0.0, 0.0);
	for guess in guesses {
		let best = highest(&guess.probabilities);
		let weight = f64::from(guess.weight);
		total += weight;
		if best < df_count && guess.probabilities[best] >= MIN_GUESS_SURENESS {
			sure += weight;
			right += weight * f64::from(u8::from(best == guess.class));
		}
	}
	(sure / total.max(f64::MIN_POSITIVE), right / sure.max(f64::MIN_POSITIVE))
}

fn confusion(guesses: &[&HeldOut], group: usize, df_count: usize, output_count: usize) -> Confusion {
	let mut rows = vec![vec![0.0; output_count]; df_count];
	let mut curves = vec![0; df_count];
	for guess in guesses.iter().filter(|guess| guess.group == group) {
		rows[guess.class][highest(&guess.probabilities)] += f64::from(guess.weight);
		curves[guess.class] += 1;
	}
	for row in &mut rows {
		let total: f64 = row.iter().sum();
		row.iter_mut().for_each(|share| *share /= total.max(f64::MIN_POSITIVE));
	}
	Confusion { categories: CATEGORY_GROUPS[group], rows, curves }
}

/// Per DF, how many of its sites were guessed right and how many there were, and each site
/// missed with the DF it got.
struct SiteResults {
	right: Vec<(u32, usize, usize)>,
	missed: Vec<(usize, u32, u32)>,
}

/// Each site guessed with its measurements' DF probabilities summed, once per DF it takes off.
fn site_results(guesses: &[&HeldOut], fields: &[u32]) -> SiteResults {
	let mut sums: HashMap<(usize, usize), Vec<f32>> = HashMap::new();
	for guess in guesses {
		let sum = sums.entry((guess.site, guess.class)).or_insert_with(|| vec![0.0; fields.len()]);
		sum.iter_mut().zip(&guess.probabilities).for_each(|(total, probability)| *total += probability);
	}
	let mut right: Vec<(u32, usize, usize)> = fields.iter().map(|&df| (df, 0, 0)).collect();
	let mut missed = Vec::new();
	for (&(site, class), sum) in &sums {
		let guess = highest(sum);
		right[class].1 += usize::from(guess == class);
		right[class].2 += 1;
		if guess != class {
			missed.push((site, fields[class], fields[guess]));
		}
	}
	missed.sort_unstable();
	SiteResults { right, missed }
}

/// Per measurement without a DF, the guesser's calibrated probabilities of each output.
pub fn probabilities(guesser: &DfGuesser, measured: &[Measured], measurement_df: &[Option<u32>]) -> Vec<Option<Vec<f32>>> {
	measured
		.par_iter()
		.zip(measurement_df)
		.map(|(entry, df)| {
			if df.is_some() || entry.curve.len() != GRID_POINTS || entry.curve.iter().any(|value| !value.is_finite()) {
				return None;
			}
			let group = guesser.groups.iter().find(|group| group.categories.contains(&entry.category))?;
			Some(group.probabilities(&inputs(entry.curve, entry.category)))
		})
		.collect()
}

/// The DF these probabilities name and how sure they are, when the likeliest output is a DF
/// at `MIN_GUESS_SURENESS` or more.
pub fn sure_df(outputs: &[GuessOutput], probabilities: &[f32]) -> Option<(u32, f32)> {
	let best = highest(probabilities);
	match outputs[best] {
		GuessOutput::Df(df) if probabilities[best] >= MIN_GUESS_SURENESS => Some((df, probabilities[best])),
		_ => None,
	}
}

/// The sites whose measurements without a DF mostly look compensated or not like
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
		.filter(|(entry, df)| df.is_none() && entry.curve.iter().all(|value| value.is_finite()))
		.filter_map(|(entry, _)| {
			let group = guesser.groups.iter().find(|group| group.categories.contains(&entry.category))?;
			Some((entry.site, group.probabilities(&inputs(entry.curve, entry.category))))
		})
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
		.filter(|(_, likeliest)| !matches!(likeliest, GuessOutput::Df(_)))
		.collect()
}

fn fit(examples: &[&Example], classes: usize, seed: u64) -> Network {
	let input_size = input_count();
	let (input_mean, input_scale) = standardization(examples, input_size);
	let standardized: Vec<Vec<f32>> = examples
		.iter()
		.map(|example| {
			example.inputs.iter().zip(&input_mean).zip(&input_scale).map(|((value, mean), scale)| (value - mean) / scale).collect()
		})
		.collect();
	let mut random = Random(seed);
	let mut guesser = Network {
		input_mean,
		input_scale,
		hidden_weights: (0..HIDDEN * input_size).map(|_| random.normal() / (input_size as f32).sqrt()).collect(),
		hidden_bias: vec![0.0; HIDDEN],
		output_weights: (0..classes * HIDDEN).map(|_| random.normal() / (HIDDEN as f32).sqrt()).collect(),
		output_bias: vec![0.0; classes],
	};
	let mut adam = Adam::new(&guesser);
	let mut order: Vec<usize> = (0..examples.len()).collect();
	for _ in 0..EPOCHS {
		random.shuffle(&mut order);
		for batch in order.chunks(BATCH) {
			let gradient = batch_gradient(&guesser, batch, examples, &standardized);
			adam.step(&mut guesser, gradient);
		}
	}
	for values in parameters_mut(&mut guesser) {
		values.iter_mut().for_each(|value| *value = to_significant_digits(*value));
	}
	guesser
}

/// Shorter in the catalog's JSON, and far finer than the network can tell.
fn to_significant_digits(value: f32) -> f32 {
	if value == 0.0 {
		return 0.0;
	}
	let scale = 10f32.powi(STORED_DIGITS - 1 - value.abs().log10().floor() as i32);
	(value * scale).round() / scale
}

fn standardization(examples: &[&Example], size: usize) -> (Vec<f32>, Vec<f32>) {
	let count = examples.len() as f32;
	let mean: Vec<f32> = (0..size).map(|index| examples.iter().map(|example| example.inputs[index]).sum::<f32>() / count).collect();
	let scale = (0..size)
		.map(|index| {
			let variance = examples.iter().map(|example| (example.inputs[index] - mean[index]).powi(2)).sum::<f32>() / count;
			variance.sqrt().max(1e-3)
		})
		.collect();
	(mean, scale)
}

/// The gradient of the weighted cross entropy over a batch, plus weight decay, in the order
/// `parameters` lists them.
fn batch_gradient(guesser: &Network, batch: &[usize], examples: &[&Example], standardized: &[Vec<f32>]) -> Vec<Vec<f32>> {
	let zero = || parameters(guesser).iter().map(|values| vec![0.0; values.len()]).collect::<Vec<Vec<f32>>>();
	let total_weight: f32 = batch.iter().map(|&index| examples[index].weight).sum();
	let mut gradient = batch
		.par_iter()
		.fold(zero, |mut sums, &index| {
			add_example_gradient(guesser, &standardized[index], examples[index].class, examples[index].weight / total_weight, &mut sums);
			sums
		})
		.reduce(zero, |mut a, b| {
			a.iter_mut().zip(b).for_each(|(a, b)| a.iter_mut().zip(b).for_each(|(a, b)| *a += b));
			a
		});
	for (sums, weights) in [(0, &guesser.hidden_weights), (2, &guesser.output_weights)] {
		gradient[sums].iter_mut().zip(weights).for_each(|(slope, weight)| *slope += WEIGHT_DECAY * weight);
	}
	gradient
}

fn add_example_gradient(guesser: &Network, input: &[f32], class: usize, weight: f32, sums: &mut [Vec<f32>]) {
	let hidden: Vec<f32> = guesser
		.hidden_weights
		.chunks(input.len())
		.zip(&guesser.hidden_bias)
		.map(|(row, bias)| (row.iter().zip(input).map(|(a, b)| a * b).sum::<f32>() + bias).tanh())
		.collect();
	let scores: Vec<f32> = guesser
		.output_weights
		.chunks(HIDDEN)
		.zip(&guesser.output_bias)
		.map(|(row, bias)| row.iter().zip(&hidden).map(|(a, b)| a * b).sum::<f32>() + bias)
		.collect();
	let output_slopes: Vec<f32> = softmax(&scores)
		.iter()
		.enumerate()
		.map(|(index, probability)| weight * (probability - if index == class { 1.0 } else { 0.0 }))
		.collect();
	let mut hidden_slopes = [0.0; HIDDEN];
	for (output, slope) in output_slopes.iter().enumerate() {
		for unit in 0..HIDDEN {
			sums[2][output * HIDDEN + unit] += slope * hidden[unit];
			hidden_slopes[unit] += slope * guesser.output_weights[output * HIDDEN + unit];
		}
		sums[3][output] += slope;
	}
	for unit in 0..HIDDEN {
		let slope = hidden_slopes[unit] * (1.0 - hidden[unit] * hidden[unit]);
		sums[1][unit] += slope;
		sums[0][unit * input.len()..(unit + 1) * input.len()].iter_mut().zip(input).for_each(|(sum, value)| *sum += slope * value);
	}
}

fn parameters(guesser: &Network) -> [&Vec<f32>; 4] {
	[&guesser.hidden_weights, &guesser.hidden_bias, &guesser.output_weights, &guesser.output_bias]
}

fn parameters_mut(guesser: &mut Network) -> [&mut Vec<f32>; 4] {
	[&mut guesser.hidden_weights, &mut guesser.hidden_bias, &mut guesser.output_weights, &mut guesser.output_bias]
}

struct Adam {
	momentum: Vec<Vec<f32>>,
	scale: Vec<Vec<f32>>,
	steps: i32,
}

impl Adam {
	fn new(guesser: &Network) -> Adam {
		let zeros: Vec<Vec<f32>> = parameters(guesser).iter().map(|values| vec![0.0; values.len()]).collect();
		Adam { momentum: zeros.clone(), scale: zeros, steps: 0 }
	}

	fn step(&mut self, guesser: &mut Network, gradient: Vec<Vec<f32>>) {
		self.steps += 1;
		let momentum_correction = 1.0 - ADAM_MOMENTUM.powi(self.steps);
		let scale_correction = 1.0 - ADAM_SCALE_MEMORY.powi(self.steps);
		for (((values, slopes), momentum), scale) in
			parameters_mut(guesser).into_iter().zip(gradient).zip(&mut self.momentum).zip(&mut self.scale)
		{
			for (((value, slope), momentum), scale) in values.iter_mut().zip(slopes).zip(momentum.iter_mut()).zip(scale.iter_mut()) {
				*momentum = ADAM_MOMENTUM * *momentum + (1.0 - ADAM_MOMENTUM) * slope;
				*scale = ADAM_SCALE_MEMORY * *scale + (1.0 - ADAM_SCALE_MEMORY) * slope * slope;
				*value -= LEARNING_RATE * (*momentum / momentum_correction) / ((*scale / scale_correction).sqrt() + ADAM_EPSILON);
			}
		}
	}
}

fn highest(values: &[f32]) -> usize {
	(0..values.len()).max_by(|&a, &b| values[a].total_cmp(&values[b])).unwrap_or(0)
}

fn commonest_class(examples: &[&Example]) -> usize {
	let mut totals: HashMap<usize, f32> = HashMap::new();
	examples.iter().for_each(|example| *totals.entry(example.class).or_default() += example.weight);
	totals.into_iter().max_by(|a, b| a.1.total_cmp(&b.1).then(b.0.cmp(&a.0))).map_or(0, |(class, _)| class)
}

/// The share guessed right per site, averaged over sites.
fn site_accuracy(guesses: &[&HeldOut], guess: impl Fn(&HeldOut) -> usize) -> f64 {
	let mut per_site: HashMap<usize, (usize, usize)> = HashMap::new();
	for held_out in guesses {
		let entry = per_site.entry(held_out.site).or_default();
		entry.0 += usize::from(guess(held_out) == held_out.class);
		entry.1 += 1;
	}
	if per_site.is_empty() {
		return 0.0;
	}
	per_site.values().map(|(right, total)| *right as f64 / *total as f64).sum::<f64>() / per_site.len() as f64
}

/// A small deterministic generator, so every pack trains the same network.
struct Random(u64);

impl Random {
	fn next(&mut self) -> u64 {
		self.0 ^= self.0 << 13;
		self.0 ^= self.0 >> 7;
		self.0 ^= self.0 << 17;
		self.0
	}

	fn uniform(&mut self) -> f32 {
		((self.next() >> 40) as f32 + 0.5) / (1u64 << 24) as f32
	}

	fn between(&mut self, from: f32, to: f32) -> f32 {
		from + self.uniform() * (to - from)
	}

	/// Box-Muller.
	fn normal(&mut self) -> f32 {
		(-2.0 * self.uniform().ln()).sqrt() * (std::f32::consts::TAU * self.uniform()).cos()
	}

	fn shuffle(&mut self, values: &mut [usize]) {
		for index in (1..values.len()).rev() {
			values.swap(index, (self.next() % (index as u64 + 1)) as usize);
		}
	}
}

#[cfg(test)]
mod tests {
	use super::*;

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
			inputs: inputs(&rig_curve(if class == 0 { 4000.0 } else { 8000.0 }, random), Category::Iem),
			category: Category::Iem,
			class,
			site: class,
			measurement: None,
			weight: 1.0,
		};
		let training: Vec<Example> = (0..400).map(|index| example(index % 2, &mut random)).collect();
		let network = fit(&training.iter().collect::<Vec<_>>(), 2, SEED);
		let group = NetworkGroup { categories: vec![Category::Iem], networks: vec![network], sharpness: 1.0 };
		let checks: Vec<Example> = (0..100).map(|index| example(index % 2, &mut random)).collect();
		let right = checks.iter().filter(|check| highest(&group.probabilities(&check.inputs)) == check.class).count();
		assert!(right >= 95, "{right} of 100");

		let guesser = DfGuesser { outputs: vec![GuessOutput::Df(10), GuessOutput::Df(20)], groups: vec![group] };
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
			let curve = not_a_measurement(&real, &mut random);
			assert_eq!(curve.len(), GRID_POINTS);
			assert!(curve.iter().all(|value| value.is_finite()));
		}
		let flat_df = vec![1.0; GRID_POINTS];
		assert!(compensated(&real, &flat_df, &mut random).iter().all(|value| value.is_finite()));
	}

	#[test]
	fn sharpness_makes_overconfident_guesses_humbler() {
		// Says 90% every time but is right only 70% of the time.
		let guesses: Vec<HeldOut> = (0..100)
			.map(|index| HeldOut { group: 0, class: usize::from(index % 10 >= 7), site: 0, measurement: None, weight: 1.0, probabilities: vec![0.9, 0.1] })
			.collect();
		let sharpness = fitted_sharpness(guesses.iter());
		let said = sharpened(&[0.9, 0.1], sharpness)[0];
		assert!((said - 0.7).abs() < 0.05, "sharpness {sharpness} says {said}");
	}
}

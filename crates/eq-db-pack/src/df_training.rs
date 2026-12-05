//! Trains the DF guesser on every measurement from a site that states its rig, with the DF
//! for that rig, then guesses a DF for each site that doesn't. Big sites would drown out small ones, so
//! each site counts the same in total. That's also how it's checked: each fifth of the sites
//! is guessed by networks trained on the rest, which is what a curve from somewhere new looks
//! like.
//!
//! Tried and dropped, scored that way: taking each DF off and picking the one that leaves the
//! most typical headphone, or the closest match to another measurement (14% to 58% right, as
//! rigs differ by much more than their DFs), nearest neighbors (78%), a linear model (79%),
//! bigger or deeper networks, dropout, and training on curves with random bass, tilt and
//! smoothing added. One network for every kind of headphone got 79%. Separate IEM and
//! headphone groups of 5 got 81%, against 73.5% for always the commonest.

use std::collections::{BTreeSet, HashMap};

use eq_db::catalog::{Category, Compensation};
use eq_db::df_guess::{average_probabilities, input_count, inputs, softmax, DfGuesser, Network, NetworkGroup};
use rayon::prelude::*;

use crate::compensation::Measured;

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
/// Kinds of headphone that share networks. Earbuds are too few for their own and sit in an
/// ear like an IEM.
const CATEGORY_GROUPS: [&[Category]; 2] = [&[Category::Iem, Category::Earbuds], &[Category::Headphones]];

struct Example {
	inputs: Vec<f32>,
	category: Category,
	class: usize,
	site: usize,
	weight: f32,
}

pub struct Training {
	pub guesser: DfGuesser,
	pub examples: usize,
	/// Each site guessed by networks trained without its fold: the share of its measurements
	/// guessed right, averaging sites equally.
	pub held_out_accuracy: f64,
	/// The same for always guessing the commonest DF.
	pub commonest_accuracy: f64,
	/// Per DF, how many of its sites got it back with their measurements' guesses averaged,
	/// as the guesser fills in a site, and how many sites there were.
	pub sites_right: Vec<(u32, usize, usize)>,
	/// Sites whose averaged guess missed, with the DF guessed.
	pub sites_missed: Vec<(usize, u32)>,
}

/// Learns from the sites with a DF in `site_df`. None when fewer than two DFs have
/// measurements to learn from.
pub fn train(measured: &[Measured], site_df: &[Option<u32>]) -> Option<Training> {
	let examples = examples(measured, site_df);
	let fields: Vec<u32> = examples.iter().map(|example| example.2).collect::<BTreeSet<u32>>().into_iter().collect();
	if fields.len() < 2 {
		return None;
	}
	let class_of: HashMap<u32, usize> = fields.iter().enumerate().map(|(class, &df)| (df, class)).collect();
	let mut site_counts: HashMap<usize, usize> = HashMap::new();
	examples.iter().for_each(|example| *site_counts.entry(example.3).or_default() += 1);
	let examples: Vec<Example> = examples
		.into_iter()
		.map(|(inputs, category, df, site)| Example {
			inputs,
			category,
			class: class_of[&df],
			site,
			weight: 1.0 / site_counts[&site] as f32,
		})
		.collect();

	let mut held_out_accuracy = 0.0;
	let mut commonest_accuracy = 0.0;
	let mut site_sums: HashMap<usize, (usize, Vec<f32>)> = HashMap::new();
	for fold in 0..FOLDS {
		let in_fold = |example: &&Example| example.site % FOLDS == fold;
		let training: Vec<&Example> = examples.iter().filter(|example| !in_fold(example)).collect();
		let checking: Vec<&Example> = examples.iter().filter(in_fold).collect();
		let trial = DfGuesser { fields: fields.clone(), groups: fit_groups(&training, fields.len()) };
		let guessed: Vec<Vec<f32>> = checking.par_iter().map(|example| probabilities(&trial, example)).collect();
		let share = checking.iter().map(|example| example.site).collect::<BTreeSet<usize>>().len() as f64;
		held_out_accuracy += share * site_accuracy(&checking, |index| highest(&guessed[index]));
		let commonest = commonest_class(&training);
		commonest_accuracy += share * site_accuracy(&checking, |_| commonest);
		for (example, probabilities) in checking.iter().zip(guessed) {
			let (_, sum) = site_sums.entry(example.site).or_insert_with(|| (example.class, vec![0.0; fields.len()]));
			sum.iter_mut().zip(probabilities).for_each(|(total, probability)| *total += probability);
		}
	}
	let site_count = site_sums.len() as f64;
	let mut sites_right: Vec<(u32, usize, usize)> = fields.iter().map(|&df| (df, 0, 0)).collect();
	let mut sites_missed = Vec::new();
	for (&site, (class, sum)) in &site_sums {
		let guess = highest(sum);
		sites_right[*class].1 += usize::from(guess == *class);
		sites_right[*class].2 += 1;
		if guess != *class {
			sites_missed.push((site, fields[guess]));
		}
	}
	sites_missed.sort_unstable();

	let all: Vec<&Example> = examples.iter().collect();
	let groups = fit_groups(&all, fields.len());
	Some(Training {
		guesser: DfGuesser { fields, groups },
		examples: examples.len(),
		held_out_accuracy: held_out_accuracy / site_count,
		commonest_accuracy: commonest_accuracy / site_count,
		sites_right,
		sites_missed,
	})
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
			Some(NetworkGroup { categories: categories.to_vec(), networks })
		})
		.collect()
}

/// Inputs, kind, DF and site for every measurement whose site has a DF.
fn examples(measured: &[Measured], site_df: &[Option<u32>]) -> Vec<(Vec<f32>, Category, u32, usize)> {
	measured
		.iter()
		.filter(|entry| entry.curve.iter().all(|value| value.is_finite()))
		.filter_map(|entry| Some((inputs(entry.curve, entry.category), entry.category, site_df[entry.site]?, entry.site)))
		.collect()
}

/// Gives each site without a DF the one its curves look most like, with the guesser's
/// probabilities averaged over its measurements. Returns how many sites got one.
pub fn guess_sites(guesser: &DfGuesser, measured: &[Measured], site_df: &mut [Option<u32>], compensation: &mut [Compensation]) -> usize {
	let guesses: Vec<(usize, Vec<f32>)> = measured
		.par_iter()
		.filter(|entry| compensation[entry.site] == Compensation::None && entry.curve.iter().all(|value| value.is_finite()))
		.filter_map(|entry| {
			let group = guesser.groups.iter().find(|group| group.categories.contains(&entry.category))?;
			Some((entry.site, average_probabilities(&group.networks, &inputs(entry.curve, entry.category))))
		})
		.collect();
	let mut sums: Vec<Vec<f32>> = vec![Vec::new(); site_df.len()];
	for (site, probabilities) in guesses {
		let sum = &mut sums[site];
		sum.resize(probabilities.len(), 0.0);
		sum.iter_mut().zip(probabilities).for_each(|(total, probability)| *total += probability);
	}
	let mut guessed = 0;
	for (site, sum) in sums.iter().enumerate().filter(|(_, sum)| !sum.is_empty()) {
		let Some(class) = (0..sum.len()).max_by(|&a, &b| sum[a].total_cmp(&sum[b])) else { continue };
		site_df[site] = Some(guesser.fields[class]);
		compensation[site] = Compensation::Guessed;
		guessed += 1;
	}
	guessed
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

fn probabilities(guesser: &DfGuesser, example: &Example) -> Vec<f32> {
	let Some(group) = guesser.groups.iter().find(|group| group.categories.contains(&example.category)) else {
		return vec![0.0; guesser.fields.len()];
	};
	average_probabilities(&group.networks, &example.inputs)
}

fn highest(values: &[f32]) -> usize {
	(0..values.len()).max_by(|&a, &b| values[a].total_cmp(&values[b])).unwrap_or(0)
}

fn commonest_class(examples: &[&Example]) -> usize {
	let mut totals: HashMap<usize, f32> = HashMap::new();
	examples.iter().for_each(|example| *totals.entry(example.class).or_default() += example.weight);
	totals.into_iter().max_by(|a, b| a.1.total_cmp(&b.1).then(b.0.cmp(&a.0))).map_or(0, |(class, _)| class)
}

/// The share guessed right per site, averaged over sites. `guess` gets each example's index.
fn site_accuracy(examples: &[&Example], guess: impl Fn(usize) -> usize) -> f64 {
	let mut per_site: HashMap<usize, (usize, usize)> = HashMap::new();
	for (index, example) in examples.iter().enumerate() {
		let entry = per_site.entry(example.site).or_default();
		entry.0 += usize::from(guess(index) == example.class);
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
	use eq_db::grid::{frequency_at, GRID_POINTS};

	/// Two rigs whose couplers resonate an octave apart, with headphones that vary a lot more
	/// than that in bass and tilt. It still learns which rig is which.
	#[test]
	fn learns_a_rig_from_where_its_resonance_sits() {
		let mut random = Random(7);
		let curve = |resonance_hz: f64, random: &mut Random| -> Vec<f32> {
			let (bass, tilt) = (6.0 * random.normal(), 2.0 * random.normal());
			(0..GRID_POINTS)
				.map(|index| {
					let octaves = (frequency_at(index) / 1000.0).log2() as f32;
					let resonance = (frequency_at(index) / resonance_hz).log2() as f32;
					bass * (-octaves - 2.0).max(0.0) + tilt * octaves + 8.0 * (-resonance * resonance * 8.0).exp()
				})
				.collect()
		};
		let example = |class: usize, random: &mut Random| Example {
			inputs: inputs(&curve(if class == 0 { 4000.0 } else { 8000.0 }, random), Category::Iem),
			category: Category::Iem,
			class,
			site: class,
			weight: 1.0,
		};
		let training: Vec<Example> = (0..400).map(|index| example(index % 2, &mut random)).collect();
		let network = fit(&training.iter().collect::<Vec<_>>(), 2, SEED);
		let guesser =
			DfGuesser { fields: vec![10, 20], groups: vec![NetworkGroup { categories: vec![Category::Iem], networks: vec![network] }] };
		let checks: Vec<Example> = (0..100).map(|index| example(index % 2, &mut random)).collect();
		let right = checks.iter().filter(|check| highest(&probabilities(&guesser, check)) == check.class).count();
		assert!(right >= 95, "{right} of 100");

		let unlabeled: Vec<Vec<f32>> = (0..10).map(|_| curve(8000.0, &mut random)).collect();
		let measured: Vec<Measured> = unlabeled.iter().map(|curve| Measured { site: 1, category: Category::Iem, curve }).collect();
		let mut site_df = vec![Some(10), None];
		let mut compensation = vec![Compensation::Target, Compensation::None];
		assert_eq!(guess_sites(&guesser, &measured, &mut site_df, &mut compensation), 1);
		assert_eq!(site_df, [Some(10), Some(20)], "the second site's curves are the second rig's");
		assert_eq!(compensation[1], Compensation::Guessed);
	}
}

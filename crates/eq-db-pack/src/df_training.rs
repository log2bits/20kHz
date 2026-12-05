//! Trains the DF guesser on every measurement whose site names its Diffuse Field, either by
//! publishing it or by measuring on one known rig. Big sites would drown out small ones, so
//! each site counts the same in total. That's also how it's checked: trained without a fifth
//! of the sites, it guesses theirs, which is what a curve from somewhere new looks like.

use std::collections::{BTreeSet, HashMap};

use eq_db::catalog::{Catalog, Compensation, AVERAGE, LEFT, RIGHT};
use eq_db::df_guess::{input_count, inputs, softmax, DfGuesser};
use rayon::prelude::*;

const HIDDEN: usize = 32;
const EPOCHS: usize = 20;
const BATCH: usize = 512;
const LEARNING_RATE: f32 = 0.01;
/// Keeps weights small, so it leans on broad features instead of one site's quirks.
const WEIGHT_DECAY: f32 = 0.01;
const ADAM_MOMENTUM: f32 = 0.9;
const ADAM_SCALE_MEMORY: f32 = 0.999;
const ADAM_EPSILON: f32 = 1e-8;
/// One site in this many is held out for the check.
const HELD_OUT_EVERY: usize = 5;
const SEED: u64 = 0x005e_eddf;

struct Example {
	inputs: Vec<f32>,
	class: usize,
	site: usize,
	weight: f32,
}

pub struct Training {
	pub guesser: DfGuesser,
	pub examples: usize,
	/// On held-out sites, the share of measurements guessed right, averaging sites equally.
	pub held_out_accuracy: f64,
	/// The same for always guessing the commonest DF.
	pub commonest_accuracy: f64,
}

/// None when fewer than two DFs have labeled measurements.
pub fn train(catalog: &Catalog, curves: &[Vec<f32>]) -> Option<Training> {
	let examples = examples(catalog, curves);
	let fields: Vec<u32> = examples.iter().map(|example| example.1).collect::<BTreeSet<u32>>().into_iter().collect();
	if fields.len() < 2 {
		return None;
	}
	let class_of: HashMap<u32, usize> = fields.iter().enumerate().map(|(class, &df)| (df, class)).collect();
	let mut site_counts: HashMap<usize, usize> = HashMap::new();
	examples.iter().for_each(|example| *site_counts.entry(example.2).or_default() += 1);
	let examples: Vec<Example> = examples
		.into_iter()
		.map(|(inputs, df, site)| Example { inputs, class: class_of[&df], site, weight: 1.0 / site_counts[&site] as f32 })
		.collect();

	let held_out = |example: &Example| example.site.is_multiple_of(HELD_OUT_EVERY);
	let training: Vec<&Example> = examples.iter().filter(|example| !held_out(example)).collect();
	let checking: Vec<&Example> = examples.iter().filter(|example| held_out(example)).collect();
	let trial = fit(&training, fields.clone());
	let held_out_accuracy = site_accuracy(&checking, |example| predicted_class(&trial, &example.inputs));
	let commonest = commonest_class(&training);
	let commonest_accuracy = site_accuracy(&checking, |_| commonest);

	let all: Vec<&Example> = examples.iter().collect();
	Some(Training { guesser: fit(&all, fields), examples: examples.len(), held_out_accuracy, commonest_accuracy })
}

/// Inputs, DF and site for every labeled measurement, with its channels averaged.
fn examples(catalog: &Catalog, curves: &[Vec<f32>]) -> Vec<(Vec<f32>, u32, usize)> {
	let first_curves = catalog.first_curves();
	let measurements = &catalog.measurements;
	(0..catalog.measurement_count())
		.filter_map(|measurement| {
			let site = measurements.site[measurement] as usize;
			let site_entry = &catalog.sites[site];
			let df = site_entry.df.filter(|_| site_entry.compensation != Compensation::None)?;
			let channel_count = [LEFT, RIGHT, AVERAGE].iter().filter(|&&bit| measurements.channels[measurement] & bit != 0).count();
			let first = first_curves[measurement] as usize;
			let channels = &curves[first..first + channel_count];
			let averaged: Vec<f32> =
				(0..channels[0].len()).map(|point| channels.iter().map(|curve| curve[point]).sum::<f32>() / channel_count as f32).collect();
			if averaged.iter().any(|value| !value.is_finite()) {
				return None;
			}
			let category = catalog.products[measurements.product[measurement] as usize].category;
			Some((inputs(&averaged, category), df, site))
		})
		.collect()
}

fn fit(examples: &[&Example], fields: Vec<u32>) -> DfGuesser {
	let input_size = input_count();
	let classes = fields.len();
	let (input_mean, input_scale) = standardization(examples, input_size);
	let standardized: Vec<Vec<f32>> = examples
		.iter()
		.map(|example| {
			example.inputs.iter().zip(&input_mean).zip(&input_scale).map(|((value, mean), scale)| (value - mean) / scale).collect()
		})
		.collect();
	let mut random = Random(SEED);
	let mut guesser = DfGuesser {
		fields,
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
	guesser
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
fn batch_gradient(guesser: &DfGuesser, batch: &[usize], examples: &[&Example], standardized: &[Vec<f32>]) -> Vec<Vec<f32>> {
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

fn add_example_gradient(guesser: &DfGuesser, input: &[f32], class: usize, weight: f32, sums: &mut [Vec<f32>]) {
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

fn parameters(guesser: &DfGuesser) -> [&Vec<f32>; 4] {
	[&guesser.hidden_weights, &guesser.hidden_bias, &guesser.output_weights, &guesser.output_bias]
}

fn parameters_mut(guesser: &mut DfGuesser) -> [&mut Vec<f32>; 4] {
	[&mut guesser.hidden_weights, &mut guesser.hidden_bias, &mut guesser.output_weights, &mut guesser.output_bias]
}

struct Adam {
	momentum: Vec<Vec<f32>>,
	scale: Vec<Vec<f32>>,
	steps: i32,
}

impl Adam {
	fn new(guesser: &DfGuesser) -> Adam {
		let zeros: Vec<Vec<f32>> = parameters(guesser).iter().map(|values| vec![0.0; values.len()]).collect();
		Adam { momentum: zeros.clone(), scale: zeros, steps: 0 }
	}

	fn step(&mut self, guesser: &mut DfGuesser, gradient: Vec<Vec<f32>>) {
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

fn predicted_class(guesser: &DfGuesser, inputs: &[f32]) -> usize {
	let probabilities = guesser.probabilities(&guesser.standardize(inputs));
	(0..probabilities.len()).max_by(|&a, &b| probabilities[a].total_cmp(&probabilities[b])).unwrap_or(0)
}

fn commonest_class(examples: &[&Example]) -> usize {
	let mut totals: HashMap<usize, f32> = HashMap::new();
	examples.iter().for_each(|example| *totals.entry(example.class).or_default() += example.weight);
	totals.into_iter().max_by(|a, b| a.1.total_cmp(&b.1).then(b.0.cmp(&a.0))).map_or(0, |(class, _)| class)
}

/// The share guessed right per site, averaged over sites.
fn site_accuracy(examples: &[&Example], guess: impl Fn(&Example) -> usize + Sync) -> f64 {
	let mut per_site: HashMap<usize, (usize, usize)> = HashMap::new();
	for example in examples {
		let entry = per_site.entry(example.site).or_default();
		entry.0 += usize::from(guess(example) == example.class);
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
	use eq_db::catalog::Category;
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
			class,
			site: class,
			weight: 1.0,
		};
		let training: Vec<Example> = (0..400).map(|index| example(index % 2, &mut random)).collect();
		let guesser = fit(&training.iter().collect::<Vec<_>>(), vec![10, 20]);
		let checks: Vec<Example> = (0..100).map(|index| example(index % 2, &mut random)).collect();
		let right = checks.iter().filter(|check| predicted_class(&guesser, &check.inputs) == check.class).count();
		assert!(right >= 95, "{right} of 100");
	}
}

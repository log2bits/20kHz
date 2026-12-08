//! Fits the small one hidden layer networks the pack trains, the DF guesser's and the kind
//! model's, with Adam on a weighted cross entropy.

use eq_db::df_guess::{input_count, softmax, Network};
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
/// Significant digits kept in each stored weight.
const STORED_DIGITS: i32 = 4;

/// One training curve's inputs, the classes it may belong to and how much it counts. With
/// more than one class allowed, the network is rewarded for their total probability and left
/// to split it however the curve suggests.
pub struct Sample<'a> {
	pub inputs: &'a [f32],
	pub allowed: ClassSet,
	pub weight: f32,
}

/// A set of classes, one bit each.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct ClassSet(u64);

impl ClassSet {
	pub fn one(class: usize) -> ClassSet {
		ClassSet(1 << class)
	}

	pub fn of(classes: impl IntoIterator<Item = usize>) -> ClassSet {
		ClassSet(classes.into_iter().fold(0, |bits, class| bits | 1 << class))
	}

	pub fn contains(self, class: usize) -> bool {
		self.0 >> class & 1 == 1
	}

	pub fn is_empty(self) -> bool {
		self.0 == 0
	}
}

pub fn fit(samples: &[Sample], classes: usize, seed: u64) -> Network {
	let input_size = input_count();
	let (input_mean, input_scale) = standardization(samples, input_size);
	let standardized: Vec<Vec<f32>> = samples
		.iter()
		.map(|sample| {
			sample.inputs.iter().zip(&input_mean).zip(&input_scale).map(|((value, mean), scale)| (value - mean) / scale).collect()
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
	let mut order: Vec<usize> = (0..samples.len()).collect();
	for _ in 0..EPOCHS {
		random.shuffle(&mut order);
		for batch in order.chunks(BATCH) {
			let gradient = batch_gradient(&guesser, batch, samples, &standardized);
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

fn standardization(samples: &[Sample], size: usize) -> (Vec<f32>, Vec<f32>) {
	let count = samples.len() as f32;
	let mean: Vec<f32> = (0..size).map(|index| samples.iter().map(|sample| sample.inputs[index]).sum::<f32>() / count).collect();
	let scale = (0..size)
		.map(|index| {
			let variance = samples.iter().map(|sample| (sample.inputs[index] - mean[index]).powi(2)).sum::<f32>() / count;
			variance.sqrt().max(1e-3)
		})
		.collect();
	(mean, scale)
}

/// Examples per parallel piece of a batch's gradient.
const GRADIENT_CHUNK: usize = 64;

/// The gradient of the weighted cross entropy over a batch, plus weight decay, in the order
/// `parameters` lists them.
fn batch_gradient(guesser: &Network, batch: &[usize], samples: &[Sample], standardized: &[Vec<f32>]) -> Vec<Vec<f32>> {
	let zero = || parameters(guesser).iter().map(|values| vec![0.0; values.len()]).collect::<Vec<Vec<f32>>>();
	let total_weight: f32 = batch.iter().map(|&index| samples[index].weight).sum();
	// Fixed chunks summed in order, so the same data always trains the same networks.
	let chunk_sums: Vec<Vec<Vec<f32>>> = batch
		.par_chunks(GRADIENT_CHUNK)
		.map(|chunk| {
			let mut sums = zero();
			for &index in chunk {
				add_example_gradient(
					guesser,
					&standardized[index],
					samples[index].allowed,
					samples[index].weight / total_weight,
					&mut sums,
				);
			}
			sums
		})
		.collect();
	let mut gradient = chunk_sums.into_iter().fold(zero(), |mut a, b| {
		a.iter_mut().zip(b).for_each(|(a, b)| a.iter_mut().zip(b).for_each(|(a, b)| *a += b));
		a
	});
	for (sums, weights) in [(0, &guesser.hidden_weights), (2, &guesser.output_weights)] {
		gradient[sums].iter_mut().zip(weights).for_each(|(slope, weight)| *slope += WEIGHT_DECAY * weight);
	}
	gradient
}

fn add_example_gradient(guesser: &Network, input: &[f32], allowed: ClassSet, weight: f32, sums: &mut [Vec<f32>]) {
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
	let probabilities = softmax(&scores);
	let allowed_total: f32 =
		probabilities.iter().enumerate().filter(|(index, _)| allowed.contains(*index)).map(|(_, probability)| probability).sum();
	// The gradient of -ln(allowed_total): each allowed class is pulled toward its share of it.
	let output_slopes: Vec<f32> = probabilities
		.iter()
		.enumerate()
		.map(|(index, &probability)| {
			let wanted = if allowed.contains(index) { probability / allowed_total.max(f32::MIN_POSITIVE) } else { 0.0 };
			weight * (probability - wanted)
		})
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

/// A small deterministic generator, so every pack trains the same network.
pub struct Random(pub u64);

impl Random {
	pub fn next(&mut self) -> u64 {
		self.0 ^= self.0 << 13;
		self.0 ^= self.0 >> 7;
		self.0 ^= self.0 << 17;
		self.0
	}

	pub fn uniform(&mut self) -> f32 {
		((self.next() >> 40) as f32 + 0.5) / (1u64 << 24) as f32
	}

	pub fn between(&mut self, from: f32, to: f32) -> f32 {
		from + self.uniform() * (to - from)
	}

	/// Box-Muller.
	pub fn normal(&mut self) -> f32 {
		(-2.0 * self.uniform().ln()).sqrt() * (std::f32::consts::TAU * self.uniform()).cos()
	}

	pub fn shuffle(&mut self, values: &mut [usize]) {
		for index in (1..values.len()).rev() {
			values.swap(index, (self.next() % (index as u64 + 1)) as usize);
		}
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::df_guess::input_count;

	/// Class 0 and 1 curves differ in their first input. Curves allowed either 0 or 2 also look
	/// like class 0, so with partial labels the network should still learn 0 for them and leave
	/// 2 unused.
	#[test]
	fn a_partial_label_is_split_by_what_the_curve_looks_like() {
		let mut random = Random(5);
		let rows: Vec<(Vec<f32>, ClassSet)> = (0..600)
			.map(|index| {
				let class = index % 3;
				let level = if class == 1 { 2.0 } else { -2.0 };
				let inputs = (0..input_count()).map(|position| if position == 0 { level } else { 0.0 } + 0.3 * random.normal()).collect();
				let allowed = match class {
					0 => ClassSet::one(0),
					1 => ClassSet::one(1),
					_ => ClassSet::of([0, 2]),
				};
				(inputs, allowed)
			})
			.collect();
		let samples: Vec<Sample> = rows.iter().map(|(inputs, allowed)| Sample { inputs, allowed: *allowed, weight: 1.0 }).collect();
		let network = fit(&samples, 3, 9);
		let mut probe = vec![0.0; input_count()];
		probe[0] = -2.0;
		let probabilities = network.probabilities_for(&probe);
		assert!(probabilities[0] > 0.8, "{probabilities:?}");
	}
}

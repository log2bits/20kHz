//! Guesses which Diffuse Field a raw measurement was made with, from the curve alone. Rigs
//! leave their own fingerprint on a curve, like where a coupler's resonance sits, so a small
//! network trained on every measurement whose site names its DF can tell rigs apart. DFs for
//! the same ear simulator look alike on a curve, so it tells those apart less well, and then
//! it leans to the one most sites use.
//!
//! IEMs and headphones get their own networks, since a rig marks them differently. Each is a
//! few networks trained from different random starts, averaged, which is steadier than one.
//!
//! Besides a DF, it can say a curve looks already compensated, or not like a measurement at
//! all, like a target, an EQ curve or noise. Its probabilities are calibrated, so a guess at
//! 80% is right about 80% of the time on curves from sites it never saw.

use serde::{Deserialize, Serialize};

use crate::catalog::Category;
use crate::grid::GRID_POINTS;

/// The curve is smoothed over this many grid points each side before it's read.
const SMOOTHING_REACH: usize = 2;
/// Every this many grid points is one input, about 1/28 octave apart.
const FEATURE_STEP: usize = 2;
const CATEGORIES: [Category; 3] = [Category::Iem, Category::Headphones, Category::Earbuds];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DfGuesser {
	/// What each network output means.
	pub outputs: Vec<GuessOutput>,
	pub groups: Vec<NetworkGroup>,
}

/// What a curve looks like.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GuessOutput {
	/// A raw measurement with this DF in it, as an index into the catalog's `diffuse_fields`.
	Df(u32),
	/// A measurement with its DF already taken off.
	Compensated,
	/// Not a measurement, like a target, an EQ curve or noise.
	NotMeasurement,
}

/// The networks for some kinds of headphone, whose guesses are averaged.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkGroup {
	pub categories: Vec<Category>,
	pub networks: Vec<Network>,
	/// The averaged probabilities are raised to this power and renormalized, which makes
	/// them match how often guesses at each level were right on sites held out.
	pub sharpness: f32,
}

/// A one hidden layer network. Weights are row major, one row per output.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Network {
	/// Each input is standardized by these before the network sees it.
	pub input_mean: Vec<f32>,
	pub input_scale: Vec<f32>,
	pub hidden_weights: Vec<f32>,
	pub hidden_bias: Vec<f32>,
	pub output_weights: Vec<f32>,
	pub output_bias: Vec<f32>,
}

/// One guess and how likely it is.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct DfGuess {
	pub output: GuessOutput,
	pub probability: f32,
}

/// What the network reads from a raw curve on the grid: its shape, leveled to a mean of 0,
/// the slope between neighbors, and the kind of headphone.
pub fn inputs(curve: &[f32], category: Category) -> Vec<f32> {
	let smoothed: Vec<f32> = (0..curve.len())
		.map(|index| {
			let from = index.saturating_sub(SMOOTHING_REACH);
			let to = (index + SMOOTHING_REACH + 1).min(curve.len());
			curve[from..to].iter().sum::<f32>() / (to - from) as f32
		})
		.collect();
	let picked: Vec<f32> = smoothed.iter().step_by(FEATURE_STEP).copied().collect();
	let level = picked.iter().sum::<f32>() / picked.len() as f32;
	let shape: Vec<f32> = picked.iter().map(|value| value - level).collect();
	let slopes = shape.windows(2).map(|pair| pair[1] - pair[0]);
	let kind = CATEGORIES.iter().map(|&each| if each == category { 1.0 } else { 0.0 });
	shape.iter().copied().chain(slopes).chain(kind).collect()
}

pub fn input_count() -> usize {
	let picked = GRID_POINTS.div_ceil(FEATURE_STEP);
	picked + (picked - 1) + CATEGORIES.len()
}

impl Network {
	/// The probability of each output, from inputs that are already standardized.
	pub fn probabilities(&self, standardized: &[f32]) -> Vec<f32> {
		let hidden: Vec<f32> = self
			.hidden_weights
			.chunks(standardized.len())
			.zip(&self.hidden_bias)
			.map(|(row, bias)| (dot(row, standardized) + bias).tanh())
			.collect();
		let scores: Vec<f32> =
			self.output_weights.chunks(hidden.len()).zip(&self.output_bias).map(|(row, bias)| dot(row, &hidden) + bias).collect();
		softmax(&scores)
	}

	pub fn standardize(&self, inputs: &[f32]) -> Vec<f32> {
		inputs.iter().zip(&self.input_mean).zip(&self.input_scale).map(|((value, mean), scale)| (value - mean) / scale).collect()
	}

	pub fn probabilities_for(&self, inputs: &[f32]) -> Vec<f32> {
		self.probabilities(&self.standardize(inputs))
	}
}

/// The averaged probability of each output across `networks`.
pub fn average_probabilities(networks: &[Network], inputs: &[f32]) -> Vec<f32> {
	let mut sums = vec![0.0; networks.first().map_or(0, |network| network.output_bias.len())];
	for network in networks {
		sums.iter_mut().zip(network.probabilities_for(inputs)).for_each(|(sum, probability)| *sum += probability);
	}
	sums.iter().map(|sum| sum / networks.len() as f32).collect()
}

impl NetworkGroup {
	/// Calibrated probabilities of each output for these inputs.
	pub fn probabilities(&self, inputs: &[f32]) -> Vec<f32> {
		sharpened(&average_probabilities(&self.networks, inputs), self.sharpness)
	}
}

/// Probabilities raised to `sharpness` and renormalized. Above 1 makes them surer.
pub fn sharpened(probabilities: &[f32], sharpness: f32) -> Vec<f32> {
	let raised: Vec<f32> = probabilities.iter().map(|probability| probability.max(f32::MIN_POSITIVE).powf(sharpness)).collect();
	let total: f32 = raised.iter().sum();
	raised.iter().map(|value| value / total).collect()
}

impl DfGuesser {
	/// Every output, likeliest first, for a curve on the grid. Empty for a kind of headphone
	/// it has no networks for.
	pub fn guess(&self, curve: &[f32], category: Category) -> Vec<DfGuess> {
		let Some(group) = self.groups.iter().find(|group| group.categories.contains(&category)) else { return Vec::new() };
		let probabilities = group.probabilities(&inputs(curve, category));
		let mut guesses: Vec<DfGuess> =
			self.outputs.iter().zip(probabilities).map(|(&output, probability)| DfGuess { output, probability }).collect();
		guesses.sort_by(|a, b| b.probability.total_cmp(&a.probability));
		guesses
	}
}

pub fn softmax(scores: &[f32]) -> Vec<f32> {
	let highest = scores.iter().copied().fold(f32::NEG_INFINITY, f32::max);
	let exponentials: Vec<f32> = scores.iter().map(|score| (score - highest).exp()).collect();
	let total: f32 = exponentials.iter().sum();
	exponentials.iter().map(|value| value / total).collect()
}

fn dot(a: &[f32], b: &[f32]) -> f32 {
	a.iter().zip(b).map(|(x, y)| x * y).sum()
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn sharpening_keeps_the_order_and_sums_to_one() {
		let sharper = sharpened(&[0.6, 0.3, 0.1], 2.0);
		assert!((sharper.iter().sum::<f32>() - 1.0).abs() < 1e-6);
		assert!(sharper[0] > 0.6 && sharper[1] < 0.3, "{sharper:?}");
		assert_eq!(sharpened(&[0.6, 0.4], 1.0), vec![0.6, 0.4]);
	}

	#[test]
	fn inputs_have_the_promised_count_and_ignore_level() {
		let curve: Vec<f32> = (0..GRID_POINTS).map(|index| (index as f32 / 40.0).sin()).collect();
		let louder: Vec<f32> = curve.iter().map(|value| value + 20.0).collect();
		let read = inputs(&curve, Category::Iem);
		assert_eq!(read.len(), input_count());
		inputs(&louder, Category::Iem).iter().zip(&read).for_each(|(a, b)| assert!((a - b).abs() < 1e-4));
	}
}

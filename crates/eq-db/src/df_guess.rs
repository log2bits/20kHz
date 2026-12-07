//! Guesses what a curve is from its shape alone: a raw measurement and the Diffuse Field in
//! it, a target and the DF it was drawn with, either of those already compensated, or none of
//! them, like a speaker, an EQ curve or noise. Rigs leave their own fingerprint on a curve,
//! like where a coupler's resonance sits, so a small network trained on every measurement whose
//! site names its DF can tell rigs apart. Targets are smooth where measurements aren't, which
//! tells those apart. DFs for the same ear simulator look alike on a curve, so it tells those
//! apart less well, and then it leans to the one most sites use.
//!
//! Each output with a DF is for one kind of headphone too, since a rig can measure both, like
//! headphones on an IEM coupler. So the guess also says which kind a curve is from, and when
//! the kind is known, `guess_as` keeps only that kind's outputs. The guess is a
//! few networks trained from different random starts, averaged, which is steadier than one.
//! Its probabilities are calibrated, so a guess at 80% is right about 80% of the time on curves
//! from sites it never saw.

use serde::{Deserialize, Serialize};

use crate::catalog::Category;
use crate::grid::GRID_POINTS;

/// The curve is smoothed over this many grid points each side before it's read.
const SMOOTHING_REACH: usize = 2;
/// Every this many grid points is one input, about 1/28 octave apart.
const FEATURE_STEP: usize = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DfGuesser {
	/// What each network output means.
	pub outputs: Vec<GuessOutput>,
	pub networks: Vec<Network>,
	/// The averaged probabilities are raised to this power and renormalized, which makes them
	/// match how often guesses at each level were right on sites held out.
	pub sharpness: f32,
	/// Turns the in-ear share of the sharpened outputs into a calibrated chance.
	#[serde(default)]
	pub kind_calibration: KindCalibration,
}

/// A logistic correction fitted on products the networks never saw: the chance of an in-ear
/// is the logistic of `scale` times the share's log-odds plus `offset`.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct KindCalibration {
	pub scale: f32,
	pub offset: f32,
}

impl Default for KindCalibration {
	fn default() -> KindCalibration {
		KindCalibration { scale: 1.0, offset: 0.0 }
	}
}

/// Shares are kept this far from 0 and 1 before taking log-odds.
const SHARE_CLAMP: f32 = 1e-4;

pub fn log_odds(probability: f32) -> f32 {
	let clamped = probability.clamp(SHARE_CLAMP, 1.0 - SHARE_CLAMP);
	(clamped / (1.0 - clamped)).ln()
}

pub fn logistic(log_odds: f32) -> f32 {
	1.0 / (1.0 + (-log_odds).exp())
}

impl KindCalibration {
	/// The calibrated log-odds of an in-ear from the networks' in-ear share.
	pub fn log_odds(&self, in_ear_share: f32) -> f32 {
		self.scale * log_odds(in_ear_share) + self.offset
	}

	pub fn in_ear_chance(&self, in_ear_share: f32) -> f32 {
		logistic(self.log_odds(in_ear_share))
	}
}

/// What a curve looks like. DFs are indexes into the catalog's `diffuse_fields`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GuessOutput {
	/// A raw measurement of this kind of headphone with this DF in it.
	Measurement { df: u32, category: Category },
	/// A target for this kind of headphone drawn with this DF in it.
	Target { df: u32, category: Category },
	/// A measurement with its DF already taken off.
	CompensatedMeasurement,
	/// A target with no DF in it.
	CompensatedTarget,
	/// Neither a measurement nor a target, like a speaker, an EQ curve or noise.
	Unknown,
}

impl GuessOutput {
	pub fn df(self) -> Option<u32> {
		match self {
			GuessOutput::Measurement { df, .. } | GuessOutput::Target { df, .. } => Some(df),
			_ => None,
		}
	}

	pub fn category(self) -> Option<Category> {
		match self {
			GuessOutput::Measurement { category, .. } | GuessOutput::Target { category, .. } => Some(category),
			_ => None,
		}
	}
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

/// What the network reads from a curve on the grid: its shape, leveled to a mean of 0, and the
/// slope between neighbors.
pub fn inputs(curve: &[f32]) -> Vec<f32> {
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
	shape.iter().copied().chain(slopes).collect()
}

pub fn input_count() -> usize {
	let picked = GRID_POINTS.div_ceil(FEATURE_STEP);
	picked + (picked - 1)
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

/// Probabilities raised to `sharpness` and renormalized. Above 1 makes them surer.
pub fn sharpened(probabilities: &[f32], sharpness: f32) -> Vec<f32> {
	let raised: Vec<f32> = probabilities.iter().map(|probability| probability.max(f32::MIN_POSITIVE).powf(sharpness)).collect();
	let total: f32 = raised.iter().sum();
	raised.iter().map(|value| value / total).collect()
}

/// `probabilities` with the outputs `keep` turns down set to 0, renormalized.
pub fn only(probabilities: &[f32], outputs: &[GuessOutput], keep: impl Fn(GuessOutput) -> bool) -> Vec<f32> {
	let kept: Vec<f32> =
		probabilities.iter().zip(outputs).map(|(&probability, &output)| if keep(output) { probability } else { 0.0 }).collect();
	let total: f32 = kept.iter().sum::<f32>().max(f32::MIN_POSITIVE);
	kept.iter().map(|probability| probability / total).collect()
}

/// `probabilities` without the outputs for another kind of headphone.
pub fn only_category(probabilities: &[f32], outputs: &[GuessOutput], category: Category) -> Vec<f32> {
	only(probabilities, outputs, |output| output.category().is_none_or(|output| output == category))
}

/// `probabilities` for a curve known to be a measurement of this kind of headphone: its raw
/// outputs, compensated, or unknown.
pub fn only_measurements(probabilities: &[f32], outputs: &[GuessOutput], category: Category) -> Vec<f32> {
	only(probabilities, outputs, |output| match output {
		GuessOutput::Measurement { category: measured, .. } => measured == category,
		GuessOutput::CompensatedMeasurement | GuessOutput::Unknown => true,
		GuessOutput::Target { .. } | GuessOutput::CompensatedTarget => false,
	})
}

/// How likely a kind of headphone is from probabilities of every output: its outputs' sum as
/// a share of every output with a kind. None when those have no weight at all.
pub fn category_share(probabilities: &[f32], outputs: &[GuessOutput], category: Category) -> Option<f32> {
	let sum = |wanted: &dyn Fn(Category) -> bool| -> f32 {
		probabilities
			.iter()
			.zip(outputs)
			.filter(|(_, output)| output.category().is_some_and(wanted))
			.map(|(probability, _)| probability)
			.sum()
	};
	let total = sum(&|_| true);
	(total > 0.0).then(|| sum(&|output| output == category) / total)
}

impl DfGuesser {
	/// Calibrated probabilities of each output for a curve on the grid.
	pub fn probabilities(&self, curve: &[f32]) -> Vec<f32> {
		sharpened(&average_probabilities(&self.networks, &inputs(curve)), self.sharpness)
	}

	/// The calibrated chance that a curve is from an in-ear, or None when it looks like neither
	/// kind's measurement or target.
	pub fn in_ear_chance(&self, curve: &[f32]) -> Option<f32> {
		self.in_ear_share(curve).map(|share| self.kind_calibration.in_ear_chance(share))
	}

	/// The same before kind calibration.
	pub fn in_ear_share(&self, curve: &[f32]) -> Option<f32> {
		category_share(&self.probabilities(curve), &self.outputs, Category::Iem)
	}

	/// The same for a curve known to be from this kind of headphone.
	pub fn probabilities_as(&self, curve: &[f32], category: Category) -> Vec<f32> {
		only_category(&self.probabilities(curve), &self.outputs, category)
	}

	/// The same for a curve known to be a measurement of this kind of headphone.
	pub fn measurement_probabilities(&self, curve: &[f32], category: Category) -> Vec<f32> {
		only_measurements(&self.probabilities(curve), &self.outputs, category)
	}

	/// Every output, likeliest first.
	pub fn guess(&self, curve: &[f32]) -> Vec<DfGuess> {
		self.ranked(self.probabilities(curve))
	}

	/// Every output that fits this kind of headphone, likeliest first.
	pub fn guess_as(&self, curve: &[f32], category: Category) -> Vec<DfGuess> {
		self.ranked(self.probabilities_as(curve, category))
	}

	fn ranked(&self, probabilities: Vec<f32>) -> Vec<DfGuess> {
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
		let read = inputs(&curve);
		assert_eq!(read.len(), input_count());
		inputs(&louder).iter().zip(&read).for_each(|(a, b)| assert!((a - b).abs() < 1e-4));
	}
}

//! How often each source of a model's kind gets seed models right. The seed was checked
//! outside the measurement sites, so it's the answer key for the sites and the kind model.

use eq_db::catalog::Category;

use crate::kind_model::{self, KindShares};
use crate::kinds::{self, Label};

/// A source's calls on seed models, split by the seed's kind.
#[derive(Debug, Clone, Copy, Default)]
pub struct Tally {
	pub in_ears: usize,
	pub in_ears_called_in_ear: usize,
	pub headphones: usize,
	pub headphones_called_headphones: usize,
}

impl Tally {
	fn add(&mut self, truth: Category, called: Category) {
		match truth {
			Category::Iem => {
				self.in_ears += 1;
				self.in_ears_called_in_ear += usize::from(called == Category::Iem);
			}
			Category::Headphones => {
				self.headphones += 1;
				self.headphones_called_headphones += usize::from(called == Category::Headphones);
			}
		}
	}

	pub fn total(&self) -> usize {
		self.in_ears + self.headphones
	}

	pub fn right(&self) -> usize {
		self.in_ears_called_in_ear + self.headphones_called_headphones
	}

	pub fn merge(&mut self, other: &Tally) {
		self.in_ears += other.in_ears;
		self.in_ears_called_in_ear += other.in_ears_called_in_ear;
		self.headphones += other.headphones;
		self.headphones_called_headphones += other.headphones_called_headphones;
	}
}

/// Each site's vote on each seed model it files, one vote per site per model.
pub fn site_tallies(labels: &[Label], seed: &[Option<Category>], site_count: usize) -> Vec<Tally> {
	let mut counts: std::collections::HashMap<(usize, usize), std::collections::HashMap<Category, usize>> = Default::default();
	for label in labels {
		if let (Some(kind), Some(_)) = (label.kind, seed[label.model]) {
			*counts.entry((label.site, label.model)).or_default().entry(kind).or_default() += 1;
		}
	}
	let mut tallies = vec![Tally::default(); site_count];
	for ((site, model), kinds_filed) in &counts {
		tallies[*site].add(seed[*model].expect("seeded"), kinds::most_counted(kinds_filed));
	}
	tallies
}

/// Held-out in-ear shares fall into this many equal bins.
pub const CALIBRATION_BINS: usize = 10;

/// Seed models whose held-out in-ear share fell in one bin, and how many really are in-ears.
#[derive(Debug, Clone, Copy, Default)]
pub struct CalibrationBin {
	pub models: usize,
	pub in_ears: usize,
	pub share_sum: f64,
}

pub fn calibration(per_model: impl Iterator<Item = (KindShares, Category)>) -> [CalibrationBin; CALIBRATION_BINS] {
	let mut bins = [CalibrationBin::default(); CALIBRATION_BINS];
	for (shares, truth) in per_model {
		let in_ear = kind_model::in_ear_share(&shares);
		let bin = ((in_ear * CALIBRATION_BINS as f32) as usize).min(CALIBRATION_BINS - 1);
		bins[bin].models += 1;
		bins[bin].in_ears += usize::from(truth == Category::Iem);
		bins[bin].share_sum += f64::from(in_ear);
	}
	bins
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_site_is_scored_once_per_seed_model() {
		let labels = [
			Label { model: 0, site: 0, kind: Some(Category::Iem) },
			Label { model: 0, site: 0, kind: Some(Category::Iem) },
			Label { model: 1, site: 0, kind: Some(Category::Iem) },
			Label { model: 2, site: 0, kind: Some(Category::Iem) },
		];
		let seed = [Some(Category::Iem), Some(Category::Headphones), None];
		let tally = site_tallies(&labels, &seed, 1)[0];
		assert_eq!((tally.in_ears, tally.in_ears_called_in_ear, tally.headphones, tally.headphones_called_headphones), (1, 1, 1, 0));
	}
}

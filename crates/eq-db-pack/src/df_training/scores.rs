//! How the held-out guesses score, each site counting the same, for the report.

use std::collections::BTreeMap;

use eq_db::catalog::Category;

use super::*;

/// Edges of the sureness bins the calibration report uses.
pub(super) const CALIBRATION_EDGES: [f32; 6] = [0.0, 0.5, 0.7, 0.9, 0.97, 1.0001];

pub(super) fn share_right<'a>(guesses: impl Iterator<Item = &'a HeldOut>, guess: impl Fn(&HeldOut) -> usize) -> f64 {
	let (right, total) =
		guesses.fold((0, 0), |(right, total), held_out| (right + usize::from(guess(held_out) == held_out.class), total + 1));
	right as f64 / total.max(1) as f64
}

/// Each bin weighs curves as training does, so every site counts the same, which is what the
/// sharpness was fitted to.
pub(super) fn calibration(guesses: &[&HeldOut]) -> Vec<CalibrationBin> {
	let sureness = |guess: &HeldOut| guess.as_kind.iter().copied().fold(0.0, f32::max);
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
				right: weighted(&|guess| f64::from(u8::from(highest(&guess.as_kind) == guess.class))),
			}
		})
		.collect()
}

/// The share of guesses whose likeliest output is a DF at `MIN_GUESS_SURENESS` or more, and
/// the share of those that are right, weighted so every site counts the same.
pub(super) fn sure_enough(guesses: &[&HeldOut], df_count: usize) -> (f64, f64) {
	let (mut total, mut sure, mut right) = (0.0, 0.0, 0.0);
	for guess in guesses {
		let best = highest(&guess.as_kind);
		let weight = f64::from(guess.weight);
		total += weight;
		if best < df_count && guess.as_kind[best] >= MIN_GUESS_SURENESS {
			sure += weight;
			right += weight * f64::from(u8::from(best == guess.class));
		}
	}
	(sure / total.max(f64::MIN_POSITIVE), right / sure.max(f64::MIN_POSITIVE))
}

pub(super) fn confusion(guesses: &[&HeldOut], category: Category, df_count: usize, output_count: usize) -> Confusion {
	let mut rows = vec![vec![0.0; output_count]; df_count];
	let mut curves = vec![0; df_count];
	for guess in guesses.iter().filter(|guess| guess.category == Some(category)) {
		rows[guess.class][highest(&guess.as_kind)] += f64::from(guess.weight);
		curves[guess.class] += 1;
	}
	for row in &mut rows {
		let total: f64 = row.iter().sum();
		row.iter_mut().for_each(|share| *share /= total.max(f64::MIN_POSITIVE));
	}
	Confusion { category, rows, curves }
}

/// Per field, how many of its sites were guessed right and how many there were, and each site
/// missed with the DF it got.
pub(super) struct SiteResults {
	pub(super) right: Vec<(Category, u32, usize, usize)>,
	pub(super) missed: Vec<(usize, u32, u32)>,
}

/// Each site guessed with its measurements' probabilities summed, once per field it has.
pub(super) fn site_results(guesses: &[&HeldOut], fields: &[Field]) -> SiteResults {
	let mut sums: BTreeMap<(usize, usize), Vec<f32>> = BTreeMap::new();
	for guess in guesses {
		let sum = sums.entry((guess.site, guess.class)).or_insert_with(|| vec![0.0; fields.len()]);
		sum.iter_mut().zip(&guess.as_kind).for_each(|(total, probability)| *total += probability);
	}
	let mut right: Vec<(Category, u32, usize, usize)> = fields.iter().map(|&(category, df)| (category, df, 0, 0)).collect();
	let mut missed = Vec::new();
	for (&(site, class), sum) in &sums {
		let guess = highest(sum);
		right[class].2 += usize::from(guess == class);
		right[class].3 += 1;
		if guess != class {
			missed.push((site, fields[class].1, fields[guess].1));
		}
	}
	missed.sort_unstable();
	SiteResults { right, missed }
}

/// The share guessed right per site, averaged over sites.
pub(super) fn site_accuracy(guesses: &[&HeldOut], guess: impl Fn(&HeldOut) -> usize) -> f64 {
	site_share(guesses, |held_out| guess(held_out) == held_out.class)
}

/// The share of guesses each site has that pass `test`, averaged over sites.
pub(super) fn site_share(guesses: &[&HeldOut], test: impl Fn(&HeldOut) -> bool) -> f64 {
	let mut per_site: BTreeMap<usize, (usize, usize)> = BTreeMap::new();
	for held_out in guesses {
		let entry = per_site.entry(held_out.site).or_default();
		entry.0 += usize::from(test(held_out));
		entry.1 += 1;
	}
	if per_site.is_empty() {
		return 0.0;
	}
	per_site.values().map(|(right, total)| *right as f64 / *total as f64).sum::<f64>() / per_site.len() as f64
}

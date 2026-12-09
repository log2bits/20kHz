//! Which stated DFs the guesser learns from. A site's rig is only as good as its label, and
//! labels go wrong: a site names its current rig over years of curves from an older one, or
//! names a pinna whose DF doesn't fit how it's mounted. So each run of a site's curves that
//! states one DF (see `segments`) is checked two ways before the guesser learns from it.
//!
//! - What networks that never saw the site make of its curves. On average they have to name
//!   the stated DF.
//! - How well the stated DF lines its curves up with other sites' measurements of the same
//!   products, against every other DF stated for that kind of headphone. This one doesn't
//!   lean on the guesser at all.
//!
//! A site that names one rig for all its curves may be naming the rig it has now. When its
//! curves have no dates to split runs by, it needs stronger proof. Either the second check
//! passes on enough shared products, or the held-out networks all but agree with its label.
//!
//! A run whose fit to other sites confirms its DF on enough shared products needs less from the
//! guesser, 30% instead of 50%. Otherwise a rig the guesser knows from few sites, like the 5128
//! for IEMs, loses its borderline runs and learns that rig worse each time.
//!
//! A run that fails either is left out of training but keeps its stated DF in the database,
//! unless the same site has a run that passes and this one clearly looks like another DF,
//! which is a rig change. Within a run that passes, a curve the held-out networks are all but
//! sure is something else, like a compensated file, is left out too.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use eq_db::catalog::Category;
use eq_db::df_guess::GuessOutput;
use eq_db::grid::{frequency_at, GRID_POINTS};

use crate::compensation::Measured;
use crate::df_training::{self, HeldOutGuesses};
use crate::segments::{self, Member, Segment};

/// A run's average held-out guess has to give its stated DF at least this.
const MIN_RUN_AGREEMENT: f32 = 0.5;
/// Or this, when the fit to other sites confirms its DF on enough shared products. That fit
/// doesn't lean on the guesser, so it breaks the loop where a rig the guesser is still learning,
/// like the 5128 for IEMs, loses its borderline runs and so learns it worse.
const FIT_CONFIRMED_MIN_AGREEMENT: f32 = 0.3;
/// What a run needs from the held-out guess, in place of the fit, when its site names one rig
/// for every curve and they have no dates.
const SITE_WIDE_MIN_AGREEMENT: f32 = 0.9;
/// A curve whose held-out guess is this sure of another output is left out of training.
/// Held out, guesses this sure are right 99% of the time.
const CONFIDENT_DISSENT: f32 = 0.97;
/// Another DF has to line a run up with other sites better than its own by more than this.
const FIT_MARGIN_DB: f32 = 0.15;
/// Fewer curves of products other sites measured than this, and the fit isn't checked.
const MIN_FIT_CURVES: usize = 10;
/// The fit is compared over this band, where rigs and DFs are best known.
const FIT_BAND_HZ: (f64, f64) = (20.0, 16000.0);

/// How well DFs line a run's curves up with other sites, as RMS dB on shared products.
pub struct Fit {
	pub shared_curves: usize,
	pub own_db: f32,
	pub best_df: u32,
	pub best_db: f32,
}

pub struct Check {
	pub segment: Segment,
	/// The held-out networks' share for the stated DF, and what they named.
	pub agreement: f32,
	pub looks_like: GuessOutput,
	pub fit: Option<Fit>,
	pub trusted: bool,
}

pub struct Trust {
	/// The stated DF of each measurement the guesser can learn from.
	pub training_df: Vec<Option<u32>>,
	pub checks: Vec<Check>,
	/// Curves in trusted runs left out because the held-out guess was sure of something else.
	pub dissenting: usize,
	/// Measurements whose run looks like a rig change, with the DF it looks like and how sure.
	pub rig_changes: Vec<(usize, u32, f32)>,
}

pub fn check(
	measured: &[Measured],
	products: &[u32],
	order: &[Option<f64>],
	stated_df: &[Option<u32>],
	df_curves: &[Vec<f32>],
	held_out: &HeldOutGuesses,
	rig_named_site_wide: &[bool],
) -> Trust {
	let members: Vec<Member> = measured
		.iter()
		.enumerate()
		.map(|(index, entry)| Member {
			site: entry.site,
			category: entry.category,
			stated_df: stated_df[index],
			order: order[index],
			probabilities: stated_df[index].and(held_out.probabilities[index].as_deref()),
		})
		.collect();
	let output_of =
		|df: u32, category: Category| held_out.outputs.iter().position(|output| *output == GuessOutput::Measurement { df, category });
	let references = references(measured, products, stated_df, df_curves);
	let candidates = candidates(measured, stated_df);

	let mut checks: Vec<Check> = segments::find(&members)
		.into_iter()
		.filter_map(|segment| {
			let df = segment.stated_df?;
			let own_output = output_of(df, segment.category)?;
			let agreement = segment.vote[own_output];
			let looks_like = held_out.outputs[segments::likeliest(&segment.vote)];
			let fit = fit(&segment, df, measured, &references, df_curves, &candidates[&segment.category]);
			let must_fit = segment.span.is_none() && rig_named_site_wide[segment.site];
			let fit_confirms =
				matches!(&fit, Some(fit) if fit.shared_curves >= MIN_FIT_CURVES && fit.own_db - fit.best_db <= FIT_MARGIN_DB);
			let fits = match &fit {
				Some(fit) if fit.shared_curves >= MIN_FIT_CURVES => fit_confirms,
				_ => !must_fit || agreement >= SITE_WIDE_MIN_AGREEMENT,
			};
			let guesser_agrees = looks_like == held_out.outputs[own_output] && agreement >= MIN_RUN_AGREEMENT;
			let trusted = fits && (guesser_agrees || (fit_confirms && agreement >= FIT_CONFIRMED_MIN_AGREEMENT));
			Some(Check { segment, agreement, looks_like, fit, trusted })
		})
		.collect();
	checks.sort_by_key(|check| (check.segment.site, check.segment.members.first().copied()));

	let mut training_df = vec![None; measured.len()];
	let mut dissenting = 0;
	for check in checks.iter().filter(|check| check.trusted) {
		let own_output = output_of(check.segment.stated_df.unwrap_or_default(), check.segment.category);
		for &member in &check.segment.members {
			let probabilities = held_out.probabilities[member].as_deref().unwrap_or_default();
			let likeliest = segments::likeliest(probabilities);
			if Some(likeliest) != own_output && probabilities[likeliest] >= CONFIDENT_DISSENT {
				dissenting += 1;
			} else {
				training_df[member] = stated_df[member];
			}
		}
	}
	let rig_changes = rig_changes(&checks, &held_out.outputs);
	Trust { training_df, checks, dissenting, rig_changes }
}

/// A run that fails while another run of the same site and stated DF passes, and whose curves
/// surely look like another DF, came off another rig.
fn rig_changes(checks: &[Check], outputs: &[GuessOutput]) -> Vec<(usize, u32, f32)> {
	let trusted: BTreeSet<(usize, Category, Option<u32>)> = checks
		.iter()
		.filter(|check| check.trusted)
		.map(|check| (check.segment.site, check.segment.category, check.segment.stated_df))
		.collect();
	checks
		.iter()
		.filter(|check| !check.trusted && trusted.contains(&(check.segment.site, check.segment.category, check.segment.stated_df)))
		.filter_map(|check| {
			let (df, sureness) = df_training::sure_df(outputs, &check.segment.vote)?;
			(df != check.segment.stated_df?).then(|| check.segment.members.iter().map(move |&member| (member, df, sureness)))
		})
		.flatten()
		.collect()
}

fn fit_band() -> Vec<usize> {
	(0..GRID_POINTS).filter(|&index| (FIT_BAND_HZ.0..=FIT_BAND_HZ.1).contains(&frequency_at(index))).collect()
}

fn leveled(values: Vec<f32>) -> Vec<f32> {
	let mean = values.iter().sum::<f32>() / values.len().max(1) as f32;
	values.into_iter().map(|value| value - mean).collect()
}

/// Per measurement with a stated DF, the other sites' average of the same product over the
/// fit band, each with its own stated DF taken off and leveled. None when no other site has it.
fn references(measured: &[Measured], products: &[u32], stated_df: &[Option<u32>], df_curves: &[Vec<f32>]) -> Vec<Option<Vec<f32>>> {
	let band = fit_band();
	let compensated: Vec<Option<Vec<f32>>> = measured
		.iter()
		.zip(stated_df)
		.map(|(entry, df)| {
			let df = &df_curves[(*df)? as usize];
			Some(leveled(band.iter().map(|&index| entry.curve[index] - df[index]).collect()))
		})
		.collect();
	let mut by_product: HashMap<u32, BTreeMap<usize, Vec<usize>>> = HashMap::new();
	for (index, curve) in compensated.iter().enumerate() {
		if curve.is_some() {
			by_product.entry(products[index]).or_default().entry(measured[index].site).or_default().push(index);
		}
	}
	let site_average = |indexes: &[usize]| -> Vec<f32> {
		let mut sums = vec![0.0; band.len()];
		for &index in indexes {
			sums.iter_mut().zip(compensated[index].as_deref().unwrap_or_default()).for_each(|(sum, value)| *sum += value);
		}
		sums.into_iter().map(|sum| sum / indexes.len() as f32).collect()
	};
	(0..measured.len())
		.map(|index| {
			compensated[index].as_ref()?;
			let others: Vec<Vec<f32>> = by_product[&products[index]]
				.iter()
				.filter(|(site, _)| **site != measured[index].site)
				.map(|(_, indexes)| site_average(indexes))
				.collect();
			if others.is_empty() {
				return None;
			}
			let mean = (0..band.len()).map(|point| others.iter().map(|curve| curve[point]).sum::<f32>() / others.len() as f32).collect();
			Some(leveled(mean))
		})
		.collect()
}

/// Every DF stated for each kind of headphone.
fn candidates(measured: &[Measured], stated_df: &[Option<u32>]) -> HashMap<Category, BTreeSet<u32>> {
	let mut candidates: HashMap<Category, BTreeSet<u32>> = HashMap::new();
	for (entry, df) in measured.iter().zip(stated_df) {
		candidates.entry(entry.category).or_default().extend(*df);
	}
	candidates
}

fn fit(
	segment: &Segment,
	own_df: u32,
	measured: &[Measured],
	references: &[Option<Vec<f32>>],
	df_curves: &[Vec<f32>],
	candidates: &BTreeSet<u32>,
) -> Option<Fit> {
	let band = fit_band();
	let shared: Vec<usize> = segment.members.iter().copied().filter(|&member| references[member].is_some()).collect();
	if shared.is_empty() {
		return None;
	}
	let mean_gap = |df: u32| -> f32 {
		let curve = &df_curves[df as usize];
		let gaps = shared.iter().map(|&member| {
			let reference = references[member].as_deref().unwrap_or_default();
			let difference = leveled(band.iter().map(|&index| measured[member].curve[index] - curve[index]).collect());
			let squared: f32 = difference.iter().zip(reference).map(|(value, other)| (value - other).powi(2)).sum();
			(squared / band.len() as f32).sqrt()
		});
		gaps.sum::<f32>() / shared.len() as f32
	};
	let (best_df, best_db) =
		candidates.iter().map(|&df| (df, mean_gap(df))).min_by(|a, b| a.1.total_cmp(&b.1)).unwrap_or((own_df, f32::INFINITY));
	Some(Fit { shared_curves: shared.len(), own_db: mean_gap(own_df), best_df, best_db })
}

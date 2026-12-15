//! Runs of one site's measurements that look like they came off one rig. A site can change
//! rigs, like Headphone Database going from a 711 clone to a 5128, so its curves are put in
//! the order they were measured and split where what the guesser makes of them shifts. One
//! curve says little, since a headphone's own sound sways its guess, so a split needs a clear
//! change over many curves on each side. Curves without a date stay together.

use std::collections::BTreeMap;

use eq_db::catalog::Category;

/// Fewer curves than this on one side of a split could be a few odd headphones, not a rig.
const MIN_SEGMENT_CURVES: usize = 20;
/// How much of the average guess has to move to other outputs across a split.
const MIN_SPLIT_SHIFT: f32 = 0.4;

/// One measurement as segmenting sees it.
pub struct Member<'a> {
	pub site: usize,
	pub category: Category,
	/// The DF its site states for it, so curves on two stated rigs never share a run.
	pub stated_df: Option<u32>,
	/// When it was measured, comparable within its site.
	pub order: Option<f64>,
	/// The guesser's probabilities of each output. Measurements without them are left out.
	pub probabilities: Option<&'a [f32]>,
}

pub struct Segment {
	pub site: usize,
	pub category: Category,
	pub stated_df: Option<u32>,
	/// Measurement indexes, in the order they were measured when they have dates.
	pub members: Vec<usize>,
	/// The members' probabilities averaged.
	pub vote: Vec<f32>,
	/// The first and last order key, when the members have dates.
	pub span: Option<(f64, f64)>,
}

pub fn find(members: &[Member]) -> Vec<Segment> {
	let mut runs: BTreeMap<(usize, Category, Option<u32>, bool), Vec<usize>> = BTreeMap::new();
	for (index, member) in members.iter().enumerate() {
		if member.probabilities.is_some() {
			runs.entry((member.site, member.category, member.stated_df, member.order.is_some())).or_default().push(index);
		}
	}
	let mut segments = Vec::new();
	for ((site, category, stated_df, dated), mut run) in runs {
		let pieces = if dated {
			run.sort_by(|&a, &b| members[a].order.unwrap_or_default().total_cmp(&members[b].order.unwrap_or_default()));
			split(run, members)
		} else {
			vec![run]
		};
		for piece in pieces {
			let span =
				dated.then(|| (members[piece[0]].order.unwrap_or_default(), members[*piece.last().unwrap()].order.unwrap_or_default()));
			segments.push(Segment { site, category, stated_df, vote: mean_probabilities(&piece, members), members: piece, span });
		}
	}
	segments
}

/// Splits a run in time order where the average guess shifts most, if it shifts enough, and
/// then each side the same way.
fn split(mut run: Vec<usize>, members: &[Member]) -> Vec<Vec<usize>> {
	if run.len() < 2 * MIN_SEGMENT_CURVES {
		return vec![run];
	}
	let total = sum_probabilities(&run, members);
	let mut before = vec![0.0; total.len()];
	let mut best: Option<(usize, f32)> = None;
	for (count, &member) in run.iter().enumerate().take(run.len() - MIN_SEGMENT_CURVES) {
		before.iter_mut().zip(members[member].probabilities.unwrap_or_default()).for_each(|(sum, probability)| *sum += probability);
		let at = count + 1;
		if at < MIN_SEGMENT_CURVES || members[run[at - 1]].order == members[run[at]].order {
			continue;
		}
		let earlier: Vec<f32> = before.iter().map(|sum| sum / at as f32).collect();
		let later: Vec<f32> = total.iter().zip(&before).map(|(all, sum)| (all - sum) / (run.len() - at) as f32).collect();
		if likeliest(&earlier) == likeliest(&later) {
			continue;
		}
		let shift = earlier.iter().zip(&later).map(|(a, b)| (a - b).abs()).sum::<f32>() / 2.0;
		if best.is_none_or(|(_, most)| shift > most) {
			best = Some((at, shift));
		}
	}
	match best {
		Some((at, shift)) if shift >= MIN_SPLIT_SHIFT => {
			let later = run.split_off(at);
			split(run, members).into_iter().chain(split(later, members)).collect()
		}
		_ => vec![run],
	}
}

fn sum_probabilities(run: &[usize], members: &[Member]) -> Vec<f32> {
	let mut sums = vec![0.0; members[run[0]].probabilities.map_or(0, <[f32]>::len)];
	for &member in run {
		sums.iter_mut().zip(members[member].probabilities.unwrap_or_default()).for_each(|(sum, probability)| *sum += probability);
	}
	sums
}

fn mean_probabilities(run: &[usize], members: &[Member]) -> Vec<f32> {
	sum_probabilities(run, members).iter().map(|sum| sum / run.len() as f32).collect()
}

/// How many curves' worth of doubt a run's mix of rigs starts with, spread evenly over its
/// outputs, so a small run leans less on itself.
const MIX_PSEUDO_CURVES: f64 = 2.0;
const MIX_ROUNDS: usize = 30;

/// The share of a run's curves on each output, learned from them: each curve's guess with the
/// run's mix as a prior, averaged, over and over until it settles. Curves of one run are nearly
/// always off one rig, so this mix is a much better prior than an even one.
pub fn mix(run: &[usize], members: &[Member]) -> Vec<f32> {
	let outputs = members[run[0]].probabilities.map_or(0, <[f32]>::len);
	let mut shares = vec![1.0 / outputs as f64; outputs];
	for _ in 0..MIX_ROUNDS {
		let mut sums = vec![MIX_PSEUDO_CURVES / outputs as f64; outputs];
		for &member in run {
			let posterior = with_prior(members[member].probabilities.unwrap_or_default(), &shares);
			sums.iter_mut().zip(posterior).for_each(|(sum, probability)| *sum += probability);
		}
		let total: f64 = sums.iter().sum();
		shares = sums.iter().map(|sum| sum / total).collect();
	}
	shares.iter().map(|&share| share as f32).collect()
}

/// A curve's probabilities with its run's mix as the prior, in place of the even one it was
/// trained with.
pub fn with_prior(probabilities: &[f32], prior: &[f64]) -> Vec<f64> {
	let weighted: Vec<f64> = probabilities.iter().zip(prior).map(|(&probability, &share)| f64::from(probability) * share).collect();
	let total: f64 = weighted.iter().sum::<f64>().max(f64::MIN_POSITIVE);
	weighted.iter().map(|value| value / total).collect()
}

pub fn likeliest(probabilities: &[f32]) -> usize {
	probabilities.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).map_or(0, |(index, _)| index)
}

#[cfg(test)]
mod tests {
	use super::*;

	const FIRST_RIG: [f32; 3] = [0.8, 0.15, 0.05];
	const SECOND_RIG: [f32; 3] = [0.1, 0.85, 0.05];

	fn member(order: Option<f64>, probabilities: &[f32]) -> Member<'_> {
		Member { site: 0, category: Category::Headphones, stated_df: None, order, probabilities: Some(probabilities) }
	}

	#[test]
	fn a_rig_change_splits_a_site_where_it_happened() {
		let members: Vec<Member> = (0..90).map(|day| member(Some(day as f64), if day < 50 { &FIRST_RIG } else { &SECOND_RIG })).collect();
		let segments = find(&members);
		assert_eq!(segments.len(), 2);
		assert_eq!(segments[0].members.len(), 50);
		assert_eq!(likeliest(&segments[1].vote), 1);
		assert_eq!(segments[1].span, Some((50.0, 89.0)));
	}

	#[test]
	fn a_few_odd_curves_or_undated_ones_dont_split() {
		let members: Vec<Member> =
			(0..90).map(|day| member(Some(day as f64), if day % 9 == 0 || day > 80 { &SECOND_RIG } else { &FIRST_RIG })).collect();
		assert_eq!(find(&members).len(), 1);
		let undated: Vec<Member> = (0..90).map(|day| member(None, if day < 50 { &FIRST_RIG } else { &SECOND_RIG })).collect();
		assert_eq!(find(&undated).len(), 1);
	}

	#[test]
	fn a_runs_mix_outweighs_one_odd_curve_but_not_a_mixed_run() {
		let odd = [0.1, 0.85, 0.05];
		let mostly_first: Vec<Member> = (0..60).map(|day| member(None, if day == 0 { &odd } else { &FIRST_RIG })).collect();
		let run: Vec<usize> = (0..60).collect();
		let prior: Vec<f64> = mix(&run, &mostly_first).iter().map(|&share| f64::from(share)).collect();
		let odd_curve = with_prior(&odd, &prior);
		assert!(odd_curve[0] > 0.8, "{odd_curve:?}");
		let half_and_half: Vec<Member> = (0..60).map(|day| member(None, if day % 2 == 0 { &odd } else { &FIRST_RIG })).collect();
		let prior: Vec<f64> = mix(&run, &half_and_half).iter().map(|&share| f64::from(share)).collect();
		assert_eq!(likeliest(&with_prior(&odd, &prior).iter().map(|&value| value as f32).collect::<Vec<_>>()), 1);
	}

	#[test]
	fn curves_on_two_stated_rigs_never_share_a_run() {
		let mut members: Vec<Member> = (0..10).map(|_| member(None, &FIRST_RIG)).collect();
		members.iter_mut().take(5).for_each(|member| member.stated_df = Some(1));
		assert_eq!(find(&members).len(), 2);
	}
}

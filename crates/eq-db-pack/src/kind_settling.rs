//! Settles each model's kind in two steps. First the sites' votes, the seed and the hand
//! corrections. Then, once the curve guesser is trained, everything known about each model
//! weighed together, which may move a model off the sites' vote.

use std::collections::HashMap;

use eq_db::catalog::{Category, Product};

use crate::compensation::Measured;
use crate::df_guessing::DfColumns;
use crate::df_training::{KindHeldOut, Training};
use crate::kind_curves;
use crate::kind_evidence::{self, ModelEvidence, Weighing};
use crate::kind_seed::Seed;
use crate::kind_sources;
use crate::kinds::{self, Corrections, Label, ModelKind, Settled, Votes};

/// Where the seed, the hand corrections and the sites disagree.
pub struct KindCheck {
	/// Families whose hand correction disagrees with the seed.
	pub seed_conflicts: Vec<usize>,
	/// Seeded families the sites' vote puts down as the other kind, with that vote.
	pub sites_against_seed: Vec<(usize, ModelKind)>,
	/// Each site's calls on seed models, by site.
	pub site_tallies: Vec<kind_sources::Tally>,
	pub unused_seed_rules: Vec<String>,
}

pub struct FirstKinds {
	pub votes: Votes,
	/// Per measurement, the kind its site files it as, when it says.
	pub filed_kinds: Vec<Option<Category>>,
	/// Per family, its kind in the seed.
	pub seed_kinds: Vec<Option<Category>>,
	pub check: KindCheck,
}

/// The sites' votes, with the seed's kinds put in. Hand corrections stay as they are.
pub fn first_kinds(labels: &[Label], family_keys: &[String], corrections: &Corrections, seed: &Seed, site_count: usize) -> FirstKinds {
	let mut votes = kinds::vote(labels, family_keys, corrections);
	let seed_kinds = seed.kinds(family_keys);
	let disagrees_with_seed = |index: usize| seed_kinds[index].is_some_and(|kind| kind != votes.models[index].kind);
	let seed_conflicts: Vec<usize> =
		(0..family_keys.len()).filter(|&index| votes.models[index].settled == Settled::Corrected && disagrees_with_seed(index)).collect();
	let sites_against_seed: Vec<(usize, ModelKind)> = (0..family_keys.len())
		.filter(|&index| !matches!(votes.models[index].settled, Settled::Corrected | Settled::Unlabeled) && disagrees_with_seed(index))
		.map(|index| (index, votes.models[index]))
		.collect();
	kinds::apply_seed(&mut votes, &seed_kinds);
	let check = KindCheck {
		seed_conflicts,
		sites_against_seed,
		site_tallies: kind_sources::site_tallies(labels, &seed_kinds, site_count),
		unused_seed_rules: seed.unused_rules(family_keys),
	};
	FirstKinds { votes, filed_kinds: labels.iter().map(|label| label.kind).collect(), seed_kinds, check }
}

/// What the weighing reads besides the guesser. `family_of` is per measurement, `seed` per family.
pub struct Evidence<'a> {
	pub labels: &'a [Label],
	pub seed: &'a [Option<Category>],
	pub family_of: &'a [usize],
	pub site_count: usize,
}

pub struct SettledByEvidence {
	pub weighing: Weighing,
	pub flips: Vec<kinds::Flip>,
	/// Per measurement, whether its model changed kind.
	pub reweighed: Vec<bool>,
}

/// Weighs everything known about each model, and a model that changes kind takes its rigs'
/// DFs for the new one. `rig_ids` is per measurement.
pub fn settle_with_evidence(
	training: &Training,
	evidence: &Evidence,
	votes: &mut Votes,
	products: &mut [Product],
	measured: &mut [Measured],
	rig_ids: &[&str],
	columns: &mut DfColumns,
) -> SettledByEvidence {
	let weighing = weigh(training, measured, evidence);
	let flips = kinds::settle_by_weight(votes, &weighing.in_ear_chance);
	let flipped: HashMap<usize, Category> = flips.iter().map(|flip| (flip.model, flip.to)).collect();
	for product in products.iter_mut() {
		if let Some(&kind) = flipped.get(&(product.family as usize)) {
			product.category = kind;
		}
	}
	let mut reweighed = vec![false; measured.len()];
	for (index, entry) in measured.iter_mut().enumerate() {
		let Some(&kind) = flipped.get(&evidence.family_of[index]) else { continue };
		entry.category = kind;
		columns.restate(index, rig_ids[index], kind);
		reweighed[index] = true;
	}
	SettledByEvidence { weighing, flips, reweighed }
}

/// Each model's sites' calls, and its curves' mean in-ear share from networks that never saw
/// that product, or from the trained guesser for curves it didn't learn from.
fn weigh(training: &Training, measured: &[Measured], evidence: &Evidence) -> Weighing {
	let mut shares: Vec<Option<f32>> = vec![None; measured.len()];
	for guess in &training.kind_by_product {
		shares[guess.measurement] = Some(guess.in_ear_share);
	}
	let unseen: Vec<KindHeldOut> = measured
		.iter()
		.enumerate()
		.filter(|(index, _)| shares[*index].is_none())
		.filter_map(|(measurement, entry)| Some(KindHeldOut { measurement, in_ear_share: training.guesser.in_ear_share(entry.curve)? }))
		.collect();
	let every_curve: Vec<KindHeldOut> = training.kind_by_product.iter().copied().chain(unseen).collect();
	let family_count = evidence.seed.len();
	let curve_shares = kind_curves::mean_by_family(&every_curve, evidence.family_of, family_count);
	let models: Vec<ModelEvidence> = kind_evidence::site_calls(evidence.labels, family_count)
		.into_iter()
		.zip(curve_shares)
		.map(|(calls, curve_share)| ModelEvidence { calls, curve_share })
		.collect();
	kind_evidence::weigh(models, evidence.labels, evidence.seed, evidence.site_count)
}

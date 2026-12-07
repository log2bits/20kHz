//! Settles each model's kind from the sites' votes, the seed and the hand corrections.

use eq_db::catalog::Category;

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

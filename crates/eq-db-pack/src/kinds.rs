//! What kind of headphone each model is. Each site that files a model gets one vote, however
//! many curves it has of it, and a hand-checked corrections file overrides the vote.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use eq_db::catalog::Category;
use serde::Deserialize;

use crate::kind_model::{self, KindShares};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
	Headphones,
	Iem,
	/// Open in-ears like the FiiO FF1. They share the in-ear rigs and DFs but not the shape, so
	/// the guesser doesn't learn from them.
	Earbuds,
}

impl Kind {
	pub fn category(self) -> Category {
		match self {
			Kind::Headphones => Category::Headphones,
			Kind::Iem | Kind::Earbuds => Category::Iem,
		}
	}
}

/// Model keys, as `brand/model`, whose kind was checked by hand.
#[derive(Debug, Default, Deserialize)]
pub struct Corrections {
	#[serde(default)]
	models: BTreeMap<String, Kind>,
}

impl Corrections {
	pub fn load(path: &Path) -> Result<Corrections, String> {
		let text = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
		serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))
	}
}

/// How a model's kind was settled.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Settled {
	Corrected,
	/// In the seed, checked outside the measurement sites.
	Seeded,
	/// No site files it, so the kind model decided. `share_percent` is how much of its guess
	/// went to in-ears or headphones, whichever it picked.
	Model { share_percent: u8 },
	/// Every site that files it agrees.
	Agreed { sites: usize },
	Outvoted { sites: usize, against: usize },
	/// As many sites one way as the other, so its curves' count broke the tie.
	Tied { sites: usize },
	/// No site says, so it's guessed to be an in-ear, the commoner kind.
	Unlabeled,
}

#[derive(Debug, Clone, Copy)]
pub struct ModelKind {
	pub kind: Kind,
	pub settled: Settled,
}

/// One curve's say in its model's kind.
pub struct Label<'a> {
	pub model: usize,
	pub site: usize,
	pub source: &'a str,
	pub kind: Option<Kind>,
}

pub struct Votes {
	pub models: Vec<ModelKind>,
	/// Corrections naming a model the pack never saw, likely after a rename.
	pub unused_corrections: Vec<String>,
}

/// A site's source and how many of its curves of a model it files as each kind.
type SiteCounts<'a> = (&'a str, HashMap<Kind, usize>);

/// `model_keys` are indexed by `Label::model`.
pub fn vote(labels: &[Label], model_keys: &[String], corrections: &Corrections) -> Votes {
	let earbud_sources: HashSet<&str> =
		labels.iter().filter(|label| label.kind == Some(Kind::Earbuds)).map(|label| label.source).collect();
	let mut per_site: Vec<BTreeMap<usize, SiteCounts>> = vec![BTreeMap::new(); model_keys.len()];
	for label in labels {
		if let Some(kind) = label.kind {
			*per_site[label.model].entry(label.site).or_insert((label.source, HashMap::new())).1.entry(kind).or_default() += 1;
		}
	}
	let models = model_keys
		.iter()
		.zip(&per_site)
		.map(|(key, sites)| match corrections.models.get(key) {
			Some(&kind) => ModelKind { kind, settled: Settled::Corrected },
			None => settle(sites.values().map(|(source, counts)| (earbud_sources.contains(source), counts))),
		})
		.collect();
	let keys: HashSet<&String> = model_keys.iter().collect();
	let unused_corrections = corrections.models.keys().filter(|key| !keys.contains(key)).cloned().collect();
	Votes { models, unused_corrections }
}

/// The share the kind model needs to count as sure whether a model is an in-ear. Sure guesses
/// that disagree with the sites go in the review list, but don't change the kind: on the first
/// try, sure overrules were mostly wrong on consumer headphones the seed barely covers.
pub const MODEL_SURE_SHARE: f32 = 0.95;
const PERCENT: f32 = 100.0;

/// A model whose sites the kind model is sure are wrong, for review.
pub struct Doubted {
	pub model: usize,
	pub from: Kind,
	pub to: Kind,
	pub share: f32,
}

/// Seeded models take their checked kind, and models no site files take the kind model's. Hand
/// corrections stay as they are. Returns the models whose sites the kind model is sure are
/// wrong. `shares` are the kind model's, per model.
pub fn settle_with_checks(votes: &mut Votes, seed: &[Option<Kind>], shares: &[Option<KindShares>]) -> Vec<Doubted> {
	let mut doubted = Vec::new();
	for (index, model) in votes.models.iter_mut().enumerate() {
		if model.settled == Settled::Corrected {
			continue;
		}
		if let Some(kind) = seed[index] {
			*model = ModelKind { kind, settled: Settled::Seeded };
			continue;
		}
		let Some(shares) = shares[index] else { continue };
		let in_ear = kind_model::in_ear_share(&shares);
		let share = in_ear.max(1.0 - in_ear);
		let category = if in_ear >= 0.5 { Category::Iem } else { Category::Headphones };
		let kind = match category {
			Category::Headphones => Kind::Headphones,
			Category::Iem if shares[kind_model::class_of(Kind::Earbuds)] > shares[kind_model::class_of(Kind::Iem)] => Kind::Earbuds,
			Category::Iem => Kind::Iem,
		};
		if model.settled == Settled::Unlabeled {
			*model = ModelKind { kind, settled: Settled::Model { share_percent: (share * PERCENT).round() as u8 } };
		} else if share >= MODEL_SURE_SHARE && model.kind.category() != category {
			doubted.push(Doubted { model: index, from: model.kind, to: kind, share });
		}
	}
	doubted
}

/// First in-ear or not, then, among sites that file earbuds apart, whether it's earbuds.
fn settle<'a>(sites: impl Iterator<Item = (bool, &'a HashMap<Kind, usize>)>) -> ModelKind {
	let site_votes: Vec<(bool, Kind, &HashMap<Kind, usize>)> =
		sites.map(|(files_earbuds, counts)| (files_earbuds, most_counted(counts), counts)).collect();
	if site_votes.is_empty() {
		return ModelKind { kind: Kind::Iem, settled: Settled::Unlabeled };
	}
	let headphone_sites = site_votes.iter().filter(|(_, kind, _)| *kind == Kind::Headphones).count();
	let in_ear_sites = site_votes.len() - headphone_sites;
	let curves_of = |wanted: fn(Kind) -> bool| -> usize {
		site_votes.iter().flat_map(|(_, _, counts)| counts.iter()).filter(|(kind, _)| wanted(**kind)).map(|(_, count)| count).sum()
	};
	let headphones = match headphone_sites.cmp(&in_ear_sites) {
		std::cmp::Ordering::Greater => true,
		std::cmp::Ordering::Less => false,
		std::cmp::Ordering::Equal => curves_of(|kind| kind == Kind::Headphones) > curves_of(|kind| kind != Kind::Headphones),
	};
	let (agreeing, against) = if headphones { (headphone_sites, in_ear_sites) } else { (in_ear_sites, headphone_sites) };
	let settled = match against {
		0 => Settled::Agreed { sites: agreeing },
		_ if agreeing == against => Settled::Tied { sites: agreeing + against },
		_ => Settled::Outvoted { sites: agreeing, against },
	};
	let kind = if headphones {
		Kind::Headphones
	} else {
		let earbud_votes = site_votes.iter().filter(|(files_earbuds, kind, _)| *files_earbuds && *kind == Kind::Earbuds).count();
		let iem_votes = site_votes.iter().filter(|(files_earbuds, kind, _)| *files_earbuds && *kind == Kind::Iem).count();
		if earbud_votes > iem_votes { Kind::Earbuds } else { Kind::Iem }
	};
	ModelKind { kind, settled }
}

fn most_counted(counts: &HashMap<Kind, usize>) -> Kind {
	counts.iter().max_by_key(|&(&kind, &count)| (count, std::cmp::Reverse(kind))).map(|(&kind, _)| kind).unwrap_or(Kind::Iem)
}

#[cfg(test)]
mod tests {
	use super::*;

	fn label(model: usize, site: usize, source: &'static str, kind: Kind) -> Label<'static> {
		Label { model, site, source, kind: Some(kind) }
	}

	#[test]
	fn a_site_votes_once_however_many_curves_it_has() {
		let mut labels: Vec<Label> = (0..20).map(|_| label(0, 0, "a", Kind::Headphones)).collect();
		labels.push(label(0, 1, "b", Kind::Iem));
		labels.push(label(0, 2, "c", Kind::Iem));
		let votes = vote(&labels, &["apple/airpods4".into()], &Corrections::default());
		assert_eq!(votes.models[0].kind, Kind::Iem);
		assert_eq!(votes.models[0].settled, Settled::Outvoted { sites: 2, against: 1 });
	}

	#[test]
	fn only_sites_that_file_earbuds_apart_say_whether_its_earbuds() {
		let mut labels = vec![label(0, 0, "a", Kind::Iem), label(0, 1, "b", Kind::Iem), label(0, 2, "c", Kind::Earbuds)];
		labels.push(label(1, 2, "c", Kind::Iem));
		let votes = vote(&labels, &["fiio/ff1".into(), "other/iem".into()], &Corrections::default());
		assert_eq!(votes.models[0].kind, Kind::Earbuds);
		assert_eq!(votes.models[0].settled, Settled::Agreed { sites: 3 });
	}

	#[test]
	fn a_correction_wins_and_an_unknown_one_is_reported() {
		let corrections = Corrections {
			models: [("audeze/lcd2".to_string(), Kind::Headphones), ("gone/model".to_string(), Kind::Iem)].into(),
		};
		let votes = vote(&[label(0, 0, "a", Kind::Iem)], &["audeze/lcd2".into()], &corrections);
		assert_eq!(votes.models[0].kind, Kind::Headphones);
		assert_eq!(votes.unused_corrections, vec!["gone/model".to_string()]);
	}
}

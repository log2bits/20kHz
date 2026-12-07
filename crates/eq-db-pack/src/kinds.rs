//! What kind of headphone each model is. Each site that files a model gets one vote, however
//! many curves it has of it, and a hand-checked corrections file overrides the vote. Earbuds
//! count as in-ears, since they take the same rigs and DFs, and only a lookup tells most apart.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use eq_db::catalog::Category;
use serde::Deserialize;

/// Model keys, as `brand/model`, whose kind was checked by hand.
#[derive(Debug, Default, Deserialize)]
pub struct Corrections {
	#[serde(default)]
	models: BTreeMap<String, Category>,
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
	/// Every site that files it agrees.
	Agreed { sites: usize },
	Outvoted { sites: usize, against: usize },
	/// As many sites one way as the other, so its curves' count broke the tie.
	Tied { sites: usize },
	/// No site says, so it's taken for an in-ear, the commoner kind, until its curves are weighed.
	Unlabeled,
	/// Its sites and curves, weighed together, overrule the sites' vote.
	Weighed,
}

#[derive(Debug, Clone, Copy)]
pub struct ModelKind {
	pub kind: Category,
	pub settled: Settled,
}

/// One curve's say in its model's kind.
pub struct Label {
	pub model: usize,
	pub site: usize,
	pub kind: Option<Category>,
}

pub struct Votes {
	pub models: Vec<ModelKind>,
	/// Corrections naming a model the pack never saw, likely after a rename.
	pub unused_corrections: Vec<String>,
}

/// `model_keys` are indexed by `Label::model`.
pub fn vote(labels: &[Label], model_keys: &[String], corrections: &Corrections) -> Votes {
	// How many of each site's curves of a model it files as each kind.
	let mut per_site: Vec<BTreeMap<usize, HashMap<Category, usize>>> = vec![BTreeMap::new(); model_keys.len()];
	for label in labels {
		if let Some(kind) = label.kind {
			*per_site[label.model].entry(label.site).or_default().entry(kind).or_default() += 1;
		}
	}
	let models = model_keys
		.iter()
		.zip(&per_site)
		.map(|(key, sites)| match corrections.models.get(key) {
			Some(&kind) => ModelKind { kind, settled: Settled::Corrected },
			None => settle(sites.values()),
		})
		.collect();
	let keys: HashSet<&String> = model_keys.iter().collect();
	let unused_corrections = corrections.models.keys().filter(|key| !keys.contains(key)).cloned().collect();
	Votes { models, unused_corrections }
}

/// Seeded models take their checked kind, and hand corrections stay as they are.
pub fn apply_seed(votes: &mut Votes, seed: &[Option<Category>]) {
	for (model, seed_kind) in votes.models.iter_mut().zip(seed) {
		if let (Some(kind), false) = (*seed_kind, model.settled == Settled::Corrected) {
			*model = ModelKind { kind, settled: Settled::Seeded };
		}
	}
}

/// A model whose kind the weighing changed from the sites' vote.
pub struct Flip {
	pub model: usize,
	pub from: ModelKind,
	pub to: Category,
	pub in_ear_chance: f32,
}

/// How sure the weighing must be to overrule the sites' vote. Its chance is calibrated on seed
/// models, which are easier than the rest: on the first run every checked flip at 90% or more
/// was right, and below that about half were.
pub const FLIP_SURE_CHANCE: f32 = 0.9;

/// Models outside the seed and the hand corrections take the kind their weighed chance favors,
/// when it's sure enough. `in_ear_chance` is per model.
pub fn settle_by_weight(votes: &mut Votes, in_ear_chance: &[f32]) -> Vec<Flip> {
	let mut flips = Vec::new();
	for (model, (kind, &chance)) in votes.models.iter_mut().zip(in_ear_chance).enumerate() {
		if matches!(kind.settled, Settled::Corrected | Settled::Seeded) {
			continue;
		}
		let weighed = if chance >= 0.5 { Category::Iem } else { Category::Headphones };
		let weighed_chance = if weighed == Category::Iem { chance } else { 1.0 - chance };
		if weighed != kind.kind && weighed_chance >= FLIP_SURE_CHANCE {
			flips.push(Flip { model, from: *kind, to: weighed, in_ear_chance: chance });
			*kind = ModelKind { kind: weighed, settled: Settled::Weighed };
		}
	}
	flips
}

/// The kind most sites file it as, with its curves' count breaking a tie.
fn settle<'a>(sites: impl Iterator<Item = &'a HashMap<Category, usize>>) -> ModelKind {
	let site_votes: Vec<(Category, &HashMap<Category, usize>)> = sites.map(|counts| (most_counted(counts), counts)).collect();
	if site_votes.is_empty() {
		return ModelKind { kind: Category::Iem, settled: Settled::Unlabeled };
	}
	let headphone_sites = site_votes.iter().filter(|(kind, _)| *kind == Category::Headphones).count();
	let in_ear_sites = site_votes.len() - headphone_sites;
	let curves_of = |wanted: Category| -> usize { site_votes.iter().filter_map(|(_, counts)| counts.get(&wanted)).sum() };
	let kind = match headphone_sites.cmp(&in_ear_sites) {
		std::cmp::Ordering::Greater => Category::Headphones,
		std::cmp::Ordering::Less => Category::Iem,
		std::cmp::Ordering::Equal if curves_of(Category::Headphones) > curves_of(Category::Iem) => Category::Headphones,
		std::cmp::Ordering::Equal => Category::Iem,
	};
	let (agreeing, against) = if kind == Category::Headphones { (headphone_sites, in_ear_sites) } else { (in_ear_sites, headphone_sites) };
	let settled = match against {
		0 => Settled::Agreed { sites: agreeing },
		_ if agreeing == against => Settled::Tied { sites: agreeing + against },
		_ => Settled::Outvoted { sites: agreeing, against },
	};
	ModelKind { kind, settled }
}

/// The kind a site files most of its curves of a model as, headphones on a tie as before.
pub fn most_counted(counts: &HashMap<Category, usize>) -> Category {
	counts.iter().max_by_key(|&(&kind, &count)| (count, kind == Category::Headphones)).map(|(&kind, _)| kind).unwrap_or(Category::Iem)
}

#[cfg(test)]
mod tests {
	use super::*;

	fn label(model: usize, site: usize, kind: Category) -> Label {
		Label { model, site, kind: Some(kind) }
	}

	#[test]
	fn a_site_votes_once_however_many_curves_it_has() {
		let mut labels: Vec<Label> = (0..20).map(|_| label(0, 0, Category::Headphones)).collect();
		labels.push(label(0, 1, Category::Iem));
		labels.push(label(0, 2, Category::Iem));
		let votes = vote(&labels, &["apple/airpods4".into()], &Corrections::default());
		assert_eq!(votes.models[0].kind, Category::Iem);
		assert_eq!(votes.models[0].settled, Settled::Outvoted { sites: 2, against: 1 });
	}

	#[test]
	fn a_correction_wins_and_an_unknown_one_is_reported() {
		let corrections = Corrections {
			models: [("audeze/lcd2".to_string(), Category::Headphones), ("gone/model".to_string(), Category::Iem)].into(),
		};
		let votes = vote(&[label(0, 0, Category::Iem)], &["audeze/lcd2".into()], &corrections);
		assert_eq!(votes.models[0].kind, Category::Headphones);
		assert_eq!(votes.unused_corrections, vec!["gone/model".to_string()]);
	}
}

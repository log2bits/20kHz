//! Kinds checked outside the measurement sites, the only labels the kind model learns from.
//! Rules match model keys by prefix, or exactly, and the longest matching rule wins.

use std::collections::HashSet;
use std::path::Path;

use serde::Deserialize;

use crate::kinds::Kind;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum SeedKind {
	Headphones,
	InEar,
	Earbuds,
	/// Checked but not settled, so it stays out of the seed even under a brand rule.
	Skip,
}

#[derive(Debug, Deserialize)]
struct Rule {
	key: String,
	kind: SeedKind,
	#[serde(default)]
	exact: bool,
	/// Where the kind was checked. Kept in the file for review, not used here.
	#[allow(dead_code)]
	source: String,
}

#[derive(Debug, Default, Deserialize)]
pub struct Seed {
	rules: Vec<Rule>,
}

impl Seed {
	pub fn load(path: &Path) -> Result<Seed, String> {
		let text = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
		serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))
	}

	fn rule_for(&self, model_key: &str) -> Option<&Rule> {
		self.rules
			.iter()
			.filter(|rule| if rule.exact { model_key == rule.key } else { model_key.starts_with(&rule.key) })
			.max_by_key(|rule| (rule.key.len(), rule.exact))
	}

	/// The checked kind of each model, None when no rule covers it or the rule skips it.
	pub fn kinds(&self, model_keys: &[String]) -> Vec<Option<Kind>> {
		model_keys
			.iter()
			.map(|key| match self.rule_for(key)?.kind {
				SeedKind::Headphones => Some(Kind::Headphones),
				SeedKind::InEar => Some(Kind::Iem),
				SeedKind::Earbuds => Some(Kind::Earbuds),
				SeedKind::Skip => None,
			})
			.collect()
	}

	/// Rules that match no model, likely a misspelled key.
	pub fn unused_rules(&self, model_keys: &[String]) -> Vec<String> {
		let used: HashSet<&str> = model_keys.iter().filter_map(|key| self.rule_for(key)).map(|rule| rule.key.as_str()).collect();
		self.rules.iter().map(|rule| rule.key.as_str()).filter(|key| !used.contains(key)).map(str::to_string).collect()
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	fn rule(key: &str, kind: SeedKind, exact: bool) -> Rule {
		Rule { key: key.into(), kind, exact, source: String::new() }
	}

	#[test]
	fn the_longest_rule_wins_and_skip_leaves_a_model_out() {
		let seed = Seed {
			rules: vec![
				rule("kinera/", SeedKind::InEar, false),
				rule("kinera/freya", SeedKind::Skip, false),
				rule("apple/airpods", SeedKind::InEar, false),
				rule("apple/airpodsmax", SeedKind::Headphones, false),
				rule("sony/mdr7506", SeedKind::Headphones, true),
			],
		};
		let keys: Vec<String> = ["kinera/celest", "kinera/freya", "apple/airpodspro2", "apple/airpodsmax", "sony/mdr7506", "sony/mdr7506x", "x/y"]
			.map(String::from)
			.into();
		assert_eq!(
			seed.kinds(&keys),
			vec![Some(Kind::Iem), None, Some(Kind::Iem), Some(Kind::Headphones), Some(Kind::Headphones), None, None]
		);
		assert!(seed.unused_rules(&keys).is_empty());
	}
}

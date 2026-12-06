//! Well-known targets, listed by hand in `target_registry.json` with their rig, DF, maker and a
//! source for the rig. Sites carry them under many names, so each entry lists its aliases.
//! A target's shape can't say what rig it was drawn on (a preference tilt hides the gap
//! between DFs), so for these the list decides, not the guesser.

use std::collections::HashSet;
use std::fs;
use std::path::Path;

use eq_db::catalog::{Catalog, Category};
use serde::Deserialize;

#[derive(Deserialize)]
struct RegistryFile {
	entries: Vec<EntrySource>,
}

#[derive(Deserialize)]
struct EntrySource {
	name: String,
	category: Category,
	rank: u32,
	made_by: String,
	rig: String,
	df: String,
	rig_source: String,
	aliases: Vec<String>,
}

/// One listed target, with its rig and DFs checked against the catalog.
pub struct Entry {
	pub name: String,
	pub category: Category,
	pub rank: u32,
	pub made_by: String,
	pub rig: String,
	/// Index into the catalog's DF list.
	pub df: u32,
	pub rig_source: String,
	aliases: HashSet<String>,
}

impl Entry {
	pub fn has_alias(&self, name: &str) -> bool {
		self.aliases.contains(&comparable_name(name))
	}
}

#[derive(Default)]
pub struct Registry {
	pub entries: Vec<Entry>,
}

/// Lowercase, single spaced, with the increment sign and the Greek delta read as one.
pub fn comparable_name(name: &str) -> String {
	name.replace('\u{2206}', "\u{394}").to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn load(path: &Path, catalog: &Catalog) -> Result<Registry, String> {
	let text = fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
	let parsed: RegistryFile = serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))?;
	let df_index = |id: &str| -> Result<u32, String> {
		catalog
			.diffuse_fields
			.iter()
			.position(|field| field.builtin.as_deref() == Some(id))
			.map(|index| index as u32)
			.ok_or_else(|| format!("{}: no DF with id {id}", path.display()))
	};
	let mut entries = Vec::new();
	for source in parsed.entries {
		if !catalog.rigs.iter().any(|rig| rig.id == source.rig) {
			return Err(format!("{}: {} names rig {}, which the catalog doesn't list", path.display(), source.name, source.rig));
		}
		entries.push(Entry {
			df: df_index(&source.df)?,
			aliases: source.aliases.iter().map(|alias| comparable_name(alias)).collect(),
			name: source.name,
			category: source.category,
			rank: source.rank,
			made_by: source.made_by,
			rig: source.rig,
			rig_source: source.rig_source,
		});
	}
	Ok(Registry { entries })
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn names_compare_loosely() {
		assert_eq!(comparable_name("  \u{2206} JM-1  for 711 "), comparable_name("\u{394} jm-1 for 711"));
		assert_eq!(comparable_name("Harman IE 2019"), "harman ie 2019");
	}
}

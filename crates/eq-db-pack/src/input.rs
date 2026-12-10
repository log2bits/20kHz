//! Reads what the scraper wrote to `scraper/out`: the manifest, the sites, their targets and
//! every curve file.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use eq_db::grid::{self, Resampled};
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct Record {
	pub source: String,
	pub measurer: String,
	pub folder: String,
	pub rig: String,
	#[serde(rename = "rigLabel")]
	pub rig_label: String,
	pub model: String,
	pub brand: String,
	pub channels: BTreeMap<String, u32>,
	pub url: String,
	/// peqDB's own split, "IE" or "OE".
	pub category: Option<String>,
	/// What the curve file's own header says, when it has one.
	#[serde(default)]
	pub header: Option<CurveHeader>,
	/// When the scraper first fetched it, in seconds since 1970.
	#[serde(default)]
	pub fetched: Option<u64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct CurveHeader {
	/// When it was measured, as the measuring software wrote it.
	pub date: Option<String>,
}

impl Record {
	pub fn date(&self) -> Option<&str> {
		self.header.as_ref()?.date.as_deref()
	}
}

#[derive(Debug, Clone, Deserialize)]
pub struct SiteInfo {
	pub source: String,
	pub folder: String,
	pub base: Option<String>,
	pub category: Option<String>,
	/// Which of the site's own words named its rig, like its rig description. None when no
	/// words did, as on AutoEQ, where each model's rig is listed on its own.
	#[serde(rename = "rigSource", default)]
	pub rig_source: Option<String>,
	/// Set when the site marks which curves come from which rig, so each curve's rig is its own.
	#[serde(rename = "rigMarker", default)]
	pub rig_marker: Option<serde_json::Value>,
}

impl SiteInfo {
	/// Whether one rig was named for all the site's curves, which may be the rig it has now
	/// rather than the one each curve came off.
	pub fn rig_named_site_wide(&self) -> bool {
		self.rig_source.is_some() && self.rig_marker.is_none()
	}
}

#[derive(Debug, Clone, Deserialize)]
pub struct TargetRecord {
	pub source: String,
	pub folder: String,
	pub name: String,
}

pub struct Scrape {
	root: PathBuf,
}

impl Scrape {
	pub fn new(root: &Path) -> Scrape {
		Scrape { root: root.to_path_buf() }
	}

	pub fn records(&self) -> Result<Vec<Record>, String> {
		let text = read(&self.root.join("manifest.jsonl"))?;
		text.lines()
			.filter(|line| !line.trim().is_empty())
			.enumerate()
			.map(|(number, line)| serde_json::from_str(line).map_err(|error| format!("manifest.jsonl line {}: {error}", number + 1)))
			.collect()
	}

	pub fn sites(&self) -> Result<Vec<SiteInfo>, String> {
		serde_json::from_str(&read(&self.root.join("sites.json"))?).map_err(|error| format!("sites.json: {error}"))
	}

	/// squig.link's targets in `targets.jsonl`, then any other source's `targets-*.jsonl`.
	pub fn targets(&self) -> Result<Vec<TargetRecord>, String> {
		let mut files = vec![self.root.join("targets.jsonl")];
		let mut others: Vec<PathBuf> = fs::read_dir(&self.root)
			.map_err(|error| format!("{}: {error}", self.root.display()))?
			.filter_map(|entry| entry.ok().map(|entry| entry.path()))
			.filter(|path| {
				path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.starts_with("targets-") && name.ends_with(".jsonl"))
			})
			.collect();
		others.sort();
		files.extend(others);
		let mut records = Vec::new();
		for file in files {
			let name = file.display().to_string();
			for line in read(&file)?.lines().filter(|line| !line.trim().is_empty()) {
				records.push(serde_json::from_str(line).map_err(|error| format!("{name}: {error}"))?);
			}
		}
		Ok(records)
	}

	/// One channel of a measurement on the grid. None when the file is missing or unreadable.
	pub fn curve(&self, record: &Record, channel: &str) -> Option<Resampled> {
		let path = self
			.root
			.join("curves")
			.join(safe_name(&record.source))
			.join(folder_segment(&record.folder))
			.join(safe_name(&record.model))
			.join(format!("{channel}.txt"));
		parse_curve(&fs::read_to_string(path).ok()?)
	}

	pub fn target(&self, target: &TargetRecord) -> Option<Resampled> {
		let path = self
			.root
			.join("targets")
			.join(safe_name(&target.source))
			.join(folder_segment(&target.folder))
			.join(format!("{}.txt", safe_name(&target.name)));
		parse_curve(&fs::read_to_string(path).ok()?)
	}
}

fn read(path: &Path) -> Result<String, String> {
	fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))
}

/// The scraper's file names: anything outside letters, digits, `_ . -` and space becomes
/// `_`, then runs of spaces collapse. Matches `safeName` in scraper/lib/store.js.
pub fn safe_name(name: &str) -> String {
	let mut replaced = String::new();
	let mut in_run = false;
	for character in name.chars() {
		let kept = character.is_ascii_alphanumeric() || "_.- ".contains(character);
		if kept {
			replaced.push(character);
			in_run = false;
		} else if !in_run {
			replaced.push('_');
			in_run = true;
		}
	}
	replaced.split(' ').filter(|piece| !piece.is_empty()).collect::<Vec<_>>().join(" ")
}

/// A site's folder as one path piece, empty for the root. Matches `folderSegment`.
pub fn folder_segment(folder: &str) -> String {
	let trimmed = folder.strip_prefix('/').unwrap_or(folder);
	let trimmed = trimmed.strip_suffix('/').unwrap_or(trimmed);
	if trimmed.is_empty() {
		String::new()
	} else {
		safe_name(&trimmed.replace('/', "-"))
	}
}

/// `hz<TAB>db` lines. Comments start with `*` or `#`. Commas count as decimal points, as the
/// compression harness read them.
pub fn parse_curve(text: &str) -> Option<Resampled> {
	let points: Vec<(f64, f64)> = text
		.lines()
		.map(str::trim)
		.filter(|line| !line.is_empty() && !line.starts_with('*') && !line.starts_with('#'))
		.filter_map(|line| {
			let line = line.replace(',', ".");
			let mut fields = line.split_whitespace();
			let hz = fields.next()?.parse::<f64>().ok()?;
			let db = fields.next()?.parse::<f64>().ok()?;
			Some((hz, db))
		})
		.collect();
	grid::resample(&points)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn file_names_match_the_scraper() {
		assert_eq!(safe_name("MOONDROP(水月雨) Blessing 2"), "MOONDROP_ Blessing 2");
		assert_eq!(safe_name("Sennheiser HD 650/HD 6XX (2020)"), "Sennheiser HD 650_HD 6XX _2020_");
		assert_eq!(folder_segment("/"), "");
		assert_eq!(folder_segment("/iem/711/"), "iem-711");
	}

	#[test]
	fn a_text_curve_parses_and_skips_comments() {
		let curve = parse_curve("* header\n20\t80\n1000\t85.5\n20000\t70\n").unwrap();
		assert_eq!(curve.values.len(), grid::GRID_POINTS);
		assert!(parse_curve("nothing here").is_none());
	}
}

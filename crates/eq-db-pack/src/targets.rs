//! The targets file's curves, and the targets and bounds listed by hand in `targets.json`.
//! Each entry there names its files, upper then lower for bounds, relative to the repo root.

use std::fs;
use std::path::Path;

use eq_core::parse::{parse_curve, ParseOptions};
use eq_db::catalog::{Category, Target, TargetDf, TargetKind};
use eq_db::grid;
use serde::Deserialize;

#[derive(Deserialize)]
struct TargetList {
	targets: Vec<TargetSource>,
}

#[derive(Deserialize)]
struct TargetSource {
	name: String,
	kind: TargetKind,
	category: Category,
	credit: String,
	#[serde(default)]
	url: String,
	files: Vec<String>,
	#[serde(default)]
	dev_only: bool,
}

/// Every curve in the targets file, on the grid: targets, bounds and site Diffuse Fields.
#[derive(Default)]
pub struct TargetCurves {
	pub curves: Vec<Vec<f32>>,
}

impl TargetCurves {
	/// Adds a curve and returns its index in the file.
	pub fn push(&mut self, curve: Vec<f32>) -> u32 {
		self.curves.push(curve);
		(self.curves.len() - 1) as u32
	}
}

pub struct LoadedTargets {
	pub targets: Vec<Target>,
	pub left_out: usize,
}

/// Reads the list and adds its curves to `file`. Dev-only targets are left out unless
/// `include_dev_only`.
pub fn load(list: &Path, root: &Path, include_dev_only: bool, file: &mut TargetCurves) -> Result<LoadedTargets, String> {
	let text = fs::read_to_string(list).map_err(|error| format!("{}: {error}", list.display()))?;
	let parsed: TargetList = serde_json::from_str(&text).map_err(|error| format!("{}: {error}", list.display()))?;
	let mut loaded = LoadedTargets { targets: Vec::new(), left_out: 0 };
	for source in parsed.targets {
		if source.dev_only && !include_dev_only {
			loaded.left_out += 1;
			continue;
		}
		if source.files.len() != source.kind.curve_count() {
			return Err(format!("{} needs {} files", source.name, source.kind.curve_count()));
		}
		let first = file.curves.len();
		for name in &source.files {
			let path = root.join(name);
			let text = fs::read_to_string(&path).map_err(|error| format!("{}: {error}", path.display()))?;
			// The app's own parser, since hand-made files come in every format it reads.
			let parsed = parse_curve(&text, name, &ParseOptions::default()).map_err(|error| format!("{}: {error}", path.display()))?;
			let curve = parsed.curves.first().ok_or_else(|| format!("{}: no curve in it", path.display()))?;
			let points: Vec<(f64, f64)> = curve.frequencies.iter().copied().zip(curve.values.iter().copied()).collect();
			let resampled = grid::resample(&points).ok_or_else(|| format!("{}: too few points", path.display()))?;
			file.push(resampled.values);
		}
		loaded.targets.push(Target {
			name: source.name,
			kind: source.kind,
			category: source.category,
			credit: source.credit,
			url: source.url,
			first_curve: first as u32,
			df: None,
			df_source: TargetDf::Compensated,
			guess_sureness: 0,
			sites: 1,
			dev_only: source.dev_only,
			rig: None,
			rank: None,
		});
	}
	Ok(loaded)
}

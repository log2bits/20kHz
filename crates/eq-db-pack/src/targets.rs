//! The targets file's curves, and the targets and bounds listed by hand in `targets.json`.
//! Each entry there names its files, upper then lower for bounds, relative to the repo root.
//! An entry drawn with another DF off than its category's reference names that built-in DF in
//! `drawn_with_df`, and its curves are moved onto the reference, so they line up with the
//! measurements they're shown against.

use std::fs;
use std::path::Path;

use eq_core::compensation::builtin_compensation;
use eq_core::parse::{parse_curve, ParseOptions};
use eq_db::catalog::{Category, Target, TargetDf, TargetKind};
use eq_db::grid;
use serde::Deserialize;

use crate::rig_conversion::reference_builtin;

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
	/// The built-in DF its curves were drawn with off, by id, when that isn't its category's
	/// reference.
	#[serde(default)]
	drawn_with_df: Option<String>,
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
		let shift = match &source.drawn_with_df {
			Some(id) => Some(shift_to_reference(id, source.category)?),
			None => None,
		};
		for name in &source.files {
			let mut values = read_on_grid(root, name)?;
			if let Some(shift) = &shift {
				values.iter_mut().zip(shift).for_each(|(value, step)| *value += step);
			}
			file.push(values);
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

/// A hand-made curve file on the grid. The app's own parser reads it, since these come in
/// every format it reads.
fn read_on_grid(root: &Path, name: &str) -> Result<Vec<f32>, String> {
	let path = root.join(name);
	let text = fs::read_to_string(&path).map_err(|error| format!("{}: {error}", path.display()))?;
	let parsed = parse_curve(&text, name, &ParseOptions::default()).map_err(|error| format!("{}: {error}", path.display()))?;
	let curve = parsed.curves.first().ok_or_else(|| format!("{}: no curve in it", path.display()))?;
	let points: Vec<(f64, f64)> = curve.frequencies.iter().copied().zip(curve.values.iter().copied()).collect();
	Ok(grid::resample(&points).ok_or_else(|| format!("{}: too few points", path.display()))?.values)
}

/// What to add to a curve drawn with the built-in DF `id` off so it reads as if the
/// category's reference DF were off: that DF minus the reference.
fn shift_to_reference(id: &str, category: Category) -> Result<Vec<f32>, String> {
	let reference_id = reference_builtin(category).ok_or_else(|| format!("no reference DF for {category:?}"))?;
	let drawn_with = builtin_on_grid(id)?;
	let reference = builtin_on_grid(reference_id)?;
	Ok(drawn_with.iter().zip(&reference).map(|(drawn, reference)| drawn - reference).collect())
}

fn builtin_on_grid(id: &str) -> Result<Vec<f32>, String> {
	let curve = builtin_compensation(id).ok_or_else(|| format!("no built-in DF {id}"))?;
	let points: Vec<(f64, f64)> = curve.frequencies.iter().copied().zip(curve.values.iter().copied()).collect();
	Ok(grid::resample(&points).ok_or_else(|| format!("built-in DF {id} has too few points"))?.values)
}

#[cfg(test)]
mod tests {
	use super::*;

	const FLAT_FILE: &str = "20\t0\n20000\t0\n";

	fn list_with(folder: &Path, drawn_with_df: &str) -> std::path::PathBuf {
		fs::write(folder.join("upper.txt"), FLAT_FILE).unwrap();
		fs::write(folder.join("lower.txt"), FLAT_FILE).unwrap();
		let list = format!(
			r#"{{"targets": [{{"name": "Bounds", "kind": "bounds", "category": "iem", "credit": "test", "files": ["upper.txt", "lower.txt"]{drawn_with_df}}}]}}"#
		);
		let path = folder.join("targets.json");
		fs::write(&path, list).unwrap();
		path
	}

	/// The app's parser guesses units from a header, so a file headed "20kHz ..." read in kHz
	/// and its bounds came out flat. Every listed file must read as the Hz and dB it holds.
	#[test]
	fn every_listed_file_reads_as_written() {
		const CHECKED_HZ: [f64; 4] = [100.0, 1000.0, 3000.0, 10000.0];
		const MOST_OFF_DB: f64 = 0.5;
		let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
		let list: TargetList = serde_json::from_str(&fs::read_to_string(root.join("crates/eq-db-pack/targets.json")).unwrap()).unwrap();
		for name in list.targets.iter().flat_map(|target| &target.files) {
			let on_grid = read_on_grid(&root, name).unwrap();
			let written: Vec<(f64, f64)> = fs::read_to_string(root.join(name))
				.unwrap()
				.lines()
				.filter_map(|line| {
					let mut fields = line.split([',', '\t', ' ']).filter(|field| !field.is_empty());
					Some((fields.next()?.parse().ok()?, fields.next()?.parse().ok()?))
				})
				.collect();
			for hz in CHECKED_HZ {
				let above = written.iter().position(|(written_hz, _)| *written_hz >= hz).unwrap();
				let ((low_hz, low_db), (high_hz, high_db)) = (written[above - 1], written[above]);
				let held_db = low_db + (high_db - low_db) * (hz / low_hz).ln() / (high_hz / low_hz).ln();
				let grid_hz = grid::frequency_at(grid::index_below(hz));
				let read_db = on_grid[grid::index_below(hz)] as f64;
				assert!(
					(read_db - held_db).abs() < MOST_OFF_DB,
					"{name} reads {read_db:.1} dB at {grid_hz:.0} Hz but holds {held_db:.1} at {hz} Hz"
				);
			}
		}
	}

	#[test]
	fn bounds_drawn_with_another_df_move_onto_the_reference() {
		let folder = std::env::temp_dir().join(format!("eq-db-pack-targets-{}", std::process::id()));
		fs::create_dir_all(&folder).unwrap();
		let mut moved = TargetCurves::default();
		load(&list_with(&folder, r#", "drawn_with_df": "iem""#), &folder, false, &mut moved).unwrap();
		let expected: Vec<f32> = builtin_on_grid("iem")
			.unwrap()
			.iter()
			.zip(builtin_on_grid("headphones-com-iem-5128").unwrap())
			.map(|(iso, reference)| iso - reference)
			.collect();
		for (moved, expected) in moved.curves[0].iter().zip(&expected) {
			assert!((moved - expected).abs() < 1e-4);
		}
		let mut on_the_reference = TargetCurves::default();
		load(&list_with(&folder, r#", "drawn_with_df": "headphones-com-iem-5128""#), &folder, false, &mut on_the_reference).unwrap();
		assert!(on_the_reference.curves[0].iter().all(|value| value.abs() < 1e-6));
		fs::remove_dir_all(&folder).unwrap();
	}
}

//! A solve described as JSON with file paths, used by `eq run` and the regression fixtures.
//! Paths are relative to the job file.

use eq_core::compensation::builtin_compensation;
use eq_core::curve::Domain;
use eq_core::parse::preset::{parse_preset, ParsedPreset};
use eq_core::parse::{parse_curve, ParseOptions};
use eq_core::profile::{builtin_profile, DeviceProfile};
use eq_core::solver::{Goal, SolveOptions, SolveRequest, Tolerance};
use eq_core::Curve;
use serde::Deserialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Deserialize)]
pub struct Job {
	pub name: String,
	pub measurement: PathBuf,
	/// Set when the measurement already has the DF removed.
	#[serde(default)]
	pub measurement_compensated: bool,
	/// A built-in id ("5128", "iem") or a file.
	pub compensation: Option<String>,
	/// DF of the rig a raw target or other headphone was measured on, when it differs.
	#[serde(default)]
	pub target_compensation: Option<String>,
	pub goal: GoalSpec,
	/// A built-in profile name or a profile JSON file.
	pub profile: String,
	/// Filter count for profiles with uniform slots, like Equalizer APO.
	pub filter_count: Option<usize>,
	#[serde(default)]
	pub options: SolveOptions,
	/// Score this preset instead of solving.
	pub preset: Option<PathBuf>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "snake_case", tag = "mode")]
pub enum GoalSpec {
	/// A target curve. `raw` means it still includes the ear and gets the DF removed.
	Target {
		target: PathBuf,
		#[serde(default)]
		raw: bool,
		#[serde(default)]
		tolerance: Tolerance,
	},
	/// Another headphone's raw measurement on the same rig.
	Match {
		target: PathBuf,
		#[serde(default)]
		tolerance: Tolerance,
	},
	/// Preference bounds, always DF-compensated.
	BoundsCenter {
		upper: PathBuf,
		lower: PathBuf,
	},
	KeepShape {
		upper: PathBuf,
		lower: PathBuf,
	},
}

pub type JobResult<T> = Result<T, String>;

impl Job {
	pub fn load(path: &Path) -> JobResult<Job> {
		let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
		let mut job: Job = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?;
		job.resolve_paths(path.parent().unwrap_or(Path::new(".")));
		Ok(job)
	}

	fn resolve_paths(&mut self, base: &Path) {
		let join = |p: &mut PathBuf| *p = base.join(&*p);
		join(&mut self.measurement);
		if let Some(preset) = &mut self.preset {
			join(preset);
		}
		for compensation in [&mut self.compensation, &mut self.target_compensation].into_iter().flatten() {
			if builtin_compensation(compensation).is_none() {
				*compensation = base.join(&*compensation).to_string_lossy().into_owned();
			}
		}
		if self.profile.ends_with(".json") {
			self.profile = base.join(&self.profile).to_string_lossy().into_owned();
		}
		match &mut self.goal {
			GoalSpec::Target { target, .. } | GoalSpec::Match { target, .. } => join(target),
			GoalSpec::BoundsCenter { upper, lower } | GoalSpec::KeepShape { upper, lower } => {
				join(upper);
				join(lower);
			}
		}
	}

	pub fn request(&self) -> JobResult<SolveRequest> {
		let mut measurement = load_curve(&self.measurement)?;
		if self.measurement_compensated {
			measurement.meta.domain = Domain::Compensated;
		}
		let compensation = self.compensation.as_deref().map(load_compensation).transpose()?;
		let goal_compensation = self.target_compensation.as_deref().map(load_compensation).transpose()?;
		let compensated = |path: &Path| -> JobResult<Curve> {
			let mut curve = load_curve(path)?;
			curve.meta.domain = Domain::Compensated;
			Ok(curve)
		};
		let goal = match &self.goal {
			GoalSpec::Target { target, raw, tolerance } => {
				let mut target_curve = load_curve(target)?;
				target_curve.meta.domain = if *raw { Domain::Raw } else { Domain::Compensated };
				Goal::Target { target: target_curve, tolerance: *tolerance }
			}
			GoalSpec::Match { target, tolerance } => {
				let mut target_curve = load_curve(target)?;
				target_curve.meta.domain = measurement.meta.domain;
				Goal::Match { target: target_curve, tolerance: *tolerance }
			}
			GoalSpec::BoundsCenter { upper, lower } => Goal::BoundsCenter { upper: compensated(upper)?, lower: compensated(lower)? },
			GoalSpec::KeepShape { upper, lower } => Goal::KeepShape { upper: compensated(upper)?, lower: compensated(lower)? },
		};
		Ok(SolveRequest {
			measurement,
			compensation,
			goal_compensation,
			goal,
			profile: self.load_profile()?,
			options: self.options.clone(),
		})
	}

	fn load_profile(&self) -> JobResult<DeviceProfile> {
		let profile = if self.profile.ends_with(".json") {
			let text = std::fs::read_to_string(&self.profile).map_err(|e| format!("{}: {e}", self.profile))?;
			DeviceProfile::from_json(&text).map_err(|e| e.to_string())?
		} else {
			builtin_profile(&self.profile).ok_or_else(|| format!("no built-in profile called \"{}\"", self.profile))?
		};
		match self.filter_count {
			Some(count) => profile.with_filter_count(count).map_err(|e| e.to_string()),
			None => Ok(profile),
		}
	}

	pub fn load_preset(&self) -> JobResult<Option<ParsedPreset>> {
		let Some(path) = &self.preset else { return Ok(None) };
		let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
		parse_preset(&text).map(Some).map_err(|e| e.to_string())
	}
}

pub fn load_curve(path: &Path) -> JobResult<Curve> {
	let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
	let name = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
	let mut parsed = parse_curve(&text, &name, &ParseOptions::default()).map_err(|e| format!("{}: {e}", path.display()))?;
	Ok(match parsed.curves.len() {
		1 => parsed.curves.remove(0),
		_ => eq_core::curve_math::average(&parsed.curves.iter().collect::<Vec<_>>(), eq_core::smoothing::Averaging::Db),
	})
}

fn load_compensation(id: &str) -> JobResult<Curve> {
	match builtin_compensation(id) {
		Some(curve) => Ok(curve),
		None => load_curve(Path::new(id)),
	}
}

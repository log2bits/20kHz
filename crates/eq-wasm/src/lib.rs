//! eq-core for the browser. Every argument and result is a JSON string, so the TypeScript side
//! only needs `JSON.stringify` and `JSON.parse`, and serde does all the shape checking here.
//! Errors come back as thrown JS errors with eq-core's message.
//! Measuring (`measure.rs`) passes samples as Float32Arrays instead.

use eq_core::compensation::BUILTIN_COMPENSATIONS;
use eq_core::curve_math::average;
use eq_core::parse::preset::{parse_preset as parse_preset_text, to_equalizer_apo, to_graphic_eq, to_table, ParsedPreset, Preset};
use eq_core::parse::{parse_curve as parse_curve_text, ParseOptions};
use eq_core::profile::{builtin_profiles as all_builtin_profiles, DeviceProfile};
use eq_core::smoothing::Averaging;
use eq_core::solver::{self, Lock, Progress, Refitter, Solver};
use eq_core::{Curve, SolveRequest};
use serde::de::DeserializeOwned;
use serde::Serialize;
use wasm_bindgen::prelude::*;

mod database;
mod measure;
pub use database::MeasurementDatabase;

type JsResult<T> = Result<T, JsError>;

fn from_json<T: DeserializeOwned>(json: &str, what: &str) -> JsResult<T> {
	serde_json::from_str(json).map_err(|error| JsError::new(&format!("bad {what}: {error}")))
}

fn to_json<T: Serialize>(value: &T) -> String {
	serde_json::to_string(value).expect("eq-core types always serialize")
}

fn fail(error: impl std::fmt::Display) -> JsError {
	JsError::new(&error.to_string())
}

#[wasm_bindgen(start)]
fn start() {
	console_error_panic_hook::set_once();
}

/// `[DeviceProfile]`
#[wasm_bindgen]
pub fn builtin_profiles() -> String {
	to_json(&all_builtin_profiles())
}

#[derive(Serialize)]
struct NamedCurve {
	id: &'static str,
	name: &'static str,
	note: &'static str,
	iem_rigs: &'static [&'static str],
	headphone_rigs: &'static [&'static str],
	headphone_stand_ins: &'static [eq_core::compensation::StandIn],
	curve: Curve,
}

/// `[{id, name, note, iem_rigs, headphone_rigs, headphone_stand_ins, curve}]`, the DF curves that ship with the app.
#[wasm_bindgen]
pub fn builtin_compensations() -> String {
	let all: Vec<NamedCurve> = BUILTIN_COMPENSATIONS
		.iter()
		.map(|c| NamedCurve {
			id: c.id,
			name: c.name,
			note: c.note,
			iem_rigs: c.iem_rigs,
			headphone_rigs: c.headphone_rigs,
			headphone_stand_ins: c.headphone_stand_ins,
			curve: c.curve(),
		})
		.collect();
	to_json(&all)
}

/// `[{id, name, short, also_called}]`, what people call the rigs the built-in DFs are for.
#[wasm_bindgen]
pub fn rig_names() -> String {
	to_json(&eq_core::rig_names::RIG_NAMES)
}

/// `ParseOptions` in, `Parsed` (curves plus what the parser detected) out.
#[wasm_bindgen]
pub fn parse_curve(text: &str, name: &str, options_json: &str) -> JsResult<String> {
	let options: ParseOptions = from_json(options_json, "parse options")?;
	parse_curve_text(text, name, &options).map(|parsed| to_json(&parsed)).map_err(fail)
}

/// `[Curve]` in, their average in dB out. Used for left and right channels.
#[wasm_bindgen]
pub fn average_curves(curves_json: &str) -> JsResult<String> {
	let curves: Vec<Curve> = from_json(curves_json, "curves")?;
	if curves.is_empty() {
		return Err(JsError::new("nothing to average"));
	}
	Ok(to_json(&average(&curves.iter().collect::<Vec<_>>(), Averaging::Db)))
}

/// `{"parametric": Preset}` or `{"graphic": Curve}`.
#[wasm_bindgen]
pub fn parse_preset(text: &str) -> JsResult<String> {
	parse_preset_text(text).map(|preset| to_json(&preset)).map_err(fail)
}

/// Preset text and profile JSON in, a `Placement` out: the preset's filters in the profile's
/// slots, each with a pin.
#[wasm_bindgen]
pub fn place_preset(text: &str, profile_json: &str) -> JsResult<String> {
	let profile = DeviceProfile::from_json(profile_json).map_err(fail)?;
	match parse_preset_text(text).map_err(fail)? {
		ParsedPreset::Parametric(preset) => {
			solver::place_preset(&profile, &preset).map(|placement| to_json(&placement)).map_err(|e| JsError::new(&e))
		}
		ParsedPreset::Graphic(_) => Err(JsError::new("a GraphicEQ preset has no filters to load")),
	}
}

/// Profile JSON in, checked profile out, with `count` slots if it has uniform slots.
#[wasm_bindgen]
pub fn profile_with_filter_count(profile_json: &str, count: usize) -> JsResult<String> {
	let profile = DeviceProfile::from_json(profile_json).map_err(fail)?;
	profile.with_filter_count(count).map(|p| p.to_json()).map_err(fail)
}

/// Checks a profile someone edited or uploaded. Returns it normalized.
#[wasm_bindgen]
pub fn check_profile(profile_json: &str) -> JsResult<String> {
	DeviceProfile::from_json(profile_json).map(|p| p.to_json()).map_err(fail)
}

/// `format` is "apo", "graphic_eq" or "table".
#[wasm_bindgen]
pub fn export_preset(preset_json: &str, format: &str, sample_rate: f64) -> JsResult<String> {
	let preset: Preset = from_json(preset_json, "preset")?;
	match format {
		"apo" => Ok(to_equalizer_apo(&preset)),
		"graphic_eq" => Ok(to_graphic_eq(&preset, sample_rate)),
		"table" => Ok(to_table(&preset)),
		other => Err(JsError::new(&format!("unknown export format \"{other}\""))),
	}
}

/// Scores a preset, `{"parametric": Preset}` or `{"graphic": Curve}`, against a request's
/// goal. Returns a `Report`.
#[wasm_bindgen]
pub fn evaluate(request_json: &str, preset_json: &str) -> JsResult<String> {
	let request: SolveRequest = from_json(request_json, "solve request")?;
	let preset: ParsedPreset = from_json(preset_json, "preset")?;
	solver::evaluate(&request, &preset).map(|report| to_json(&report)).map_err(fail)
}

/// A solve run one step at a time, so a worker can yield between steps.
#[wasm_bindgen]
pub struct Solve {
	solver: Solver,
}

#[wasm_bindgen]
impl Solve {
	/// `locks_json` is `[Lock]`. `warm_start_json` is a `Progress` or an empty string.
	#[wasm_bindgen(constructor)]
	pub fn new(request_json: &str, locks_json: &str, warm_start_json: &str) -> JsResult<Solve> {
		let request: SolveRequest = from_json(request_json, "solve request")?;
		let locks: Vec<Lock> = from_json(locks_json, "locks")?;
		let warm_start: Option<Progress> = if warm_start_json.is_empty() { None } else { Some(from_json(warm_start_json, "warm start")?) };
		let solver = Solver::new(&request, &locks, warm_start.as_ref()).map_err(fail)?;
		Ok(Solve { solver })
	}

	/// Just the polish and snap from `start_json` (a `Progress`), for letting go of a drag.
	pub fn settle(request_json: &str, locks_json: &str, start_json: &str) -> JsResult<Solve> {
		let request: SolveRequest = from_json(request_json, "solve request")?;
		let locks: Vec<Lock> = from_json(locks_json, "locks")?;
		let start: Progress = from_json(start_json, "start")?;
		let solver = Solver::settle(&request, &locks, &start).map_err(fail)?;
		Ok(Solve { solver })
	}

	/// Runs up to `max_steps` steps. Returns the `[Progress]` they produced, possibly empty.
	pub fn steps(&mut self, max_steps: usize) -> String {
		let mut reports = Vec::new();
		for _ in 0..max_steps {
			if self.solver.is_done() {
				break;
			}
			reports.extend(self.solver.step());
		}
		to_json(&reports)
	}

	pub fn is_done(&self) -> bool {
		self.solver.is_done()
	}

	/// Skips the rest of the search. Returns the final `Progress`.
	pub fn stop(&mut self) -> String {
		to_json(&self.solver.stop())
	}

	/// The `Solution`, once done.
	pub fn solution(&self) -> JsResult<String> {
		self.solver.solution().map(to_json).ok_or_else(|| JsError::new("the solve isn't done yet"))
	}
}

/// `PreviewRequest` in, `Preview` out: the measurement and EQ to draw before there's a goal.
#[wasm_bindgen]
pub fn preview(request_json: &str) -> JsResult<String> {
	let request: solver::PreviewRequest = from_json(request_json, "preview request")?;
	Ok(to_json(&solver::preview(&request)))
}

/// Curves and quick refits for one request, built once and reused.
#[wasm_bindgen]
pub struct Session {
	refitter: Refitter,
}

#[wasm_bindgen]
impl Session {
	#[wasm_bindgen(constructor)]
	pub fn new(request_json: &str) -> JsResult<Session> {
		let request: SolveRequest = from_json(request_json, "solve request")?;
		Ok(Session { refitter: Refitter::new(&request).map_err(fail)? })
	}

	/// `Progress` and `[Lock]` in, refitted `Progress` out.
	pub fn refit(&self, current_json: &str, locks_json: &str) -> JsResult<String> {
		let current: Progress = from_json(current_json, "progress")?;
		let locks: Vec<Lock> = from_json(locks_json, "locks")?;
		self.refitter.refit(&current, &locks).map(|progress| to_json(&progress)).map_err(fail)
	}

	/// `Progress` and `[Lock]` in, the same `Progress` with its level offset fitted out.
	pub fn align(&self, current_json: &str, locks_json: &str) -> JsResult<String> {
		let current: Progress = from_json(current_json, "progress")?;
		let locks: Vec<Lock> = from_json(locks_json, "locks")?;
		self.refitter.align(&current, &locks).map(|progress| to_json(&progress)).map_err(fail)
	}

	/// `Progress` and `[Lock]` in, `Report` out.
	pub fn report(&self, current_json: &str, locks_json: &str) -> JsResult<String> {
		let current: Progress = from_json(current_json, "progress")?;
		let locks: Vec<Lock> = from_json(locks_json, "locks")?;
		self.refitter.report(&current, &locks).map(|report| to_json(&report)).map_err(fail)
	}

	/// `Progress` and `[Lock]` in, `EqCurves` out.
	pub fn curves(&self, current_json: &str, locks_json: &str) -> JsResult<String> {
		let current: Progress = from_json(current_json, "progress")?;
		let locks: Vec<Lock> = from_json(locks_json, "locks")?;
		self.refitter.curves(&current, &locks).map(|curves| to_json(&curves)).map_err(fail)
	}
}

//! Measuring with a mic. Samples go in and out as Float32Arrays rather than JSON, since a
//! recording is hundreds of thousands of them. Results are JSON like everywhere else, with NaN
//! as null.

use eq_core::measure::analysis::{analyze, Settings};
use eq_core::measure::calibration::{parse_calibration, MicCalibration};
use eq_core::measure::sweep::Sweep;
use wasm_bindgen::prelude::*;

use crate::{fail, from_json, to_json, JsResult};

/// The sweep to play, at full scale.
#[wasm_bindgen]
pub fn measure_sweep(seconds: f64, sample_rate: f64) -> Vec<f32> {
	Sweep::new(seconds, sample_rate).samples().into_iter().map(|sample| sample as f32).collect()
}

/// `Measured`, from a recording of `measure_sweep(seconds, sample_rate)` played at
/// `sweep_level_db`. `calibration_json` is a `MicCalibration` or "null".
#[wasm_bindgen]
pub fn measure_analyze(
	recording: &[f32],
	seconds: f64,
	sample_rate: f64,
	window_seconds: f64,
	sweep_level_db: f64,
	calibration_json: &str,
) -> JsResult<String> {
	let calibration: Option<MicCalibration> = from_json(calibration_json, "mic calibration")?;
	let samples: Vec<f64> = recording.iter().map(|&sample| sample as f64).collect();
	let settings = Settings { window_seconds, sweep_level_db };
	analyze(&samples, &Sweep::new(seconds, sample_rate), &settings, calibration.as_ref()).map(|measured| to_json(&measured)).map_err(fail)
}

/// `MicCalibration`, from a calibration file's text.
#[wasm_bindgen]
pub fn parse_mic_calibration(text: &str) -> JsResult<String> {
	parse_calibration(text).map(|calibration| to_json(&calibration)).map_err(fail)
}

//! Finds frequency and value pairs in pasted text: CSV, tab or space separated tables, REW and
//! squig.link exports, AutoEQ CSV, and JSON. Reports what it detected so the UI can show it and
//! let the user override any guess through `ParseOptions`.

mod json;
pub mod preset;
mod table;

use crate::curve::{Channel, Curve};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FrequencyUnit {
	Hz,
	KHz,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ValueUnit {
	Db,
	/// Linear magnitude, converted with 20 log10.
	Linear,
	/// Sound pressure in pascals, converted to dB SPL.
	Pascal,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ColumnKind {
	Frequency,
	Magnitude,
	Phase,
	Ignored,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ColumnInfo {
	pub index: usize,
	pub label: String,
	pub kind: ColumnKind,
}

/// Every guess the parser makes. Any field set here replaces the guess.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ParseOptions {
	pub frequency_column: Option<usize>,
	pub magnitude_columns: Option<Vec<usize>>,
	pub frequency_unit: Option<FrequencyUnit>,
	pub value_unit: Option<ValueUnit>,
	pub decimal_comma: Option<bool>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub enum Format {
	Table,
	Json,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ParseReport {
	pub format: Format,
	pub decimal_comma: bool,
	pub delimiter: String,
	pub header_lines: usize,
	pub skipped_lines: usize,
	pub columns: Vec<ColumnInfo>,
	pub frequency_unit: FrequencyUnit,
	pub value_unit: ValueUnit,
	/// Path to the data inside a JSON document, like "data" or "series[0].points".
	pub json_path: Option<String>,
	pub warnings: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Parsed {
	/// One curve per magnitude column. Two columns are taken as left and right.
	pub curves: Vec<Curve>,
	pub report: ParseReport,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ParseError(pub String);

impl std::fmt::Display for ParseError {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		f.write_str(&self.0)
	}
}

impl std::error::Error for ParseError {}

/// Lowest frequency span (max / min) a column needs before we call it frequency.
const MIN_FREQUENCY_SPAN: f64 = 10.0;
/// Reference pressure for dB SPL.
const REFERENCE_PRESSURE_PA: f64 = 20e-6;

pub fn parse_curve(text: &str, name: &str, options: &ParseOptions) -> Result<Parsed, ParseError> {
	let trimmed = text.trim_start_matches('\u{feff}').trim();
	if trimmed.is_empty() {
		return Err(ParseError("no text to parse".into()));
	}
	if trimmed.starts_with('{') || trimmed.starts_with('[') {
		if let Ok(value) = serde_json::from_str::<serde_json::Value>(trimmed) {
			return json::parse_json(&value, name, options);
		}
	}
	table::parse_table(trimmed, name, options)
}

/// A rectangular block of numbers with optional column labels, shared by the table and JSON
/// paths. Picks the frequency and magnitude columns, units, and builds the curves.
struct NumericBlock {
	rows: Vec<Vec<f64>>,
	labels: Vec<String>,
}

struct Interpretation {
	curves: Vec<Curve>,
	columns: Vec<ColumnInfo>,
	frequency_unit: FrequencyUnit,
	value_unit: ValueUnit,
	warnings: Vec<String>,
}

impl NumericBlock {
	fn column_count(&self) -> usize {
		self.rows.iter().map(|r| r.len()).min().unwrap_or(0)
	}

	fn column(&self, index: usize) -> Vec<f64> {
		self.rows.iter().map(|r| r[index]).collect()
	}

	fn label(&self, index: usize) -> String {
		self.labels.get(index).cloned().unwrap_or_default()
	}

	fn column_name(&self, index: usize) -> String {
		let label = self.label(index);
		if label.is_empty() {
			format!("column {}", index + 1)
		} else {
			format!("\"{label}\"")
		}
	}

	fn interpret(&self, name: &str, options: &ParseOptions) -> Result<Interpretation, ParseError> {
		let columns = self.column_count();
		if columns < 2 || self.rows.len() < 2 {
			return Err(ParseError("couldn't find at least two rows of frequency and value pairs".into()));
		}
		let mut warnings = Vec::new();
		let frequency_column = match options.frequency_column {
			Some(index) if index < columns => index,
			Some(index) => return Err(ParseError(format!("frequency column {index} doesn't exist"))),
			None => self.guess_frequency_column(columns),
		};
		let raw_frequencies = self.column(frequency_column);
		let frequency_unit =
			options.frequency_unit.unwrap_or_else(|| guess_frequency_unit(&raw_frequencies, &self.label(frequency_column)));
		let scale = if frequency_unit == FrequencyUnit::KHz { 1000.0 } else { 1.0 };
		let frequencies: Vec<f64> = raw_frequencies.iter().map(|f| f * scale).collect();

		let mut kinds = vec![ColumnKind::Ignored; columns];
		kinds[frequency_column] = ColumnKind::Frequency;
		let magnitude_columns = match &options.magnitude_columns {
			Some(chosen) => {
				if let Some(bad) = chosen.iter().find(|&&c| c >= columns || c == frequency_column) {
					return Err(ParseError(format!("column {bad} can't be a magnitude column")));
				}
				chosen.clone()
			}
			None => {
				let mut chosen = Vec::new();
				for index in (0..columns).filter(|&c| c != frequency_column) {
					if looks_like_phase(&self.label(index), &self.column(index)) {
						kinds[index] = ColumnKind::Phase;
					} else if !is_ignored_label(&self.label(index)) {
						chosen.push(index);
					}
				}
				let labels: Vec<String> = chosen.iter().map(|&c| self.label(c)).collect();
				let left_and_right =
					chosen.len() == 2 && (labels.iter().all(|l| l.is_empty()) || labels.iter().all(|l| is_channel_label(l)));
				if chosen.len() > 1 && !left_and_right {
					let rest: Vec<String> = chosen[1..].iter().map(|&c| self.column_name(c)).collect();
					warnings.push(format!("using {} as the magnitude, ignoring {}", self.column_name(chosen[0]), rest.join(", ")));
					chosen.truncate(1);
				}
				chosen
			}
		};
		if magnitude_columns.is_empty() {
			return Err(ParseError("couldn't find a magnitude column".into()));
		}
		for &index in &magnitude_columns {
			kinds[index] = ColumnKind::Magnitude;
		}
		let first_values = self.column(magnitude_columns[0]);
		let value_unit = options.value_unit.unwrap_or_else(|| guess_value_unit(&first_values, &self.label(magnitude_columns[0])));
		if value_unit != ValueUnit::Db {
			warnings.push(format!("values look like {value_unit:?}, converted to dB"));
		}

		let channels = magnitude_columns.len();
		let curves = magnitude_columns
			.iter()
			.enumerate()
			.map(|(position, &index)| {
				let pairs = frequencies.iter().zip(self.column(index)).map(|(f, v)| (*f, to_db(v, value_unit))).collect();
				let channel = match (channels, position) {
					(1, _) => Channel::Average,
					(_, 0) => Channel::Left,
					_ => Channel::Right,
				};
				let mut curve = Curve::from_pairs(name, pairs);
				curve.meta.channel = channel;
				if channels > 1 {
					curve.meta.name = format!("{name} {}", if position == 0 { "L" } else { "R" });
				}
				curve
			})
			.collect::<Vec<_>>();
		if curves.iter().any(|c| c.len() < 2) {
			return Err(ParseError("fewer than two usable points after dropping bad rows".into()));
		}
		let column_info = (0..columns).map(|index| ColumnInfo { index, label: self.label(index), kind: kinds[index] }).collect();
		Ok(Interpretation { curves, columns: column_info, frequency_unit, value_unit, warnings })
	}

	/// The first column whose label says frequency, or else the first all-positive column spanning
	/// at least a decade.
	fn guess_frequency_column(&self, columns: usize) -> usize {
		if let Some(index) = (0..columns).find(|&c| is_frequency_label(&self.label(c))) {
			return index;
		}
		(0..columns)
			.find(|&c| {
				let values = self.column(c);
				let (min, max) = min_max(&values);
				min > 0.0 && max / min >= MIN_FREQUENCY_SPAN
			})
			.unwrap_or(0)
	}
}

fn min_max(values: &[f64]) -> (f64, f64) {
	values.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), &v| (lo.min(v), hi.max(v)))
}

fn is_frequency_label(label: &str) -> bool {
	let label = label.to_lowercase();
	label.contains("freq") || label == "hz" || label == "khz" || label == "f" || label == "x"
}

fn is_channel_label(label: &str) -> bool {
	let label = label.to_lowercase();
	let words: Vec<&str> = label.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
	words.iter().any(|w| matches!(*w, "l" | "r" | "left" | "right" | "ch1" | "ch2"))
}

fn is_ignored_label(label: &str) -> bool {
	let label = label.to_lowercase();
	label.contains("coherence") || label.contains("distortion") || label.contains("thd")
}

fn looks_like_phase(label: &str, values: &[f64]) -> bool {
	let label = label.to_lowercase();
	if label.contains("phase") || label.contains("deg") || label.contains("rad") {
		return true;
	}
	if label.contains("db") || label.contains("spl") || label.contains("mag") {
		return false;
	}
	// Wrapped phase jumps by about 360 degrees between neighbors. Magnitude never does that.
	let (min, max) = min_max(values);
	let wraps = values.windows(2).filter(|w| (w[1] - w[0]).abs() > 300.0).count();
	min >= -180.5 && max <= 180.5 && wraps >= 2
}

fn guess_frequency_unit(values: &[f64], label: &str) -> FrequencyUnit {
	let label = label.to_lowercase();
	if label.contains("khz") {
		return FrequencyUnit::KHz;
	}
	if label.contains("hz") {
		return FrequencyUnit::Hz;
	}
	// A response that tops out under 40 "Hz" but starts below 0.1 is really in kHz.
	let (min, max) = min_max(values);
	if max <= 40.0 && min < 0.1 {
		FrequencyUnit::KHz
	} else {
		FrequencyUnit::Hz
	}
}

fn guess_value_unit(values: &[f64], label: &str) -> ValueUnit {
	let label = label.to_lowercase();
	if label.contains("db") || label.contains("spl") {
		return ValueUnit::Db;
	}
	if label.contains("pa") && !label.contains("spl") {
		return ValueUnit::Pascal;
	}
	if label.contains("linear") || label.contains("mag") {
		return ValueUnit::Linear;
	}
	// dB curves go negative or sit well above 1. Linear magnitude and pascals are small and positive.
	let (min, max) = min_max(values);
	if min > 0.0 && max < 2.0 && min < 0.2 {
		ValueUnit::Linear
	} else {
		ValueUnit::Db
	}
}

fn to_db(value: f64, unit: ValueUnit) -> f64 {
	match unit {
		ValueUnit::Db => value,
		ValueUnit::Linear => 20.0 * value.abs().log10(),
		ValueUnit::Pascal => 20.0 * (value.abs() / REFERENCE_PRESSURE_PA).log10(),
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	fn parse(text: &str) -> Parsed {
		parse_curve(text, "test", &ParseOptions::default()).unwrap()
	}

	#[test]
	fn rew_export_with_star_headers() {
		let parsed = parse("* Measurement data\n* Freq(Hz)\tSPL(dB)\tPhase(degrees)\n20.0\t80.5\t-170.0\n40.0\t81.0\t175.0\n80.0\t82.0\t-178.0\n160.0\t83.0\t179.0\n");
		assert_eq!(parsed.curves.len(), 1);
		assert_eq!(parsed.curves[0].values, vec![80.5, 81.0, 82.0, 83.0]);
		assert_eq!(parsed.report.header_lines, 2);
		assert_eq!(parsed.report.columns[2].kind, ColumnKind::Phase);
	}

	#[test]
	fn decimal_commas_with_tab_or_semicolon() {
		for text in ["20\t-10,6\n1000\t0,5\n20000\t-3,25\n", "20;-10,6\n1000;0,5\n20000;-3,25\n", "20 -10,6\n1000 0,5\n20000 -3,25\n"] {
			let parsed = parse(text);
			assert!(parsed.report.decimal_comma, "{text}");
			assert_eq!(parsed.curves[0].values, vec![-10.6, 0.5, -3.25], "{text}");
		}
	}

	#[test]
	fn plain_csv_with_header_and_unsorted_rows() {
		let parsed = parse("frequency,raw\n1000,0.0\n20,5.0\n20000,-4.5\n");
		assert!(!parsed.report.decimal_comma);
		assert_eq!(parsed.curves[0].frequencies, vec![20.0, 1000.0, 20000.0]);
		assert_eq!(parsed.curves[0].values, vec![5.0, 0.0, -4.5]);
	}

	#[test]
	fn left_and_right_side_by_side() {
		let parsed = parse("Freq,L,R\n20,80,79\n200,81,80\n2000,82,83\n");
		assert_eq!(parsed.curves.len(), 2);
		assert_eq!(parsed.curves[0].meta.channel, Channel::Left);
		assert_eq!(parsed.curves[1].values, vec![79.0, 80.0, 83.0]);
	}

	#[test]
	fn khz_and_linear_magnitude() {
		let parsed = parse("0.02 0.1\n0.2 1.0\n2 1.0\n20 0.5\n");
		assert_eq!(parsed.report.frequency_unit, FrequencyUnit::KHz);
		assert_eq!(parsed.report.value_unit, ValueUnit::Linear);
		assert_eq!(parsed.curves[0].frequencies, vec![20.0, 200.0, 2000.0, 20000.0]);
		assert!((parsed.curves[0].values[0] + 20.0).abs() < 1e-9);
	}

	#[test]
	fn pascals_from_header() {
		let parsed = parse("Hz,Pa\n20,1.0\n200,1.0\n2000,2.0\n");
		assert_eq!(parsed.report.value_unit, ValueUnit::Pascal);
		assert!((parsed.curves[0].values[0] - 93.979).abs() < 0.01);
	}

	#[test]
	fn overrides_replace_guesses() {
		let options = ParseOptions { magnitude_columns: Some(vec![2]), ..Default::default() };
		let parsed = parse_curve("Freq,L,R\n20,80,79\n200,81,80\n2000,82,83\n", "x", &options).unwrap();
		assert_eq!(parsed.curves.len(), 1);
		assert_eq!(parsed.curves[0].values, vec![79.0, 80.0, 83.0]);
	}

	#[test]
	fn nested_json_with_wrapped_numbers() {
		let parsed = parse(r#"{"data": [[20, 0], [50, {"source": "0.038", "parsedValue": 0.038}], [100, 0.129]]}"#);
		assert_eq!(parsed.curves[0].values, vec![0.0, 0.038, 0.129]);
		assert_eq!(parsed.report.json_path.as_deref(), Some("data"));
	}

	#[test]
	fn json_parallel_arrays_and_point_objects() {
		let parsed = parse(r#"{"meta": {"n": 3}, "curve": {"freq": [20, 200, 2000], "db": [1, 2, 3]}}"#);
		assert_eq!(parsed.curves[0].values, vec![1.0, 2.0, 3.0]);
		let parsed = parse(r#"[{"x": 20, "y": -1}, {"x": 2000, "y": 1}, {"x": 20000, "y": 0}]"#);
		assert_eq!(parsed.curves[0].frequencies, vec![20.0, 2000.0, 20000.0]);
	}

	#[test]
	fn rejects_text_without_numbers() {
		assert!(parse_curve("hello\nworld", "x", &ParseOptions::default()).is_err());
	}
}

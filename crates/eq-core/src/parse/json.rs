//! Walks a JSON document looking for frequency response data in any of these shapes:
//! pair lists `[[f, v], ...]`, point objects `[{"x": f, "y": v}, ...]`, or parallel arrays
//! `{"freq": [...], "db": [...]}`. Numbers may be wrapped like `{"parsedValue": 0.038}`.

use super::{is_frequency_label, Format, NumericBlock, ParseError, ParseOptions, ParseReport, Parsed};
use serde_json::Value;

struct Candidate {
	path: String,
	block: NumericBlock,
}

pub(super) fn parse_json(value: &Value, name: &str, options: &ParseOptions) -> Result<Parsed, ParseError> {
	let mut candidates = Vec::new();
	collect(value, String::new(), &mut candidates);
	// The longest block that interprets cleanly wins.
	candidates.sort_by_key(|c| std::cmp::Reverse(c.block.rows.len()));
	let mut last_error = ParseError("no frequency response data found in the JSON".into());
	for candidate in candidates {
		match candidate.block.interpret(name, options) {
			Ok(interpretation) => {
				return Ok(Parsed {
					curves: interpretation.curves,
					report: ParseReport {
						format: Format::Json,
						decimal_comma: false,
						delimiter: String::new(),
						header_lines: 0,
						skipped_lines: 0,
						columns: interpretation.columns,
						frequency_unit: interpretation.frequency_unit,
						value_unit: interpretation.value_unit,
						json_path: Some(candidate.path),
						warnings: interpretation.warnings,
					},
				})
			}
			Err(error) => last_error = error,
		}
	}
	Err(last_error)
}

fn collect(value: &Value, path: String, out: &mut Vec<Candidate>) {
	match value {
		Value::Array(items) => {
			if let Some(block) = pair_list(items).or_else(|| point_objects(items)) {
				out.push(Candidate { path: path.clone(), block });
			}
			for (i, item) in items.iter().enumerate() {
				collect(item, format!("{path}[{i}]"), out);
			}
		}
		Value::Object(map) => {
			if let Some(block) = parallel_arrays(map) {
				out.push(Candidate { path: path.clone(), block });
			}
			for (key, item) in map {
				let child = if path.is_empty() { key.clone() } else { format!("{path}.{key}") };
				collect(item, child, out);
			}
		}
		_ => {}
	}
}

/// A plain number, a numeric string, or an object wrapping one.
fn number(value: &Value) -> Option<f64> {
	match value {
		Value::Number(n) => n.as_f64(),
		Value::String(s) => s.trim().parse().ok(),
		Value::Object(map) => ["parsedValue", "value", "v"].iter().find_map(|key| map.get(*key).and_then(number)),
		_ => None,
	}
}

fn pair_list(items: &[Value]) -> Option<NumericBlock> {
	let rows: Option<Vec<Vec<f64>>> = items
		.iter()
		.map(|item| {
			let row: Option<Vec<f64>> = item.as_array()?.iter().map(number).collect();
			row.filter(|r| r.len() >= 2)
		})
		.collect();
	rows.filter(|r| r.len() >= 2).map(|rows| NumericBlock { rows, labels: Vec::new() })
}

fn point_objects(items: &[Value]) -> Option<NumericBlock> {
	let first = items.first()?.as_object()?;
	let keys: Vec<String> = first.iter().filter(|(_, v)| number(v).is_some()).map(|(k, _)| k.clone()).collect();
	if keys.len() < 2 {
		return None;
	}
	let keys = frequency_first(keys);
	let rows: Option<Vec<Vec<f64>>> = items.iter().map(|item| keys.iter().map(|k| item.get(k).and_then(number)).collect()).collect();
	rows.filter(|r| r.len() >= 2).map(|rows| NumericBlock { rows, labels: keys })
}

fn parallel_arrays(map: &serde_json::Map<String, Value>) -> Option<NumericBlock> {
	let arrays: Vec<(String, Vec<f64>)> = map
		.iter()
		.filter_map(|(key, value)| {
			let numbers: Option<Vec<f64>> = value.as_array()?.iter().map(number).collect();
			numbers.filter(|n| n.len() >= 2).map(|n| (key.clone(), n))
		})
		.collect();
	let length = arrays.first()?.1.len();
	let same_length: Vec<(String, Vec<f64>)> = arrays.into_iter().filter(|(_, a)| a.len() == length).collect();
	if same_length.len() < 2 {
		return None;
	}
	let keys = frequency_first(same_length.iter().map(|(k, _)| k.clone()).collect());
	let column = |key: &String| &same_length.iter().find(|(k, _)| k == key).unwrap().1;
	let rows = (0..length).map(|i| keys.iter().map(|k| column(k)[i]).collect()).collect();
	Some(NumericBlock { rows, labels: keys })
}

/// Moves a frequency-looking key to the front so it becomes column 0.
fn frequency_first(mut keys: Vec<String>) -> Vec<String> {
	if let Some(index) = keys.iter().position(|k| is_frequency_label(k)) {
		let key = keys.remove(index);
		keys.insert(0, key);
	}
	keys
}

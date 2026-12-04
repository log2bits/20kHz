//! Delimited text tables.

use super::{Format, NumericBlock, ParseError, ParseOptions, ParseReport, Parsed};

pub(super) fn parse_table(text: &str, name: &str, options: &ParseOptions) -> Result<Parsed, ParseError> {
	let lines: Vec<&str> = text.lines().map(str::trim).collect();
	let data_lines: Vec<&str> = lines.iter().copied().filter(|l| starts_like_number(l)).collect();
	let decimal_comma = options.decimal_comma.unwrap_or_else(|| detect_decimal_comma(&data_lines));
	let delimiter = detect_delimiter(&data_lines, decimal_comma);

	let mut numeric_rows: Vec<(usize, Vec<f64>)> = Vec::new();
	for (line_index, line) in lines.iter().enumerate() {
		if let Some(row) = parse_row(line, decimal_comma) {
			numeric_rows.push((line_index, row));
		}
	}
	let width = most_common_width(&numeric_rows).ok_or_else(|| ParseError("couldn't find any rows of numbers".into()))?;
	let first_data_line = numeric_rows.iter().find(|(_, row)| row.len() >= width).map(|(i, _)| *i).unwrap_or(0);
	let rows: Vec<Vec<f64>> = numeric_rows.iter().filter(|(_, row)| row.len() >= width).map(|(_, row)| row[..width].to_vec()).collect();
	let skipped_lines = lines.iter().filter(|l| !l.is_empty()).count() - rows.len();

	let header_lines = lines[..first_data_line].iter().filter(|l| !l.is_empty()).count();
	let labels = lines[..first_data_line]
		.iter()
		.rev()
		.find(|l| !l.is_empty())
		.map(|header| split_labels(header, decimal_comma))
		.filter(|labels| labels.len() >= width.min(2))
		.unwrap_or_default();

	let block = NumericBlock { rows, labels };
	let interpretation = block.interpret(name, options)?;
	Ok(Parsed {
		curves: interpretation.curves,
		report: ParseReport {
			format: Format::Table,
			decimal_comma,
			delimiter: delimiter.to_string(),
			header_lines,
			skipped_lines: skipped_lines.saturating_sub(header_lines),
			columns: interpretation.columns,
			frequency_unit: interpretation.frequency_unit,
			value_unit: interpretation.value_unit,
			json_path: None,
			warnings: interpretation.warnings,
		},
	})
}

fn starts_like_number(line: &str) -> bool {
	line.chars().next().is_some_and(|c| c.is_ascii_digit() || matches!(c, '-' | '+' | '.'))
}

/// "-10,6" style numbers. True when data lines have no periods, have a comma between two digits,
/// and use something other than a comma (tab, semicolon or space) to separate fields.
fn detect_decimal_comma(data_lines: &[&str]) -> bool {
	let with_commas: Vec<&&str> = data_lines.iter().filter(|l| l.contains(',')).collect();
	if with_commas.is_empty() || data_lines.iter().any(|l| l.contains('.')) || data_lines.iter().any(|l| l.contains(", ")) {
		return false;
	}
	let comma_between_digits = |line: &str| {
		let bytes = line.as_bytes();
		(1..bytes.len().saturating_sub(1)).any(|i| bytes[i] == b',' && bytes[i - 1].is_ascii_digit() && bytes[i + 1].is_ascii_digit())
	};
	with_commas.iter().all(|l| comma_between_digits(l) && l.contains(['\t', ';', ' ']))
}

fn detect_delimiter(data_lines: &[&str], decimal_comma: bool) -> &'static str {
	let candidates: &[(&str, char)] = if decimal_comma {
		&[("tab", '\t'), ("semicolon", ';'), ("space", ' ')]
	} else {
		&[("tab", '\t'), ("comma", ','), ("semicolon", ';'), ("space", ' ')]
	};
	candidates.iter().max_by_key(|(_, c)| data_lines.iter().filter(|l| l.contains(*c)).count()).map(|(name, _)| *name).unwrap_or("space")
}

fn field_separator(decimal_comma: bool) -> impl Fn(char) -> bool {
	move |c: char| c.is_whitespace() || c == ';' || c == '|' || (!decimal_comma && c == ',')
}

/// All fields of a line as numbers, or None if any field isn't a number.
fn parse_row(line: &str, decimal_comma: bool) -> Option<Vec<f64>> {
	if !starts_like_number(line) {
		return None;
	}
	let row: Option<Vec<f64>> = line
		.split(field_separator(decimal_comma))
		.filter(|field| !field.is_empty())
		.map(|field| {
			let field = if decimal_comma { field.replace(',', ".") } else { field.to_string() };
			field.parse::<f64>().ok().filter(|v| v.is_finite())
		})
		.collect();
	row.filter(|r| r.len() >= 2)
}

fn most_common_width(rows: &[(usize, Vec<f64>)]) -> Option<usize> {
	let mut counts = std::collections::BTreeMap::new();
	for (_, row) in rows {
		*counts.entry(row.len()).or_insert(0usize) += 1;
	}
	// Ties go to the wider row, since extra columns in a few rows are usually real data.
	counts.into_iter().max_by_key(|&(width, count)| (count, width)).map(|(width, _)| width)
}

fn split_labels(header: &str, decimal_comma: bool) -> Vec<String> {
	let header = header.trim_start_matches(['*', '#', '%', '/']).trim();
	header.split(field_separator(decimal_comma)).filter(|f| !f.is_empty()).map(|f| f.trim_matches('"').to_string()).collect()
}

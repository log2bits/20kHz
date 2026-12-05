//! EQ presets in and out: Equalizer APO (also what Peace, AutoEQ's ParametricEQ.txt and
//! squig.link export), Wavelet GraphicEQ, and a plain table for apps you type numbers into.

use super::ParseError;
use crate::curve::Curve;
use crate::filter::{Filter, FilterType, FrequencyBasis, DEFAULT_Q};
use crate::grid::log_grid;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Preset {
	/// dB, usually zero or negative.
	pub preamp: f64,
	pub filters: Vec<Filter>,
}

/// In JSON: `{"parametric": Preset}` or `{"graphic": Curve}`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ParsedPreset {
	Parametric(Preset),
	/// A fixed-band graphic EQ, as gain per frequency.
	Graphic(Curve),
}

/// Wavelet's GraphicEQ export uses this many bands.
pub const WAVELET_BANDS: usize = 127;

pub fn parse_preset(text: &str) -> Result<ParsedPreset, ParseError> {
	if let Some(line) = text.lines().find(|l| l.trim_start().to_lowercase().starts_with("graphiceq:")) {
		return parse_graphic_eq(line).map(ParsedPreset::Graphic);
	}
	let mut preset = Preset::default();
	for line in text.lines() {
		let line = line.trim();
		let lower = line.to_lowercase();
		if lower.starts_with("preamp:") {
			preset.preamp += number_after(&lower, "preamp:").ok_or_else(|| ParseError(format!("bad preamp line: {line}")))?;
		} else if lower.starts_with("filter") {
			if let Some(filter) = parse_apo_filter(line)? {
				preset.filters.push(filter);
			}
		}
	}
	if preset.filters.is_empty() {
		return Err(ParseError("no filters found. Expected lines like \"Filter 1: ON PK Fc 100 Hz Gain -3 dB Q 1.0\"".into()));
	}
	Ok(ParsedPreset::Parametric(preset))
}

/// One "Filter N: ON PK Fc 100 Hz Gain -3.0 dB Q 1.00" line. Returns None for filters switched OFF.
fn parse_apo_filter(line: &str) -> Result<Option<Filter>, ParseError> {
	let after_colon = line.split_once(':').map(|(_, rest)| rest).unwrap_or(line);
	let tokens: Vec<&str> = after_colon.split_whitespace().collect();
	let upper: Vec<String> = tokens.iter().map(|t| t.to_uppercase()).collect();
	if upper.first().map(String::as_str) == Some("OFF") {
		return Ok(None);
	}
	let type_token =
		upper.iter().find(|t| !matches!(t.as_str(), "ON" | "OFF")).ok_or_else(|| ParseError(format!("no filter type: {line}")))?;
	let filter_type = match type_token.as_str() {
		"PK" | "PEQ" | "PEAK" => FilterType::Peak,
		"LS" | "LSC" | "LSQ" | "LOWSHELF" => FilterType::LowShelf,
		"HS" | "HSC" | "HSQ" | "HIGHSHELF" => FilterType::HighShelf,
		"LP" | "LPQ" => FilterType::LowPass,
		"HP" | "HPQ" => FilterType::HighPass,
		other => return Err(ParseError(format!("unsupported filter type {other}: {line}"))),
	};
	let value_after = |key: &str| upper.iter().position(|t| t == key).and_then(|i| tokens.get(i + 1)).and_then(|t| t.parse::<f64>().ok());
	let frequency = value_after("FC").ok_or_else(|| ParseError(format!("no Fc: {line}")))?;
	let gain = value_after("GAIN").unwrap_or(0.0);
	let q = value_after("Q").unwrap_or(DEFAULT_Q);
	if filter_type.has_gain() && value_after("GAIN").is_none() {
		return Err(ParseError(format!("no Gain: {line}")));
	}
	Ok(Some(Filter { filter_type, frequency, gain, q }))
}

fn number_after(text: &str, prefix: &str) -> Option<f64> {
	text.strip_prefix(prefix)?.split_whitespace().next()?.parse().ok()
}

/// "GraphicEQ: 20 -1.2; 21 -1.3; ..."
fn parse_graphic_eq(line: &str) -> Result<Curve, ParseError> {
	let body = line.split_once(':').map(|(_, rest)| rest).unwrap_or("");
	let pairs: Result<Vec<(f64, f64)>, ParseError> = body
		.split(';')
		.map(str::trim)
		.filter(|pair| !pair.is_empty())
		.map(|pair| {
			let mut parts = pair.split_whitespace().map(|v| v.parse::<f64>());
			match (parts.next(), parts.next()) {
				(Some(Ok(frequency)), Some(Ok(gain))) => Ok((frequency, gain)),
				_ => Err(ParseError(format!("bad GraphicEQ band \"{pair}\""))),
			}
		})
		.collect();
	let curve = Curve::from_pairs("GraphicEQ", pairs?);
	if curve.len() < 2 {
		return Err(ParseError("GraphicEQ needs at least two bands".into()));
	}
	Ok(curve)
}

/// Rounded to 0.1 dB, so a gain like -0.04 prints as 0.0 rather than -0.0.
fn tenths(db: f64) -> f64 {
	let rounded = (db * 10.0).round() / 10.0;
	if rounded == 0.0 {
		0.0
	} else {
		rounded
	}
}

/// Equalizer APO text. Peace, AutoEQ ParametricEQ.txt and squig.link read the same format.
pub fn to_equalizer_apo(preset: &Preset) -> String {
	let mut out = format!("Preamp: {:.1} dB\n", tenths(preset.preamp));
	for (i, filter) in preset.filters.iter().enumerate() {
		let code = filter.filter_type.apo_code();
		let frequency = format_frequency(filter.frequency);
		if filter.filter_type.has_gain() {
			out += &format!("Filter {}: ON {code} Fc {frequency} Hz Gain {:.1} dB Q {:.2}\n", i + 1, tenths(filter.gain), filter.q);
		} else {
			out += &format!("Filter {}: ON {code} Fc {frequency} Hz Q {:.2}\n", i + 1, filter.q);
		}
	}
	out
}

/// Wavelet GraphicEQ: the summed EQ sampled at 127 log-spaced bands.
pub fn to_graphic_eq(preset: &Preset, sample_rate: f64) -> String {
	let frequencies = log_grid(WAVELET_BANDS, crate::grid::AUDIBLE_MIN_HZ, crate::grid::AUDIBLE_MAX_HZ);
	let eq = FrequencyBasis::new(&frequencies, sample_rate).chain_db(&preset.filters);
	let bands: Vec<String> = frequencies.iter().zip(&eq).map(|(f, g)| format!("{} {:.1}", f.round(), tenths(g + preset.preamp))).collect();
	format!("GraphicEQ: {}\n", bands.join("; "))
}

/// A table for typing values into a phone app by hand.
pub fn to_table(preset: &Preset) -> String {
	let mut out = String::from("#   Type        Frequency   Gain      Q\n");
	for (i, filter) in preset.filters.iter().enumerate() {
		let kind = match filter.filter_type {
			FilterType::Peak => "peak",
			FilterType::LowShelf => "low shelf",
			FilterType::HighShelf => "high shelf",
			FilterType::LowPass => "low pass",
			FilterType::HighPass => "high pass",
		};
		out += &format!(
			"{:<3} {kind:<11} {:>6} Hz   {:>+5.1} dB  {:.2}\n",
			i + 1,
			format_frequency(filter.frequency),
			tenths(filter.gain),
			filter.q
		);
	}
	if preset.preamp != 0.0 {
		out += &format!("Preamp {:.1} dB\n", tenths(preset.preamp));
	}
	out
}

fn format_frequency(frequency: f64) -> String {
	if (frequency - frequency.round()).abs() < 1e-6 || frequency >= 100.0 {
		format!("{:.0}", frequency)
	} else {
		format!("{:.1}", frequency)
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn reads_oratory_style_apo() {
		let text = "Preamp: -1.3 dB\nFilter 1: ON LSC Fc 90 Hz Gain -10.6 dB Q 0.48\nFilter 2: ON PK Fc 130 Hz Gain -2.7 dB Q 1.0\nFilter 3: OFF PK Fc 1 Hz Gain 1 dB Q 1\nFilter 4: ON HSC Fc 10000 Hz Gain -10.0 dB Q 0.71\nFilter 5: ON HP Fc 20 Hz\n";
		let ParsedPreset::Parametric(preset) = parse_preset(text).unwrap() else { panic!("expected parametric") };
		assert_eq!(preset.preamp, -1.3);
		assert_eq!(preset.filters.len(), 4);
		assert_eq!(preset.filters[0], Filter { filter_type: FilterType::LowShelf, frequency: 90.0, gain: -10.6, q: 0.48 });
		assert_eq!(preset.filters[3].filter_type, FilterType::HighPass);
		assert_eq!(preset.filters[3].q, DEFAULT_Q);
	}

	#[test]
	fn apo_round_trips() {
		let preset = Preset {
			preamp: -2.5,
			filters: vec![
				Filter::peak(1000.0, -3.0, 1.41),
				Filter { filter_type: FilterType::HighShelf, frequency: 8000.0, gain: 2.0, q: 0.7 },
			],
		};
		let ParsedPreset::Parametric(back) = parse_preset(&to_equalizer_apo(&preset)).unwrap() else { panic!() };
		assert_eq!(back, preset);
	}

	#[test]
	fn reads_and_writes_graphic_eq() {
		let ParsedPreset::Graphic(curve) = parse_preset("GraphicEQ: 20 -1.5; 1000 0; 20000 2.5").unwrap() else { panic!() };
		assert_eq!(curve.values, vec![-1.5, 0.0, 2.5]);
		let text = to_graphic_eq(&Preset { preamp: 0.0, filters: vec![Filter::peak(1000.0, 6.0, 1.0)] }, 48000.0);
		let ParsedPreset::Graphic(curve) = parse_preset(&text).unwrap() else { panic!() };
		assert_eq!(curve.len(), WAVELET_BANDS);
		assert!((curve.value_at(1000.0) - 6.0).abs() < 0.3);
	}

	#[test]
	fn rejects_text_without_filters() {
		assert!(parse_preset("hello").is_err());
	}
}

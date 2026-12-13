//! Tuning switch settings written into a model's name, like "Krila DDUD", "AS24 Switch
//! 0000-0100", "Polaris ALL ON" or "ZS10 Pro 2 S1 S2 On", are settings of that model, not
//! models of their own, so they move to the variant. Sites write them every which way, so a
//! setting is read from the end of the model, and anything after it, like the tips in
//! "D-Fi DDDU FINAL E", goes to the variant too.
//!
//! Some forms can only be a setting, like "DDUD" or "Switch 1-2". Others could be part of a
//! model, like the "On" of "Samsung Level On" or the "10" of "Ultrasone Edition 10", so they
//! only count when the brand has that model with other settings too.

use std::collections::{BTreeMap, BTreeSet};

use crate::naming::{compact, ParsedName};

/// Most switches a code names.
const MAX_SWITCHES: usize = 8;
/// Fewest switches a code of letters names on its own, so a word like "UD" stays.
const FEWEST_LETTERS: usize = 3;
/// Fewest switches a code of 1s and 0s names before it can't be a model number, unless it's a
/// round one like "1000".
const FEWEST_SURE_DIGITS: usize = 4;
/// Most words after a setting that go to the variant with it, like "FINAL E" or "500 MESH".
const MOST_AFTER: usize = 3;

/// Words that say what follows is a switch setting.
const MARKS: &[&str] = &["switch", "switches", "dip", "sw"];
/// Words for a switch being off, before a mark, as in "No Switch".
const NEGATIONS: &[&str] = &["no", "non", "without"];
/// What a switch changes, written before its state, as in "BA ON" or "Bass switch on".
const LABELS: &[&str] =
	&["ba", "est", "anc", "nc", "v", "bass", "treble", "vocal", "rumble", "mid", "sub", "eq", "power", "control", "superstage"];
const STATES: &[&str] = &["on", "off", "up", "down"];

/// How sure a setting is to be one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Sureness {
	Sure,
	/// Only a setting when the brand has the model with other settings too.
	Backed,
}

/// A setting found at the end of a model.
#[derive(Debug, Clone)]
struct Found {
	base: String,
	setting: String,
	after: String,
	sureness: Sureness,
	/// A code of only 1s and 0s, which needs one with a leading 0 among its model's settings.
	digits: Option<String>,
}

fn lower(word: &str) -> String {
	word.trim_end_matches([')', ',']).to_lowercase()
}

fn is_state(word: &str) -> bool {
	STATES.contains(&lower(word).as_str())
}

/// "on-off-off" or "OFF+ON": two or more states in one word.
fn is_state_run(word: &str) -> bool {
	let parts: Vec<String> = lower(word).split(['-', '+']).map(str::to_string).collect();
	parts.len() >= 2 && parts.iter().all(|part| STATES.contains(&part.as_str()))
}

fn is_mark(word: &str) -> bool {
	MARKS.contains(&lower(word).as_str())
}

/// A label, or labels split by "/", as in "Control/Vocal".
fn is_label(word: &str) -> bool {
	lower(word).split('/').all(|part| LABELS.contains(&part))
}

/// The switches in a code of `switches`, in banks split by "-" or "/", as in "0000-0100".
fn code_length(word: &str, switches: &[char]) -> Option<usize> {
	let word = lower(word);
	let banks: Vec<&str> = word.split(['-', '/']).collect();
	let fits = banks.iter().all(|bank| !bank.is_empty() && bank.chars().all(|character| switches.contains(&character)));
	let count: usize = banks.iter().map(|bank| bank.len()).sum();
	(fits && count <= MAX_SWITCHES).then_some(count)
}

fn letters(word: &str) -> Option<usize> {
	code_length(word, &['u', 'd'])
}

fn binary(word: &str) -> Option<usize> {
	code_length(word, &['0', '1'])
}

/// A code after a mark, in any digits, as in "Switch 0-2" or "Dip 1".
fn is_marked_code(word: &str) -> bool {
	code_length(word, &['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']).is_some()
		|| letters(word).is_some()
		|| is_state(word)
		|| is_state_run(word)
}

/// "SW-001" or "SW001".
fn is_sw_code(word: &str) -> bool {
	let word = lower(word);
	word.strip_prefix("sw").map(|rest| rest.trim_start_matches('-')).is_some_and(|rest| binary(rest).is_some())
}

/// Fewest switches in a code glued to the model, as in "Castor-SW0011", so JVC's "HA-SW01"
/// stays a model.
const FEWEST_GLUED: usize = 3;

/// A word with a switch code glued on, like "Rhapsody-SW0000", as the model and the code.
fn glued_apart(word: &str) -> Vec<&str> {
	let at = word.to_lowercase().rfind("-sw");
	let split = at.filter(|&at| {
		let code = &word[at + 3..];
		at > 0 && code.len() >= FEWEST_GLUED && binary(code).is_some()
	});
	match split {
		Some(at) => vec![&word[..at], &word[at + 1..]],
		None => vec![word],
	}
}

/// "S1".
fn is_switch_number(word: &str) -> bool {
	let word = lower(word);
	word.len() == 2 && word.starts_with('s') && word[1..].chars().all(|character| character.is_ascii_digit())
}

/// The longest setting starting at the front of `words`: how many words it takes, and how
/// sure it is.
fn setting_at(words: &[&str]) -> Option<(usize, Sureness)> {
	let first = *words.first()?;
	let next = |index: usize| words.get(index).copied();
	// "ALL ON".
	if lower(first) == "all" && next(1).is_some_and(is_state) {
		return Some((2, Sureness::Sure));
	}
	// "No Switch".
	if NEGATIONS.contains(&lower(first).as_str()) && next(1).is_some_and(is_mark) {
		return Some((2, Sureness::Sure));
	}
	// "Switch 0000-0100", "switch off", "Dip 1", or a mark on its own.
	if is_mark(first) {
		let codes = words[1..].iter().take_while(|word| is_marked_code(word)).count();
		return Some((1 + codes, if codes > 0 { Sureness::Sure } else { Sureness::Backed }));
	}
	// "BA ON", "V off", "Bass switch on", "Bass switch".
	if is_label(first) {
		if next(1).is_some_and(is_state) {
			return Some((2, Sureness::Sure));
		}
		if next(1).is_some_and(is_mark) {
			let codes = words[2..].iter().take_while(|word| is_marked_code(word)).count();
			return Some((2 + codes, Sureness::Sure));
		}
		return None;
	}
	// "on-off-off", "OFF+ON".
	if is_state_run(first) {
		return Some((1, Sureness::Sure));
	}
	// "Off Off switch".
	let states = words.iter().take_while(|word| is_state(word)).count();
	if states > 0 && next(states).is_some_and(is_mark) {
		return Some((states + 1, Sureness::Sure));
	}
	// "1 ON", which could be the end of a model like "Arete 2", so it needs other settings.
	if first.len() == 1
		&& first.chars().all(|character| ('1'..='9').contains(&character))
		&& next(1).is_some_and(|word| lower(word) == "on")
	{
		return Some((2, Sureness::Backed));
	}
	// "S1 S2 S3 On".
	let numbers = words.iter().take_while(|word| is_switch_number(word)).count();
	if numbers > 0 && next(numbers).is_some_and(is_state) {
		return Some((numbers + 1, Sureness::Sure));
	}
	if is_sw_code(first) {
		return Some((1, Sureness::Sure));
	}
	// "DDUD", "DDDD UDDD".
	let lettered = words.iter().take_while(|word| letters(word).is_some_and(|count| count >= FEWEST_LETTERS)).count();
	if lettered > 0 {
		return Some((lettered, Sureness::Sure));
	}
	// "0011", "0000 0001", "00".
	let coded = words.iter().take_while(|word| binary(word).is_some_and(|count| count >= 2)).count();
	if coded > 0 {
		let code = words[..coded].join("");
		let round = code.starts_with('1') && code[1..].chars().all(|character| character == '0');
		let count = code.chars().filter(|character| character.is_ascii_digit()).count();
		return Some((coded, if count >= FEWEST_SURE_DIGITS && !round { Sureness::Sure } else { Sureness::Backed }));
	}
	if states == 1 {
		return Some((1, Sureness::Backed));
	}
	None
}

/// Every way `model` could end in a setting, the longest first, each with what's left of the
/// model before it. What's left keeps a letter, so "KKI 1 BA SWITCH 1" isn't the model "1",
/// and no more than a few words come after the setting.
fn find_all(model: &str) -> Vec<Found> {
	let words: Vec<&str> = model.split_whitespace().flat_map(glued_apart).collect();
	(1..words.len())
		.filter_map(|start| {
			let (length, sureness) = setting_at(&words[start..])?;
			let after = &words[start + length..];
			let base = words[..start].join(" ");
			if after.len() > MOST_AFTER || !base.chars().any(|character| character.is_alphabetic()) {
				return None;
			}
			let setting_words = &words[start..start + length];
			let digits = setting_words.iter().all(|word| binary(word).is_some()).then(|| setting_words.join(""));
			Some(Found {
				base,
				setting: setting_words.join(" ").trim_end_matches([')', ',']).to_string(),
				after: after.join(" "),
				sureness,
				digits,
			})
		})
		.collect()
}

/// Whether a model's settings back each other up: one of them is sure, or there are several
/// and they're states, or codes with one starting at 0, which a model number wouldn't.
fn backed(settings: &[&Found]) -> bool {
	let distinct: BTreeSet<String> = settings.iter().map(|found| found.setting.to_lowercase()).collect();
	let sure = settings.iter().any(|found| found.sureness == Sureness::Sure);
	let codes: Vec<&String> = settings.iter().filter_map(|found| found.digits.as_ref()).collect();
	let all_codes = codes.len() == settings.len();
	sure || (distinct.len() > 1 && (!all_codes || codes.iter().any(|code| code.starts_with('0'))))
}

/// Moves the switch settings at the end of each model to its variant. Each name takes the
/// longest setting it could end in that's sure, or backed by the brand's other names.
pub fn resolve(names: &mut [ParsedName]) {
	let found: Vec<Vec<Found>> = names.iter().map(|name| find_all(&name.model)).collect();
	let mut by_model: BTreeMap<(String, String), Vec<&Found>> = BTreeMap::new();
	for (name, found) in names.iter().zip(&found) {
		for found in found {
			by_model.entry((name.brand_key(), compact(&found.base))).or_default().push(found);
		}
	}
	let backed_models: BTreeSet<(String, String)> =
		by_model.iter().filter(|(_, settings)| backed(settings)).map(|(key, _)| key.clone()).collect();
	let chosen: Vec<Option<Found>> = names
		.iter()
		.zip(&found)
		.map(|(name, found)| {
			found
				.iter()
				.find(|found| {
					let sure = found.sureness == Sureness::Sure && found.digits.is_none();
					sure || backed_models.contains(&(name.brand_key(), compact(&found.base)))
				})
				.cloned()
		})
		.collect();
	for (name, found) in names.iter_mut().zip(chosen) {
		let Some(found) = found else { continue };
		// A mark on its own, as in "Hane switches", says nothing the variant doesn't.
		let setting = if is_mark(&found.setting) && !name.variant.is_empty() { String::new() } else { found.setting };
		let variant: Vec<&str> =
			[setting.as_str(), found.after.as_str(), name.variant.as_str()].into_iter().filter(|part| !part.is_empty()).collect();
		name.variant = variant.join(", ");
		name.model = found.base;
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::naming::{parse, Brands};

	/// Each name as the model and variant it comes out as, resolved together.
	fn resolved(names: &[&str]) -> Vec<(String, String)> {
		let brands = Brands::new([
			"Kz",
			"CCA",
			"Tin HiFi",
			"qdc",
			"Dunu",
			"FiiO",
			"Samsung",
			"Ultrasone",
			"Polk",
			"Nintendo",
			"Kiwi Ears",
			"ThieAudio",
			"Tansio Mirai",
			"TRN",
			"Sound Rhyme",
			"Alpha Omega",
			"FlipEars",
			"LZ Hi-Fi",
			"FATfreq",
			"Penon",
			"Joyodio",
			"Klipsch",
			"Sony",
			"Aur Audio",
			"Arpegear",
			"Hisenior",
			"ZiiGaat",
			"KKI",
			"ND",
			"JVC",
		]);
		let mut parsed: Vec<ParsedName> = names.iter().map(|name| parse(name, "", &brands)).collect();
		resolve(&mut parsed);
		parsed.into_iter().map(|name| (name.model, name.variant)).collect()
	}

	fn check(names: &[&str], expected: &[(&str, &str)]) {
		let got = resolved(names);
		for ((name, (model, variant)), (want_model, want_variant)) in names.iter().zip(&got).zip(expected) {
			assert_eq!((model.as_str(), variant.as_str()), (*want_model, *want_variant), "{name}");
		}
	}

	#[test]
	fn codes_of_letters_or_digits_are_settings() {
		check(
			&[
				"Kz KRILA DDUD",
				"Kz AS24 DDDD UDDD",
				"Kz AS24 Switch 0000-0100",
				"Kz D-Fi Switch 1011",
				"Kz Zenith 1100",
				"Kz Sonata X 1111",
				"CCA TRIO 0000 (Foam)",
				"Alpha Omega Omega DDD",
			],
			&[
				("KRILA", "DDUD"),
				("AS24", "DDDD UDDD"),
				("AS24", "Switch 0000-0100"),
				("D-Fi", "Switch 1011"),
				("Zenith", "1100"),
				("Sonata X", "1111"),
				("TRIO", "0000, Foam"),
				("Omega", "DDD"),
			],
		);
	}

	#[test]
	fn the_many_ways_of_writing_states_are_settings() {
		check(
			&[
				"Kz AS24 All OFF",
				"Kz Castor Standard All UP",
				"Kz ZS10 Pro 2 S1 S2 S3 On",
				"FlipEars Artha Argentum OFF+ON",
				"Alpha Omega Omega on-off-off)",
				"TRN BA16 SW-010",
				"TRN BAX Pro SW-001 Transparency",
				"Sound Rhyme Prado Switch 0-2",
				"Kz Duonic No Switch",
				"Kz D-Fi Non Switch",
				"Dunu Talos BA ON",
				"FATfreq Grand Maestro AE SS V off",
				"FATfreq Grand Maestro Anniversary Control/Vocal Off",
				"Tansio Mirai RGB Bass switch on",
				"Aur Audio Neon PRO Bass switch",
				"LZ Hi-Fi AX Black Off Off switch",
				"FiiO FA19 switch off",
				"Kz D-FI DDDU FINAL E",
				"Kz CASTOR ALL ON 500 MESH",
			],
			&[
				("AS24", "All OFF"),
				("Castor Standard", "All UP"),
				("ZS10 Pro 2", "S1 S2 S3 On"),
				("Artha Argentum", "OFF+ON"),
				("Omega", "on-off-off"),
				("BA16", "SW-010"),
				("BAX Pro", "SW-001, Transparency"),
				("Prado", "Switch 0-2"),
				("Duonic", "No Switch"),
				("D-Fi", "Non Switch"),
				("Talos", "BA ON"),
				("Grand Maestro AE SS", "V off"),
				("Grand Maestro Anniversary", "Control/Vocal Off"),
				("RGB", "Bass switch on"),
				("Neon PRO", "Bass switch"),
				("AX Black", "Off Off switch"),
				("FA19", "switch off"),
				("D-FI", "DDDU, FINAL E"),
				("CASTOR", "ALL ON, 500 MESH"),
			],
		);
	}

	#[test]
	fn a_state_or_short_code_needs_the_model_to_have_other_settings() {
		check(
			&[
				"Dunu GEMINI ON",
				"Dunu GEMINI OFF",
				"ThieAudio LEGACY 3 OFF",
				"ThieAudio LEGACY 3 ALL ON",
				"Kiwi Ears Quartet 00",
				"Kiwi Ears Quartet 11",
				"Hisenior T4 10 Foam",
				"Hisenior T4 00 Foam",
				"Kz ZA12 1000",
				"Kz ZA12 0011",
			],
			&[
				("GEMINI", "ON"),
				("GEMINI", "OFF"),
				("LEGACY 3", "OFF"),
				("LEGACY 3", "ALL ON"),
				("Quartet", "00"),
				("Quartet", "11"),
				("T4", "10, Foam"),
				("T4", "00, Foam"),
				("ZA12", "1000"),
				("ZA12", "0011"),
			],
		);
	}

	#[test]
	fn a_setting_is_read_where_the_brands_other_names_put_it() {
		check(
			&[
				"ZiiGaat Arete 2 ON",
				"ZiiGaat Arete 2 OFF",
				"KKI 1 BA SWITCH 1",
				"Joyodio SHINE 2 ON",
				"Joyodio SHINE ALL ON",
				"ThieAudio LEGACY 3 1 ON",
				"ThieAudio LEGACY 3 OFF",
			],
			&[
				("Arete 2", "ON"),
				("Arete 2", "OFF"),
				("1 BA", "SWITCH 1"),
				("SHINE", "2 ON"),
				("SHINE", "ALL ON"),
				("LEGACY 3", "1 ON"),
				("LEGACY 3", "OFF"),
			],
		);
	}

	#[test]
	fn a_code_glued_to_the_model_comes_off() {
		check(
			&["CCA Rhapsody-SW0000", "Kz Castor-SW0011", "ND X12-SW011", "JVC HA-SW01"],
			&[("Rhapsody", "SW0000"), ("Castor", "SW0011"), ("X12", "SW011"), ("HA-SW01", "")],
		);
	}

	#[test]
	fn names_that_only_look_like_settings_stay() {
		check(
			&[
				"Samsung Level On",
				"Sony h.ear on",
				"Klipsch Reference On Ear",
				"Ultrasone Edition 10",
				"Ultrasone Edition 11",
				"Polk UltraFit 1000",
				"Nintendo Switch",
				"Tin HiFi DUDU",
				"Tin HiFi DUDU USB-C",
				"Kz Dud",
			],
			&[
				("Level On", ""),
				("h.ear on", ""),
				("Reference On Ear", ""),
				("Edition 10", ""),
				("Edition 11", ""),
				("UltraFit 1000", ""),
				("Switch", ""),
				("DUDU", ""),
				("DUDU USB-C", ""),
				("Dud", ""),
			],
		);
	}

	#[test]
	fn a_mark_alone_says_nothing_a_variant_doesnt() {
		check(&["Arpegear Hane switches (0001)", "Arpegear HANE DDDD"], &[("Hane", "0001"), ("HANE", "DDDD")]);
	}
}

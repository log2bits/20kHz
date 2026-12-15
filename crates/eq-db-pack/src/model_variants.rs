//! Variants written into a model's name, like "Chu 2 DSP", "Golden Ages MONITOR" or "Kadenz
//! B Nozzle", are variants of the model before them, not models of their own. And one variant
//! written several ways, like "EQ: Monitor", "monitor mode" and "preset: monitor", is one.

use std::collections::{BTreeMap, BTreeSet};

use eq_db::catalog::VariantKind;

use crate::naming::{compact, ParsedName};

/// Roman numerals that count as their digits after a model's first word, so "Chu II" is "Chu 2".
const ROMAN: [(&str, &str); 3] = [("ii", "2"), ("iii", "3"), ("iv", "4")];

/// Words that only say what kind of variant follows, as in "EQ: Monitor" or "preset: pop".
const FILLER: &[&str] = &["eq", "preset", "mode", "variant", "tuning", "setting", "cable", "jack", "with", "w", "default"];

/// Words a variant written into a model can be made of: cables and DSP, tips and foams,
/// nozzles and mods. A model word that's all these is a variant of the model before it.
const VARIANT_WORDS: &[&str] = &[
	"dsp",
	"usb",
	"usbc",
	"type",
	"c",
	"analog",
	"analogue",
	"3.5",
	"3.5mm",
	"3,5mm",
	"35mm",
	"jack",
	"cable",
	"tws",
	"foam",
	"foams",
	"silicon",
	"silicone",
	"eartips",
	"eartip",
	"tips",
	"tip",
	"spring",
	"non",
	"no",
	"mod",
	"modded",
	"mesh",
	"nozzle",
	"plug",
	"standard",
	"normal",
	"stock",
	"edition",
	"eq",
	"default",
	"equalized",
];
/// Words that make a model of their own, so a suffix with one of them never comes off, as
/// "Galaxy Buds Plus" and "Air5 Pro+" don't.
const TIERS: &[&str] = &["plus", "pro", "pro+", "max", "mini", "lite", "se", "ii", "iii", "iv"];
/// Words that say nothing a variant needs, so they come off with nothing in their place.
const DROPPED: &[&str] = &["tws", "edition"];
/// Words a number can come before in a variant, as in "300 MESH".
const UNITS: &[&str] = &["mesh", "ohm", "ohms", "mm"];
/// Words that let one other word ride along, as in "Bass Mod" or "Bass plug".
const CARRIERS: &[&str] = &["mod", "modded", "plug", "nozzle", "dsp"];
/// Carriers that can take two other words, as in "Diffuse Tilt DSP".
const WIDE_CARRIERS: &[&str] = &["dsp"];

/// Lowercase words, split on anything but letters, digits, "+" and ".".
fn words(text: &str) -> Vec<String> {
	text.to_lowercase()
		.split(|character: char| !(character.is_alphanumeric() || character == '+' || character == '.' || character == ','))
		.map(|word| word.trim_matches(['.', ',']).to_string())
		.filter(|word| !word.is_empty())
		.collect()
}

/// `words` with a lone run of "+" joined to the word before it, so a variant's "Bass +" and
/// "Treble + +" read as "bass+" and "treble++". Only for variants: in a model, "Studio Buds +"
/// would then look like a tuning.
fn variant_words(text: &str) -> Vec<String> {
	let mut joined: Vec<String> = Vec::new();
	for word in words(text) {
		match joined.last_mut() {
			Some(before) if word.chars().all(|character| character == '+') => before.push_str(&word),
			_ => joined.push(word),
		}
	}
	joined
}

/// A model's key, with roman numerals after its first word as digits.
pub fn model_key(model: &str, number_word: impl Fn(&str) -> String) -> String {
	let words: Vec<&str> = model.split_whitespace().collect();
	words
		.iter()
		.enumerate()
		.map(|(index, word)| {
			// "CRA+" is another model than "CRA", and the same one as "CRA Plus" or "CRA +". A
			// "+" between words, as in "Drop + Hifiman", only joins them.
			let lone_plus_at_end = *word == "+" && index + 1 == words.len() && index > 0;
			if lone_plus_at_end {
				return PLUS.to_string();
			}
			let key = compact(word);
			let plus = if word.ends_with('+') && !key.is_empty() { PLUS } else { "" };
			let roman = ROMAN.iter().find(|(numeral, _)| index > 0 && *numeral == key);
			roman.map_or_else(|| number_word(&key), |(_, digit)| digit.to_string()) + plus
		})
		.collect()
}

/// How a "+" on the end of a model reads in its key.
const PLUS: &str = "plus";

/// A switch's state, as a word or a one-character code.
const SWITCH_STATES: &[&str] = &["on", "off", "up", "down", "u", "d", "0", "1"];

/// A variant's key: its words without the ones that only label it, the same in any order, so
/// "EQ: Monitor", "monitor mode" and "Monitor" are one variant, as are "DSP Harman" and "USB
/// Harman". A cable named for its plug is "analog", and USB is DSP. Switch states in a row keep
/// their order, since "on-off" and "off-on" are different settings.
pub fn variant_key(variant: &str) -> String {
	let words = variant_words(variant);
	let mut kept: BTreeSet<String> = BTreeSet::new();
	let is_switch_state = |word: &String| SWITCH_STATES.contains(&word.as_str());
	let mut raw: Vec<String> = Vec::new();
	let mut index = 0;
	while index < words.len() {
		let run = words[index..].iter().take_while(|word| is_switch_state(word)).count();
		if run >= 2 {
			kept.insert(words[index..index + run].join("-"));
			index += run;
		} else {
			raw.push(words[index].clone());
			index += 1;
		}
	}
	let mut index = 0;
	while index < raw.len() {
		let word = raw[index].as_str();
		let joined = raw.get(index + 1).filter(|next| next.as_str() == "c" && matches!(word, "usb" | "type"));
		let word = match word {
			_ if joined.is_some() => "dsp",
			"usb" | "usbc" | "dsp" => "dsp",
			"3.5" | "3.5mm" | "35mm" | "analogue" | "analog" => "analog",
			"ref" => "reference",
			"earpads" | "earpad" | "pad" => "pads",
			"eartips" | "eartip" | "tip" => "tips",
			other => other,
		};
		if !FILLER.contains(&word) {
			kept.insert(word.to_string());
		}
		index += if joined.is_some() { 2 } else { 1 };
	}
	if kept.is_empty() {
		compact(variant)
	} else {
		kept.into_iter().collect::<Vec<_>>().join(" ")
	}
}

/// Whether `suffix` is made only of variant words: each one of them, a number before a unit,
/// a letter beside "nozzle", a tuning like "Bass+", or one other word beside a carrier.
fn all_variant_words(suffix: &[String]) -> bool {
	let has_carrier = suffix.iter().any(|word| CARRIERS.contains(&word.as_str()));
	let most_others = if suffix.iter().any(|word| WIDE_CARRIERS.contains(&word.as_str())) { 2 } else { 1 };
	let mut others = 0;
	for (index, word) in suffix.iter().enumerate() {
		let next = suffix.get(index + 1).map(String::as_str);
		let before = index.checked_sub(1).map(|before| suffix[before].as_str());
		let fits = VARIANT_WORDS.contains(&word.as_str())
			|| (word.chars().all(|character| character.is_ascii_digit()) && next.is_some_and(|next| UNITS.contains(&next)))
			|| (word.len() == 1
				&& word.chars().all(|character| character.is_ascii_alphabetic())
				&& (next == Some("nozzle") || before == Some("nozzle")))
			|| (word.len() > 1 && word.ends_with('+'));
		if !fits {
			let alphabetic = word.chars().all(char::is_alphabetic);
			others += 1;
			if !(has_carrier && alphabetic && others <= most_others) {
				return false;
			}
		}
	}
	true
}

/// "Cosmo 1/2": a page of a comparison split over pages, which says nothing about the product.
fn is_page_marker(word: &str) -> bool {
	let Some((page, pages)) = word.split_once('/') else { return false };
	let (Ok(page), Ok(pages)) = (page.parse::<u8>(), pages.parse::<u8>()) else { return false };
	page >= 1 && page <= pages && pages <= 9
}

/// "Chu 2 / II": the model's number written again, as a roman numeral.
fn repeats_number(words: &[&str]) -> bool {
	let [number, slash, roman] = words else { return false };
	*slash == "/" && ROMAN.iter().any(|(numeral, digit)| roman.to_lowercase() == *numeral && number == digit)
}

/// A model's last words that make a variant, and the model before them.
struct Split {
	base: String,
	variant: String,
	sample: Option<String>,
}

/// Every way `model` could be a model and a variant after it, the longest model first, so
/// "CHU II DSP" is "CHU II" with DSP before it could be "CHU" with "II DSP".
fn splits(model: &str) -> Vec<Split> {
	let model_words: Vec<&str> = model.split_whitespace().collect();
	(1..model_words.len())
		.rev()
		.filter_map(|at| {
			let (base, rest) = model_words.split_at(at);
			let mut rest: Vec<&str> = rest.to_vec();
			// "S2 CABLE": a sample number first, then the variant.
			let sample = rest.first().filter(|word| is_sample_number(word)).map(|word| format!("sample {}", &word[1..]));
			if sample.is_some() {
				rest.remove(0);
			}
			if rest.is_empty() {
				return None;
			}
			let text = rest.join(" ");
			let dropped = rest.len() == 1 && (DROPPED.contains(&rest[0].to_lowercase().as_str()) || is_page_marker(rest[0]));
			let variant_words = words(&text);
			if variant_words.iter().any(|word| TIERS.contains(&word.as_str())) {
				return None;
			}
			// Words this pass leaves off, like "TWS", have nothing to put in the variant.
			let kept: Vec<&str> = rest.iter().copied().filter(|word| !DROPPED.contains(&word.to_lowercase().as_str())).collect();
			let variant = if dropped { String::new() } else { kept.join(" ") };
			Some(Split { base: base.join(" "), variant, sample }).filter(|_| !variant_words.is_empty())
		})
		.collect()
}

fn is_sample_number(word: &str) -> bool {
	let lower = word.to_lowercase();
	lower.len() == 2 && lower.starts_with('s') && lower.as_bytes()[1].is_ascii_digit()
}

/// Moves the variants written into each model to its variant. A model splits where what's
/// before is a model of the brand, or the model several names split to, and what's after is
/// one of that model's variants written another way, or made of words variants are made of.
pub fn resolve(names: &mut [ParsedName]) {
	for name in names.iter_mut() {
		let model_words: Vec<&str> = name.model.split_whitespace().collect();
		if model_words.len() > 3 && repeats_number(&model_words[model_words.len() - 3..]) {
			name.model = model_words[..model_words.len() - 2].join(" ");
		}
	}
	let key_of = |name: &ParsedName, model: &str| (name.brand_key(), ParsedName { model: model.to_string(), ..name.clone() }.model_key());
	// Every model of each brand, and the variants each already has.
	let mut models: BTreeSet<(String, String)> = BTreeSet::new();
	let mut variants: BTreeMap<(String, String), BTreeSet<String>> = BTreeMap::new();
	for name in names.iter() {
		let key = key_of(name, &name.model);
		if !name.variant.is_empty() {
			let entry = variants.entry(key.clone()).or_default();
			entry.insert(variant_key(&name.variant));
			entry.insert(compact(&name.variant));
		}
		models.insert(key);
	}
	let foldable = |name: &ParsedName, split: &Split| {
		let key = key_of(name, &split.base);
		let known = variants
			.get(&key)
			.is_some_and(|known| known.contains(&variant_key(&split.variant)) || known.contains(&compact(&split.variant)));
		let made_of_variant_words = split.variant.is_empty() || all_variant_words(&words(&split.variant));
		// A generation or a year only comes off when the model is also named with it as a variant,
		// as "T1 (2nd Gen)" is, since "T1 2nd Gen" is otherwise a product of its own.
		let version = !split.variant.is_empty() && crate::variants::classify(&split.variant) == VariantKind::Version;
		(key, known || (made_of_variant_words && !version))
	};
	// Models several names split to, though none is named on its own, like "Rays".
	let mut split_to: BTreeMap<(String, String), BTreeSet<String>> = BTreeMap::new();
	for name in names.iter() {
		for split in splits(&name.model) {
			let (key, fits) = foldable(name, &split);
			if fits {
				split_to.entry(key).or_default().insert(compact(&split.variant));
			}
		}
	}
	// A model the brand names wins, the longest first. Otherwise the model the most variants
	// split to, so "Rays EQ Default" is "Rays" and not "Rays EQ".
	let choose = |name: &ParsedName, models: &BTreeSet<(String, String)>| {
		let candidates: Vec<(Split, (String, String))> = splits(&name.model)
			.into_iter()
			.filter_map(|split| {
				let (key, fits) = foldable(name, &split);
				fits.then_some((split, key))
			})
			.collect();
		let split_count = |key: &(String, String)| split_to.get(key).map_or(0, BTreeSet::len);
		let named = candidates.iter().position(|(_, key)| models.contains(key));
		let shared = candidates
			.iter()
			.enumerate()
			.filter(|(_, (_, key))| split_count(key) > 1)
			.max_by_key(|(index, (_, key))| (split_count(key), usize::MAX - index))
			.map(|(index, _)| index);
		named.or(shared).and_then(|index| candidates.into_iter().nth(index)).map(|(split, _)| split)
	};
	// A model that's itself a model and a variant, like "Kadenz B Nozzle", isn't one to split to.
	let folded: BTreeSet<(String, String)> =
		names.iter().filter(|name| choose(name, &models).is_some()).map(|name| key_of(name, &name.model)).collect();
	let models: BTreeSet<(String, String)> = models.difference(&folded).cloned().collect();
	let chosen: Vec<Option<Split>> = names.iter().map(|name| choose(name, &models)).collect();
	for (name, chosen) in names.iter_mut().zip(chosen) {
		let Some(split) = chosen else { continue };
		let parts: Vec<&str> = [split.variant.as_str(), name.variant.as_str()].into_iter().filter(|part| !part.is_empty()).collect();
		name.variant = parts.join(", ");
		name.model = split.base;
		if let Some(sample) = split.sample.filter(|_| name.sample.is_empty()) {
			name.sample = sample;
		}
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::naming::{parse, Brands};

	fn resolved(names: &[&str]) -> Vec<(String, String)> {
		let brands = Brands::new(["Moondrop", "Sennheiser", "Samsung", "Audeze", "Tanchjim"]);
		let mut parsed: Vec<ParsedName> = names.iter().map(|name| parse(name, "", &brands)).collect();
		resolve(&mut parsed);
		parsed.into_iter().map(|name| (name.model, name.variant)).collect()
	}

	fn check(names: &[&str], expected: &[(&str, &str)]) {
		for ((name, got), (model, variant)) in names.iter().zip(resolved(names)).zip(expected) {
			assert_eq!((got.0.as_str(), got.1.as_str()), (*model, *variant), "{name}");
		}
	}

	#[test]
	fn one_variant_written_several_ways_has_one_key() {
		let same = |a: &str, b: &str| assert_eq!(variant_key(a), variant_key(b), "{a} and {b}");
		same("EQ: Monitor", "Monitor");
		same("preset: monitor", "monitor mode");
		same("DSP Harman", "USB Harman");
		same("Harman DSP", "DSP Harman");
		same("3.5mm", "cable: analog");
		same("w/ Spring tips", "Spring tips");
		same("Ref", "reference");
		same("Yaxi earpads", "yaxi pads");
		same("Spinfit eartips", "Spinfit tips");
		same("USB-C", "DSP");
		assert_ne!(variant_key("DSP"), variant_key(""));
		assert_ne!(variant_key("15 Ohm"), variant_key("30 Ohm"));
	}

	#[test]
	fn switch_settings_keep_their_order() {
		let differ = |a: &str, b: &str| assert_ne!(variant_key(a), variant_key(b), "{a} and {b}");
		differ("on-off", "off-on");
		differ("off-off-on-off", "off-off-on-on");
		differ("1-0-1", "0-1-1");
		assert_eq!(variant_key("on-off"), variant_key("ON/OFF"));
		assert_eq!(variant_key("ANC on, foam"), variant_key("foam, ANC on"));
	}

	#[test]
	fn a_plus_on_a_model_is_another_model() {
		let key = |model: &str| model_key(model, str::to_string);
		assert_eq!(key("CRA+"), key("CRA Plus"));
		assert_eq!(key("CRA +"), key("CRA+"));
		assert_ne!(key("CRA+"), key("CRA"));
		assert_eq!(key("Air5 Pro+"), key("Air5 Pro Plus"));
	}

	#[test]
	fn a_spaced_plus_is_the_same_tuning() {
		assert_eq!(variant_key("Bass +"), variant_key("Bass+"));
		assert_eq!(variant_key("Treble + +"), variant_key("Treble++"));
		assert_ne!(variant_key("Bass+"), variant_key("Bass++"));
	}

	#[test]
	fn roman_numerals_after_the_first_word_are_numbers() {
		let key = |model: &str| model_key(model, str::to_string);
		assert_eq!(key("Chu II"), key("Chu 2"));
		assert_eq!(key("Starfield III"), key("Starfield 3"));
		assert_ne!(key("II Pro"), key("2 Pro"));
	}

	#[test]
	fn variants_in_the_model_come_off() {
		check(
			&[
				"Moondrop Chu 2",
				"Moondrop Chu 2 DSP",
				"Moondrop CHU DSP CABLE",
				"Moondrop Chu",
				"Moondrop CHU BASS MOD",
				"Moondrop Chu Spring",
				"Moondrop Jiu",
				"Moondrop Jiu Type C",
				"Moondrop Blessing 3",
				"Moondrop Blessing 3 300 MESH",
				"Moondrop Kadenz",
				"Moondrop Kadenz B Nozzle Spring Tips",
				"Moondrop Kadenz Bass+",
				"Moondrop Kadenz B Nozzle",
			],
			&[
				("Chu 2", ""),
				("Chu 2", "DSP"),
				("CHU", "DSP CABLE"),
				("Chu", ""),
				("CHU", "BASS MOD"),
				("Chu", "Spring"),
				("Jiu", ""),
				("Jiu", "Type C"),
				("Blessing 3", ""),
				("Blessing 3", "300 MESH"),
				("Kadenz", ""),
				("Kadenz", "B Nozzle Spring Tips"),
				("Kadenz", "Bass+"),
				("Kadenz", "B Nozzle"),
			],
		);
	}

	#[test]
	fn a_mode_the_model_already_has_comes_off() {
		check(
			&[
				"Moondrop Moca (EQ: ultra bass)",
				"Moondrop Moca Ultra Bass",
				"Moondrop Golden Ages 2 (EQ: Monitor)",
				"Moondrop Golden Ages 2 Monitor",
				"Moondrop Lan II (Ref)",
				"Moondrop LAN II REFERENCE",
			],
			&[
				("Moca", "EQ: ultra bass"),
				("Moca", "Ultra Bass"),
				("Golden Ages 2", "EQ: Monitor"),
				("Golden Ages 2", "Monitor"),
				("Lan II", "Ref"),
				("LAN II", "REFERENCE"),
			],
		);
	}

	#[test]
	fn words_that_say_nothing_come_off() {
		check(
			&[
				"Moondrop Moca",
				"Moondrop MOCA TWS",
				"Moondrop Aria Snow",
				"Moondrop Aria Snow Edition",
				"Moondrop Cosmo",
				"Moondrop Cosmo 1/2 (with Para pads)",
				"Moondrop Chu 2 / II",
			],
			&[
				("Moca", ""),
				("MOCA", ""),
				("Aria Snow", ""),
				("Aria Snow", ""),
				("Cosmo", ""),
				("Cosmo", "with Para pads"),
				("Chu 2", ""),
				("Chu", ""),
			],
		);
	}

	#[test]
	fn a_model_several_names_split_to_is_one() {
		check(
			&["Moondrop Rays Analog", "Moondrop Rays DSP", "Moondrop Rays Jack 3.5"],
			&[("Rays", "Analog"), ("Rays", "DSP"), ("Rays", "Jack 3.5")],
		);
	}

	#[test]
	fn a_generation_or_year_comes_off_only_where_the_model_has_it() {
		check(
			&[
				"Sennheiser T1",
				"Sennheiser T1 (2nd Gen)",
				"Sennheiser T1 2nd Gen",
				"Audeze LCD-X",
				"Audeze LCD-X 2021",
				"Audeze LCD-2",
				"Audeze LCD-2 2016",
			],
			&[("T1", ""), ("T1", "2nd Gen"), ("T1", "2nd Gen"), ("LCD-X", ""), ("LCD-X 2021", ""), ("LCD-2", ""), ("LCD-2 2016", "")],
		);
	}

	#[test]
	fn a_tier_or_number_stays_in_the_model() {
		check(
			&[
				"Samsung Galaxy Buds",
				"Samsung Galaxy Buds (Plus)",
				"Samsung Galaxy Buds Plus",
				"Moondrop Chu II",
				"Moondrop CHU II DSP",
				"Moondrop Chu",
				"Moondrop Chu (II DSP)",
			],
			&[
				("Galaxy Buds", ""),
				("Galaxy Buds", "Plus"),
				("Galaxy Buds Plus", ""),
				("Chu II", ""),
				("CHU II", "DSP"),
				("Chu", ""),
				("Chu", "II DSP"),
			],
		);
	}

	#[test]
	fn a_tuning_with_dsp_comes_off() {
		check(
			&["Moondrop Dusk 2 (DSP)", "Moondrop DUSK 2 Harman DSP", "Moondrop DUSK 2 Diffuse Tilt DSP"],
			&[("Dusk 2", "DSP"), ("DUSK 2", "Harman DSP"), ("DUSK 2", "Diffuse Tilt DSP")],
		);
	}

	#[test]
	fn models_that_only_end_in_a_word_like_one_stay() {
		check(
			&[
				"Moondrop Blessing 2",
				"Moondrop Blessing 2 Dusk",
				"Moondrop Kato",
				"Moondrop Kato Blue",
				"Moondrop Aria",
				"Moondrop Aria 2",
				"Samsung Level On",
				"Tanchjim One",
				"Tanchjim One DSP",
				"Moondrop Space Travel",
				"Moondrop Space Travel 2 Ultra",
			],
			&[
				("Blessing 2", ""),
				("Blessing 2 Dusk", ""),
				("Kato", ""),
				("Kato Blue", ""),
				("Aria", ""),
				("Aria 2", ""),
				("Level On", ""),
				("One", ""),
				("One", "DSP"),
				("Space Travel", ""),
				("Space Travel 2 Ultra", ""),
			],
		);
	}
}

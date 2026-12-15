//! What a product's variant text changes, and which product of a family stands for the rest.
//! A color stays a variation, since colors often name tuning filters, as on the FLC 8.

use eq_db::catalog::{Product, VariantKind};

/// Words that mark each kind, checked in this order, so "ANC on, foam" is a mode.
const VERSION_WORDS: &[&str] = &[
	"gen",
	"generation",
	"prototype",
	"proto",
	"custom",
	"ciem",
	"revision",
	"rev",
	"mk2",
	"mkii",
	"v1",
	"v2",
	"v3",
	"batch",
	"pre-production",
	"preproduction",
	"og",
	"pre-2020",
];
const IMPEDANCE_WORDS: &[&str] = &["ohm", "ohms", "impedance", "\u{3a9}"];
const MODE_WORDS: &[&str] = &[
	"anc",
	"nc",
	"passive",
	"active",
	"wired",
	"wireless",
	"bluetooth",
	"bt",
	"usb",
	"3.5mm",
	"4.4mm",
	"2.5mm",
	"balanced",
	"dsp",
	"analog",
	"analogue",
	"transparency",
	"ambient",
	"aware",
	"eq",
	"mode",
	"dongle",
	"amp",
	"dac",
	"ldac",
	"aac",
	"sbc",
	"powered",
	"unpowered",
	"cable",
	"lightning",
	"usb-c",
	"preset",
	"normal",
	"reference",
	"monitor",
	"classic",
	"classical",
	"rock",
	"pop",
	"music",
	"hifi",
	"balance",
	"atmospheric",
	"studio",
	"gaming",
	"movie",
	"vocal",
	"dynamic",
];
const SWITCH_WORDS: &[&str] =
	&["switch", "switches", "dip", "setting", "settings", "bass", "treble", "max", "min", "half", "mid", "low", "high"];
const FIT_WORDS: &[&str] = &[
	"foam",
	"foams",
	"tip",
	"tips",
	"eartips",
	"eartip",
	"pad",
	"pads",
	"earpads",
	"earpad",
	"nozzle",
	"nozzles",
	"filter",
	"filters",
	"insert",
	"insertion",
	"deep",
	"shallow",
	"seal",
	"fit",
	"cup",
	"cups",
	"spinfit",
	"spinfits",
	"velour",
	"leather",
	"suede",
	"pleather",
	"protein",
	"hybrid",
	"alcantara",
	"mesh",
	"damper",
	"dampers",
	"module",
	"grill",
	"grille",
	"silicone",
	"wing",
	"wings",
	"fins",
	"sleeve",
	"spacer",
	"dekoni",
	"azla",
	"sedna",
	"comply",
	"tape",
	"taped",
	"filterless",
	"micropore",
	"ring",
	"universal",
	"mod",
	"modded",
	"modified",
];
/// Four-digit numbers in this range read as a year, like "2021".
const YEARS: std::ops::RangeInclusive<u32> = 1980..=2100;

fn words(text: &str) -> Vec<String> {
	text.to_lowercase()
		.split(|character: char| character.is_whitespace() || ",/()[]:;+&".contains(character))
		.filter(|word| !word.is_empty())
		.map(|word| word.trim_matches(|character: char| "-.'\"".contains(character)).to_string())
		.filter(|word| !word.is_empty())
		.collect()
}

/// Switch positions written as a code: "UUDD", "0110", "on-off-on".
fn is_switch_code(text: &str) -> bool {
	let compact: String = text.chars().filter(|character| !character.is_whitespace()).collect::<String>().to_lowercase();
	let positions = compact.split(['-', '/']).filter(|part| !part.is_empty()).collect::<Vec<_>>();
	let all_on_off = positions.len() >= 2 && positions.iter().all(|part| matches!(*part, "on" | "off" | "up" | "down"));
	// Banks of switches can be split by "-" or "/", as in "0000-0100".
	let switches: String = positions.concat();
	let letters = !switches.is_empty() && switches.chars().all(|character| matches!(character, 'u' | 'd'));
	let digits = switches.len() >= 2 && switches.chars().all(|character| matches!(character, '0' | '1'));
	all_on_off || letters || digits || (compact.len() <= 2 && matches!(compact.as_str(), "on" | "off"))
}

/// A word that can only be a switch code: "ddud", "0011", "sw-010" or "s1".
fn is_switch_code_word(word: &str) -> bool {
	let code = word.strip_prefix("sw").map_or(word, |rest| rest.trim_start_matches('-'));
	let switches: String = code.split(['-', '+']).collect();
	let letters = switches.len() >= 3 && switches.chars().all(|character| matches!(character, 'u' | 'd'));
	let digits = switches.len() >= 2 && switches.chars().all(|character| matches!(character, '0' | '1'));
	let numbered = word.len() == 2 && word.starts_with('s') && word.as_bytes()[1].is_ascii_digit();
	letters || digits || numbered
}

/// A switch's state, or states run together, as in "on" or "off+on". After the mode words,
/// since "ANC on" is a mode.
fn is_state_word(word: &str) -> bool {
	word.split(['-', '+']).all(|part| matches!(part, "on" | "off" | "up" | "down" | "all"))
}

fn has_word(words: &[String], list: &[&str]) -> bool {
	words.iter().any(|word| list.contains(&word.as_str()))
}

pub fn classify(text: &str) -> VariantKind {
	let words = words(text);
	let is_year = |word: &String| word.len() == 4 && word.parse().is_ok_and(|year: u32| YEARS.contains(&year));
	let is_impedance = |word: &String| word.ends_with("ohm") || word.ends_with("ohms") || word.ends_with('\u{3a9}');
	let is_version = has_word(&words, VERSION_WORDS) || words.iter().any(is_year) || words.iter().any(|word| word.ends_with("gen"));
	// "custom pads" are pads, not a custom build.
	if is_version && !has_word(&words, FIT_WORDS) {
		VariantKind::Version
	} else if has_word(&words, IMPEDANCE_WORDS) || words.iter().any(is_impedance) {
		VariantKind::Impedance
	} else if words.iter().any(|word| is_switch_code_word(word)) {
		VariantKind::Switches
	} else if has_word(&words, MODE_WORDS) {
		VariantKind::Mode
	} else if is_switch_code(text) || has_word(&words, SWITCH_WORDS) || words.iter().any(|word| is_state_word(word)) {
		VariantKind::Switches
	} else if has_word(&words, FIT_WORDS) {
		VariantKind::Fit
	} else {
		VariantKind::Other
	}
}

/// Sets each product's variant kind and, for a variation, the product that stands for its
/// family: the plain one when the family has it, otherwise its most measured variation. A
/// version stands for itself. `measurement_counts` is per product.
pub fn link(products: &mut [Product], measurement_counts: &[usize]) {
	for product in products.iter_mut() {
		product.variant_kind = (!product.variant.is_empty()).then(|| classify(&product.variant));
	}
	let family_count = products.iter().map(|product| product.family as usize + 1).max().unwrap_or(0);
	let mut stands_for: Vec<Option<usize>> = vec![None; family_count];
	let rank = |product: usize| (products[product].variant.is_empty(), measurement_counts[product], std::cmp::Reverse(product));
	for (index, product) in products.iter().enumerate() {
		if product.variant_kind == Some(VariantKind::Version) {
			continue;
		}
		let best = &mut stands_for[product.family as usize];
		if best.is_none_or(|best| rank(index) > rank(best)) {
			*best = Some(index);
		}
	}
	for (index, product) in products.iter_mut().enumerate() {
		let head = stands_for[product.family as usize];
		product.variant_of =
			head.filter(|&head| head != index && product.variant_kind != Some(VariantKind::Version)).map(|head| head as u32);
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::catalog::Category;

	#[test]
	fn variant_texts_get_their_kind() {
		for (text, kind) in [
			("ANC on", VariantKind::Mode),
			("Impedance: 15 Ohms", VariantKind::Impedance),
			("30 Ohm", VariantKind::Impedance),
			("UUDD", VariantKind::Switches),
			("ALL ON, 500 MESH", VariantKind::Switches),
			("2 ON", VariantKind::Switches),
			("S1 S2 S3 On", VariantKind::Switches),
			("SW-001, Transparency", VariantKind::Switches),
			("DDDU, FINAL E", VariantKind::Switches),
			("0000, deep insert, same below", VariantKind::Switches),
			("OFF+ON", VariantKind::Switches),
			("No Switch", VariantKind::Switches),
			("ANC ON", VariantKind::Mode),
			("0000-0100", VariantKind::Switches),
			("DDDD UDDD", VariantKind::Switches),
			("on-off-off-off", VariantKind::Switches),
			("Max bass", VariantKind::Switches),
			("insert: deep", VariantKind::Fit),
			("with Dekoni Elite Velour pads", VariantKind::Fit),
			("f.Black Foam", VariantKind::Fit),
			("2nd Gen", VariantKind::Version),
			("2021", VariantKind::Version),
			("with JZ custom pads", VariantKind::Fit),
			("020 setting", VariantKind::Switches),
			("Classical", VariantKind::Mode),
			("Roseselsa", VariantKind::Other),
		] {
			assert_eq!(classify(text), kind, "{text}");
		}
	}

	#[test]
	fn the_plain_product_stands_for_its_family() {
		let product = |variant: &str, family: u32| Product {
			brand: 0,
			model: "Life Q30".into(),
			variant: variant.into(),
			variant_kind: None,
			variant_of: None,
			family,
			category: Category::Headphones,
			spread: None,
		};
		let mut products = vec![
			product("ANC on", 0),
			product("", 0),
			product("ANC off", 0),
			product("2nd Gen", 0),
			product("foam", 1),
			product("pads", 1),
		];
		link(&mut products, &[3, 1, 2, 1, 1, 4]);
		let heads: Vec<Option<u32>> = products.iter().map(|product| product.variant_of).collect();
		assert_eq!(heads, [Some(1), None, Some(1), None, Some(5), None]);
	}
}

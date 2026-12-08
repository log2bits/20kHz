//! Lines up the many ways sites write one brand and one model. "HEDD", "HEDD Audio" and
//! "HEDDphone" are one brand, and "D1" and "HEDDphone D1" are one model. Each rule needs
//! evidence from the names themselves, since a plain prefix match would put "Audio Technica"
//! under "Audio".

use std::collections::{BTreeMap, BTreeSet};

use crate::naming::{compact, ParsedName};

/// Words a company adds after its name, which sites keep or drop.
const COMPANY_WORDS: &[&str] = &[
	"audio",
	"acoustic",
	"acoustics",
	"accoustic",
	"accoustics",
	"lab",
	"labs",
	"technology",
	"technologies",
	"electronics",
	"inc",
	"ltd",
	"gaming",
];
/// Leading words that never make a line, since "New Hana" is another product than "Hana".
const NOT_LINE_WORDS: &[&str] = &["new", "old", "the", "original"];
/// A brand key shorter than this is never cut down further, so "Audio" stays a brand.
const MIN_BRAND_KEY: usize = 3;
/// A line name is at least this long, so a plural "s" isn't one.
const MIN_LINE_KEY: usize = 3;
/// How many of a brand's models must start with a line name before another brand made of
/// that line name folds into it.
const MIN_LINE_MODELS: usize = 2;
/// How many models must appear both with and without a leading line word before the word
/// counts as one a site may drop. A line word that holds the brand, like "HEDDphone", needs
/// fewer, since it can't be anything else.
const MIN_LINE_PAIRS: usize = 2;
const MIN_BRAND_LINE_PAIRS: usize = 1;

/// A brand's key without the company words at its end.
pub fn brand_core(brand: &str) -> String {
	let mut words: Vec<String> = brand.split_whitespace().map(compact).filter(|word| !word.is_empty()).collect();
	while words.len() > 1 && COMPANY_WORDS.contains(&words[words.len() - 1].as_str()) {
		let shorter: String = words[..words.len() - 1].concat();
		if shorter.len() < MIN_BRAND_KEY {
			break;
		}
		words.pop();
	}
	words.concat()
}

/// What `resolve` changed, for the pack's report.
pub struct Changes {
	/// Each brand spelling the names were moved off, and the one they went to.
	pub brands: Vec<(String, String)>,
	/// Each line word put back in front of models that dropped it, with its brand and how many
	/// models got it.
	pub line_words: Vec<(String, String, usize)>,
}

/// Every rule in turn. Names whose model only repeats the brand are left with an empty model,
/// which `ParsedName::is_too_short` then drops.
pub fn resolve(names: &mut [ParsedName]) -> Changes {
	let before: Vec<String> = names.iter().map(|name| name.brand.clone()).collect();
	merge_company_words(names);
	fold_line_brands(names);
	strip_brand_from_models(names);
	let line_words = add_dropped_line_words(names);
	let brands: std::collections::BTreeSet<(String, String)> = before
		.into_iter()
		.zip(names.iter())
		.filter(|(was, name)| *was != name.brand)
		.map(|(was, name)| (was, name.brand.clone()))
		.collect();
	Changes { brands: brands.into_iter().collect(), line_words }
}

/// "Beats Beats Studio" and "Simgot Audio EA500" repeat the brand or its company words in front
/// of the model. "Hedd hedd" names no model at all, and is left empty.
fn strip_brand_from_models(names: &mut [ParsedName]) {
	for name in names.iter_mut() {
		let brand = brand_core(&name.brand);
		let words: Vec<&str> = name.model.split_whitespace().collect();
		let mut start = 0;
		loop {
			let repeated = (start + 1..=words.len()).find(|&end| compact(&words[start..end].concat()) == brand);
			if let Some(end) = repeated {
				start = end;
			} else if words.get(start).is_some_and(|word| COMPANY_WORDS.contains(&compact(word).as_str())) {
				start += 1;
			} else {
				break;
			}
		}
		name.model = words[start..].join(" ");
	}
}

/// "HEDD" and "HEDD Audio" become one brand, written the way most names write it.
fn merge_company_words(names: &mut [ParsedName]) {
	let mut spellings: BTreeMap<String, BTreeMap<String, usize>> = BTreeMap::new();
	for name in names.iter() {
		*spellings.entry(brand_core(&name.brand)).or_default().entry(name.brand.clone()).or_default() += 1;
	}
	let written: BTreeMap<String, String> = spellings.into_iter().map(|(core, counts)| (core, most_used(counts))).collect();
	for name in names.iter_mut() {
		name.brand = written[&brand_core(&name.brand)].clone();
	}
}

/// The spelling with the most uses, the longest of those on a tie. A spelling in capitals
/// only wins when every spelling is, since some sites write every name that way.
fn most_used(counts: BTreeMap<String, usize>) -> String {
	let all_capitals = |spelling: &str| !spelling.chars().any(|character| character.is_lowercase());
	counts
		.into_iter()
		.max_by(|(a, a_count), (b, b_count)| {
			(!all_capitals(a)).cmp(&!all_capitals(b)).then(a_count.cmp(b_count)).then(a.len().cmp(&b.len())).then(b.cmp(a))
		})
		.map(|(spelling, _)| spelling)
		.unwrap_or_default()
}

/// A brand that is another brand plus one of its lines, like "HEDDphone" or "7Hz Salnotes",
/// folds into that brand with the line put back in front of the model. Only when the other
/// brand has models starting with that line already. When all of them do, the other brand is
/// the longer one cut short, as in "Head Amame", and it folds the other way.
fn fold_line_brands(names: &mut [ParsedName]) {
	let brand_cores: BTreeSet<String> = names.iter().map(|name| brand_core(&name.brand)).collect();
	let mut models_of: BTreeMap<String, Vec<String>> = BTreeMap::new();
	for name in names.iter() {
		models_of.entry(brand_core(&name.brand)).or_default().push(name.model_key());
	}
	// Longer brand to the shorter it folds into, with the line, and shorter brand to the
	// longer it's cut from, with the cut off words.
	let mut into_shorter: BTreeMap<String, (String, String)> = BTreeMap::new();
	let mut into_longer: BTreeMap<String, (String, String)> = BTreeMap::new();
	for longer in &brand_cores {
		for shorter in brand_cores.iter().filter(|shorter| shorter.len() >= MIN_BRAND_KEY && longer.len() > shorter.len()) {
			let Some(rest) = longer.strip_prefix(shorter.as_str()) else { continue };
			let starts_with =
				|line: &str| models_of[shorter].iter().filter(|model| model.starts_with(line) && model.len() > line.len()).count();
			// The line as the other brand's models write it: the extra words, or the whole
			// brand when it's one word like "HEDDphone".
			let Some(line) =
				[rest, longer.as_str()].into_iter().find(|line| line.len() >= MIN_LINE_KEY && starts_with(line) >= MIN_LINE_MODELS)
			else {
				continue;
			};
			if line == rest && starts_with(line) == models_of[shorter].len() {
				into_longer.insert(shorter.clone(), (longer.clone(), line.to_string()));
			} else if into_shorter.get(longer).is_none_or(|(kept, _)| kept.len() < shorter.len()) {
				into_shorter.insert(longer.clone(), (shorter.clone(), line.to_string()));
			}
		}
	}
	let written: BTreeMap<String, String> = names.iter().map(|name| (brand_core(&name.brand), name.brand.clone())).collect();
	for name in names.iter_mut() {
		let core = brand_core(&name.brand);
		if let Some((into, line)) = into_longer.get(&core) {
			name.model = without_line(&name.model, line);
			name.brand = written[into].clone();
		} else if let Some((into, line)) = into_shorter.get(&core) {
			if !compact(&name.model).starts_with(line.as_str()) {
				let line_words = line_as_written(&name.brand, line);
				name.model = format!("{line_words} {}", name.model).trim().to_string();
			}
			name.brand = written[into].clone();
		}
	}
}

/// `model` without the leading words that spell `line`, or as it was when they don't.
fn without_line(model: &str, line: &str) -> String {
	let words: Vec<&str> = model.split_whitespace().collect();
	(1..words.len())
		.find(|&count| compact(&words[..count].concat()) == line)
		.map_or_else(|| model.to_string(), |count| words[count..].join(" "))
}

/// The words of `brand` that spell `line`, as the brand writes them: "Salnotes" from
/// "7Hz Salnotes", or the whole brand when the line is all of it.
fn line_as_written(brand: &str, line: &str) -> String {
	let words: Vec<&str> = brand.split_whitespace().collect();
	(0..words.len())
		.find(|&start| compact(&words[start..].concat()) == line)
		.map_or_else(|| brand.to_string(), |start| words[start..].join(" "))
}

/// Within a brand, "D1" becomes "HEDDphone D1" when "HEDDphone D1" is written too and the
/// brand has enough such pairs that the line word is one sites drop.
fn add_dropped_line_words(names: &mut [ParsedName]) -> Vec<(String, String, usize)> {
	let models: BTreeSet<(String, String)> = names.iter().map(|name| (brand_core(&name.brand), name.model_key())).collect();
	// Per brand and line word, the models written both with and without it.
	let mut pairs: BTreeMap<(String, String), BTreeSet<String>> = BTreeMap::new();
	let mut line_written: BTreeMap<(String, String), String> = BTreeMap::new();
	for name in names.iter() {
		let words: Vec<&str> = name.model.split_whitespace().collect();
		if words.len() < 2 {
			continue;
		}
		let brand = brand_core(&name.brand);
		let (line, rest) = (compact(words[0]), compact(&words[1..].concat()));
		if NOT_LINE_WORDS.contains(&line.as_str()) {
			continue;
		}
		if models.contains(&(brand.clone(), rest.clone())) {
			pairs.entry((brand.clone(), line.clone())).or_default().insert(rest);
			line_written.entry((brand, line)).or_insert_with(|| words[0].to_string());
		}
	}
	let mut renames: BTreeMap<(String, String), String> = BTreeMap::new();
	let mut used: Vec<(String, String, usize)> = Vec::new();
	for ((brand, line), rests) in &pairs {
		let needed = if line.contains(brand.as_str()) { MIN_BRAND_LINE_PAIRS } else { MIN_LINE_PAIRS };
		if rests.len() < needed {
			continue;
		}
		used.push((brand.clone(), line_written[&(brand.clone(), line.clone())].clone(), rests.len()));
		for rest in rests {
			renames.entry((brand.clone(), rest.clone())).or_insert_with(|| line_written[&(brand.clone(), line.clone())].clone());
		}
	}
	for name in names.iter_mut() {
		if let Some(line) = renames.get(&(brand_core(&name.brand), name.model_key())) {
			name.model = format!("{line} {}", name.model);
		}
	}
	used.sort();
	used
}

#[cfg(test)]
mod tests {
	use super::*;

	fn name(brand: &str, model: &str) -> ParsedName {
		ParsedName {
			brand: brand.into(),
			model: model.into(),
			variant: String::new(),
			sample: String::new(),
			sample_suffix: None,
			kind_tag: None,
		}
	}

	fn resolved(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
		let mut names: Vec<ParsedName> = pairs.iter().map(|(brand, model)| name(brand, model)).collect();
		resolve(&mut names);
		names.into_iter().map(|name| (name.brand, name.model)).collect()
	}

	#[test]
	fn hedd_becomes_one_brand_with_one_name_per_model() {
		let names = resolved(&[
			("HEDD Audio", "HEDDphone D1"),
			("HEDD Audio", "HEDDphone TWO"),
			("HEDD AUDIO", "D1"),
			("HEDD AUDIO", "HEDDphone TWO GT"),
			("HEDD AUDIO", "HEDDphone TWO GT"),
			("HEDD", "D1"),
			("HEDD", "HEDDphone Two GT"),
			("HEDDphone", "D1"),
			("HEDDphone", "TWO"),
			("Hedd", "hedd"),
			("HEDD", "HEDD Audio HEDDphone ONE"),
			("HEDDphone", "HEDDphone TWO GT"),
		]);
		let brands: BTreeSet<&str> = names.iter().map(|(brand, _)| brand.as_str()).collect();
		assert_eq!(brands, BTreeSet::from(["HEDD Audio"]), "{names:?}");
		let model_keys: BTreeSet<String> = names.iter().map(|(_, model)| compact(model)).collect();
		assert!(model_keys.contains("heddphoned1") && !model_keys.contains("d1"), "{model_keys:?}");
		assert!(!model_keys.iter().any(|key| key.starts_with("heddphoneheddphone")), "{model_keys:?}");
		assert!(names.iter().any(|(_, model)| model.is_empty()), "the brand-only name has no model left");
	}

	#[test]
	fn a_shorter_brand_needs_models_from_the_line_to_take_it_in() {
		let names = resolved(&[("Audio", "Cube"), ("Audio Technica", "ATH-M50x"), ("Audio Technica", "ATH-R70x")]);
		assert!(names.iter().filter(|(brand, _)| brand == "Audio Technica").count() == 2, "{names:?}");
		let names = resolved(&[("7Hz", "Salnotes Zero"), ("7Hz", "Salnotes Dioko"), ("7Hz", "Timeless"), ("7Hz Salnotes", "Zero 2")]);
		assert!(names.iter().all(|(brand, _)| brand == "7Hz"), "{names:?}");
		assert_eq!(names[3].1, "Salnotes Zero 2");
		let names = resolved(&[("Head", "Amame Yuzu"), ("Head", "Amame Kabosu"), ("Headamame", "Sudachi")]);
		assert!(names.iter().all(|(brand, _)| brand == "Headamame"), "{names:?}");
		assert_eq!(names[0].1, "Yuzu");
	}

	#[test]
	fn a_repeated_brand_comes_off_the_model_and_new_is_no_line() {
		let names = resolved(&[("Beats", "Beats Studio Pro"), ("Beats", "Studio Pro"), ("Tanchjim", "New Hana"), ("Tanchjim", "Hana")]);
		assert_eq!(names[0].1, "Studio Pro");
		assert_eq!(names[3].1, "Hana");
	}

	#[test]
	fn company_words_come_off_only_down_to_a_real_name() {
		assert_eq!(brand_core("Elysian Acoustic Labs"), "elysian");
		assert_eq!(brand_core("Final Audio"), "final");
		assert_eq!(brand_core("Audio"), "audio");
		assert_eq!(brand_core("ETA Audio"), "eta");
	}
}

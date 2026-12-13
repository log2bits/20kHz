//! Turns a source's free-form name into brand, model, variant and sample, with keys that
//! line up across sources. "MOONDROP BLESSING2:DUSK S2" and "Moondrop Blessing 2 Dusk" both
//! become brand `moondrop`, model `blessing2dusk`, and the first is sample 2.

use std::collections::{BTreeMap, BTreeSet};

use eq_db::catalog::Category;

/// Lowercase ASCII letters and digits only, with accents folded, so "Volür" and "Volur"
/// match. Two names with the same key are the same name.
pub fn compact(text: &str) -> String {
	text.chars()
		.map(fold_accent)
		.filter(|character| character.is_ascii_alphanumeric())
		.map(|character| character.to_ascii_lowercase())
		.collect()
}

fn fold_accent(character: char) -> char {
	match character {
		'\u{e0}'..='\u{e5}' | '\u{c0}'..='\u{c5}' => 'a',
		'\u{e8}'..='\u{eb}' | '\u{c8}'..='\u{cb}' => 'e',
		'\u{ec}'..='\u{ef}' | '\u{cc}'..='\u{cf}' => 'i',
		'\u{f2}'..='\u{f6}' | '\u{f8}' | '\u{d2}'..='\u{d6}' | '\u{d8}' => 'o',
		'\u{f9}'..='\u{fc}' | '\u{d9}'..='\u{dc}' => 'u',
		'\u{f1}' | '\u{d1}' => 'n',
		'\u{e7}' | '\u{c7}' => 'c',
		other => other,
	}
}

/// An "&" after a brand either names a collaboration, as in "Shozy & Neo BG", or joins a
/// longer brand, as in "Allen & Heath". `resolve_collaborations` tells which.
fn is_ampersand(word: &str) -> bool {
	word == "&"
}

/// "Truthear x Crinacle", also written with a multiplication sign.
fn is_collaboration_mark(word: &str) -> bool {
	word.eq_ignore_ascii_case("x") || word == "\u{d7}"
}

/// Bracketed words some sites put around a name, like "[IEMs]", to file one model apart from
/// the rest of the site. Earbuds and true wireless buds count as in-ears.
const IN_EAR_TAGS: &[&str] = &["iem", "iems", "inear", "inears", "earbud", "earbuds", "tws"];
const HEADPHONE_TAGS: &[&str] = &["headphone", "headphones", "overear", "onear"];

/// The kind a bracketed tag names, compared without case or punctuation.
fn kind_tag(text: &str) -> Option<Category> {
	let key = compact(text);
	if IN_EAR_TAGS.contains(&key.as_str()) {
		Some(Category::Iem)
	} else if HEADPHONE_TAGS.contains(&key.as_str()) {
		Some(Category::Headphones)
	} else {
		None
	}
}

/// "InEar" is also a brand, as in "InEar ProPhile 8", so it only counts as a tag in brackets.
const BRAND_LIKE_TAGS: &[&str] = &["inear", "inears"];

/// A kind tag some sites put in front of a name with no brackets, like "Earbuds Fiio FF3" or
/// "EARBUDS - BGVP DX6", taken off along with a dash after it. Left alone when nothing follows.
fn without_leading_tag(head: &str) -> (Option<Category>, String) {
	let mut words = head.split_whitespace();
	let Some(kind) = words.next().filter(|word| !BRAND_LIKE_TAGS.contains(&compact(word).as_str())).and_then(kind_tag) else {
		return (None, head.to_string());
	};
	let rest: Vec<&str> = words.skip_while(|word| word.chars().all(|character| !character.is_alphanumeric())).collect();
	if rest.is_empty() {
		return (None, head.to_string());
	}
	(Some(kind), rest.join(" "))
}

const MIN_NAME_CHARACTERS: usize = 3;

/// Spelled numbers, one first.
const NUMBER_WORDS: [&str; 10] = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/// Variant words that mean the default, so they don't make a product of their own.
const STOCK_VARIANTS: &[&str] = &["stock", "default", "standard", "original", "retail", "stockpads", "stocktips", "stockpad"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedName {
	pub brand: String,
	pub model: String,
	pub variant: String,
	pub sample: String,
	/// A last word like "S2" that may be a sample number or part of the model. Kept in the
	/// model unless the model without it also turns up, which `resolve_sample_suffixes` checks.
	pub sample_suffix: Option<String>,
	/// The kind a tag in the name files it as, which beats the site's own filing.
	pub kind_tag: Option<Category>,
}

impl ParsedName {
	pub fn brand_key(&self) -> String {
		compact(&self.brand)
	}

	/// Number words count as their digits, so "HEDDphone Two" and "Heddphone 2" match.
	pub fn model_key(&self) -> String {
		self.model
			.split_whitespace()
			.map(|word| {
				let key = compact(word);
				NUMBER_WORDS.iter().position(|number| *number == key).map_or(key, |value| (value + 1).to_string())
			})
			.collect()
	}

	pub fn variant_key(&self) -> String {
		compact(&self.variant)
	}

	/// Too little of a name to tell what it is, like the "M" a site cut short, or a brand with
	/// no letters a key keeps, like one written in Chinese.
	pub fn is_too_short(&self) -> bool {
		self.brand_key().len() + self.model_key().len() < MIN_NAME_CHARACTERS || self.model_key().is_empty() || self.brand_key().is_empty()
	}
}

/// Brand names known from every source, as keys, so "KIWI EARS QUARTET" finds "Kiwi Ears".
pub struct Brands {
	keys: BTreeSet<String>,
}

const LONGEST_BRAND_WORDS: usize = 3;

impl Brands {
	/// A collaboration like "Truthear x Crinacle" isn't a brand of its own. Leaving it out
	/// keeps "Truthear" the brand and puts the collaborator in the model, where
	/// `resolve_collaborations` takes it off.
	pub fn new<'a>(names: impl IntoIterator<Item = &'a str>) -> Brands {
		let is_collaboration = |name: &str| name.split_whitespace().any(is_collaboration_mark);
		Brands {
			keys: names
				.into_iter()
				.filter(|name| !is_collaboration(name))
				.filter(|name| kind_tag(name).is_none())
				.map(compact)
				.filter(|key| !key.is_empty())
				.collect(),
		}
	}

	/// How many leading words of `words` make the longest known brand. Falls back to one. A
	/// brand never ends on "&", so "Allen & Heath" isn't the brand "Allen &".
	fn brand_words(&self, words: &[&str]) -> usize {
		(1..=LONGEST_BRAND_WORDS.min(words.len().saturating_sub(1)))
			.rev()
			.find(|&count| self.keys.contains(&compact(&words[..count].concat())) && !is_ampersand(words[count - 1]))
			.unwrap_or(1)
	}
}

/// `name` is the full name with the brand in front. `extra` is a separate variant field, as
/// peqDB keeps one, which often repeats the model.
pub fn parse(name: &str, extra: &str, brands: &Brands) -> ParsedName {
	// Some sites mark fakes and mods with a leading "*".
	let name = name.trim_start_matches(|character: char| !character.is_alphanumeric() && character != '(' && character != '[');
	let (head, mut parts) = split_parentheses(name);
	let (leading_kind, head) = without_leading_tag(&head);
	let tagged_kind = leading_kind.or_else(|| parts.iter().find_map(|part| kind_tag(part)));
	parts.retain(|part| kind_tag(part).is_none());
	let words: Vec<&str> = head.split_whitespace().collect();
	let brand_count = brands.brand_words(&words);
	let brand = words[..brand_count.min(words.len())].join(" ");
	let mut model_words: Vec<String> = words[brand_count.min(words.len())..].iter().map(|word| word.to_string()).collect();

	if let Some(at) = model_words.iter().position(|word| word.eq_ignore_ascii_case("w/")) {
		parts.push(model_words.split_off(at).join(" "));
	}
	let (sample_in_model, rest) = take_sample(&model_words.join(" "), SampleWords::Spelled);
	if sample_in_model.is_some() {
		model_words = rest.split_whitespace().map(str::to_string).collect();
	}
	// Tuning switch codes at the model's end, like "Krila DDUD" or "AS24 DDDD UDDD", are
	// settings of the model, not models of their own. A model that's only a code, like Tin
	// HiFi's "DUDU", keeps it.
	let mut switch_codes = Vec::new();
	while model_words.len() > 1 && model_words.last().is_some_and(|word| is_switch_code_word(word)) {
		switch_codes.insert(0, model_words.pop().unwrap_or_default());
	}
	if !switch_codes.is_empty() {
		parts.insert(0, switch_codes.join(" "));
	}
	let mut sample_suffix = None;
	if model_words.len() > 1 && model_words.last().is_some_and(|word| is_sample_word(word)) {
		sample_suffix = model_words.pop();
	}
	let mut model = clean_model(&model_words.join(" "));
	if let Some(at) = parts.iter().position(|part| is_bracketed_generation(part)) {
		model = format!("{model} ({})", parts.remove(at));
	}

	let name_key = compact(&format!("{brand}{model}"));
	let (extra_head, extra_parts) = split_parentheses(extra);
	let leftover: Vec<&str> = extra_head.split_whitespace().filter(|word| !repeats_name(word, &name_key)).collect();
	if !leftover.is_empty() {
		parts.push(leftover.join(" "));
	}
	parts.extend(extra_parts);

	let mut sample = sample_in_model.unwrap_or_default();
	let mut variants = Vec::new();
	for part in parts {
		let (found, rest) = take_sample(&part, SampleWords::SpelledOrShort);
		if let Some(found) = found {
			sample = found;
		}
		let rest = rest.trim_matches(|character: char| character.is_whitespace() || "-:,;".contains(character)).to_string();
		if !rest.is_empty() && !STOCK_VARIANTS.contains(&compact(&rest).as_str()) && !variants.contains(&rest) {
			variants.push(rest);
		}
	}
	ParsedName { brand, model, variant: variants.join(", "), sample, sample_suffix, kind_tag: tagged_kind }
}

/// Fewest switches a code names, so a word like "UD" stays a model.
const MIN_SWITCH_CODE: usize = 3;
/// Most switches a code names.
const MAX_SWITCH_CODE: usize = 8;

/// A word like "DDUD": each capital U or D is one switch, up or down.
fn is_switch_code_word(word: &str) -> bool {
	(MIN_SWITCH_CODE..=MAX_SWITCH_CODE).contains(&word.len()) && word.chars().all(|character| matches!(character, 'U' | 'D'))
}

/// Moves a last word like "S2" out of the model when the same site also has the model
/// without it, or with another S number, as a measurer with two units does. Otherwise it
/// stays, since "Dunu Titan S2" and "Moondrop S8" are models. `sites` names each name's site.
pub fn resolve_sample_suffixes(names: &mut [ParsedName], sites: &[&str]) {
	let mut plain: BTreeSet<(&str, String, String)> = BTreeSet::new();
	let mut numbered: BTreeMap<(&str, String, String), usize> = BTreeMap::new();
	for (name, site) in names.iter().zip(sites) {
		let key = (*site, name.brand_key(), name.model_key());
		if name.sample_suffix.is_none() {
			plain.insert(key);
		} else {
			*numbered.entry(key).or_default() += 1;
		}
	}
	for (name, site) in names.iter_mut().zip(sites) {
		let Some(suffix) = name.sample_suffix.take() else { continue };
		let key = (*site, name.brand_key(), name.model_key());
		let is_sample = plain.contains(&key) || numbered.get(&key).is_some_and(|&count| count > 1);
		if is_sample && name.sample.is_empty() {
			name.sample = format!("sample {}", suffix[1..].trim_start_matches('0'));
		} else {
			name.model = format!("{} {suffix}", name.model);
		}
	}
}

/// Fewest switches a code of 1s and 0s names. Shorter ones read as model numbers, like "100".
const MIN_BINARY_SWITCH_CODE: usize = 4;

/// The model's last word, when it's all 1s and 0s, as switch codes like "0011" are.
fn binary_switch_code(model: &str) -> Option<(&str, &str)> {
	let (base, last) = model.rsplit_once(' ')?;
	let fits =
		(MIN_BINARY_SWITCH_CODE..=MAX_SWITCH_CODE).contains(&last.len()) && last.chars().all(|character| matches!(character, '0' | '1'));
	fits.then_some((base, last))
}

/// Switch codes of 1s and 0s at the model's end, like "Krila 0011", are variants when the brand
/// has the model with another code of that length too, as a set of switch settings does. A
/// lone one, like "1000" or "1100", could be the model's number, so it stays.
pub fn resolve_binary_switch_codes(names: &mut [ParsedName]) {
	let mut codes: BTreeMap<(String, String, usize), BTreeSet<String>> = BTreeMap::new();
	for name in names.iter() {
		if let Some((base, code)) = binary_switch_code(&name.model) {
			codes.entry((name.brand_key(), compact(base), code.len())).or_default().insert(code.to_string());
		}
	}
	for name in names.iter_mut() {
		let Some((base, code)) = binary_switch_code(&name.model) else { continue };
		if codes.get(&(name.brand_key(), compact(base), code.len())).is_none_or(|set| set.len() <= 1) {
			continue;
		}
		let (base, code) = (base.to_string(), code.to_string());
		name.variant = if name.variant.is_empty() { code } else { format!("{code}, {}", name.variant) };
		name.model = base;
	}
}

/// A lone digit in brackets names a generation, as in "Nothing Ear (3)", so it stays in the
/// model. Switch settings take two digits, as in "(02)", and stay variants.
fn is_bracketed_generation(part: &str) -> bool {
	part.len() == 1 && part.chars().all(|character| character.is_ascii_digit())
}

/// A one-word bracket, as in "Nothing Ear (a)" or "Nothing Ear (open)", is a model of its own
/// like the numbered ones when the brand has the model with a bracketed digit too. Otherwise it
/// stays a variant, like the filter letters in "QDC 8PRO (H)".
pub fn resolve_bracketed_words(names: &mut [ParsedName]) {
	let numbered: BTreeSet<(String, String)> = names
		.iter()
		.filter_map(|name| {
			let (base, last) = name.model.rsplit_once(' ')?;
			let digit = last.strip_prefix('(')?.strip_suffix(')')?;
			is_bracketed_generation(digit).then(|| (name.brand_key(), compact(base)))
		})
		.collect();
	for name in names.iter_mut() {
		let (first, rest) = name.variant.split_once(", ").unwrap_or((&name.variant, ""));
		let is_word = !first.is_empty() && first.chars().all(|character| character.is_ascii_alphabetic());
		if is_word && numbered.contains(&(name.brand_key(), compact(&name.model))) {
			let (word, rest) = (first.to_string(), rest.to_string());
			name.model = format!("{} ({word})", name.model);
			name.variant = rest;
		}
	}
}

/// The most words a collaborator's name takes, as in "x Hangout Audio".
const LONGEST_COLLABORATOR_WORDS: usize = 3;

/// Takes a collaborator off the front of a model, as in "x Crinacle Zero Red" or
/// "x Z Reviews Defiant", when the brand also has the model without it. Drops a variant that
/// only names the collaboration.
pub fn resolve_collaborations(names: &mut [ParsedName]) {
	let mut collaborators: BTreeSet<String> = BTreeSet::new();
	for name in names.iter() {
		let words: Vec<&str> = name.model.split_whitespace().collect();
		if words.len() > 2 && is_collaboration_mark(words[0]) {
			for length in 1..=LONGEST_COLLABORATOR_WORDS.min(words.len() - 2) {
				collaborators.insert(compact(&words[1..1 + length].concat()));
			}
		}
	}
	// A key leaves out the "&", so a model that starts with one would match itself.
	let starts_with_ampersand = |name: &ParsedName| name.model.split_whitespace().next().is_some_and(is_ampersand);
	let models: BTreeSet<(String, String)> =
		names.iter().filter(|name| !starts_with_ampersand(name)).map(|name| (name.brand_key(), name.model_key())).collect();
	for name in names.iter_mut() {
		let words: Vec<&str> = name.model.split_whitespace().collect();
		let ampersand = words.first().is_some_and(|word| is_ampersand(word));
		let marked = usize::from(ampersand || words.first().is_some_and(|word| is_collaboration_mark(word)));
		// Shortest collaborator first. With a mark, dropping just the mark comes last, for
		// "x HBB" when the model is "HBB".
		let lengths = (1..=LONGEST_COLLABORATOR_WORDS).chain((marked == 1).then_some(0));
		let candidates = lengths
			.filter(|&length| marked + length < words.len())
			.filter(|&length| length == 0 || marked == 1 || collaborators.contains(&compact(&words[..length].concat())));
		let stripped = candidates
			.map(|length| clean_model(&words[marked + length..].join(" ")))
			.find(|model| models.contains(&(name.brand_key(), compact(model))));
		match stripped {
			Some(model) => name.model = model,
			// No model of the brand matches what follows, so the "&" was part of the brand.
			None if ampersand && words.len() > 2 => {
				name.brand = format!("{} & {}", name.brand, words[1]);
				name.model = clean_model(&words[2..].join(" "));
			}
			None => {}
		}
		let variant_words: Vec<&str> = name.variant.split_whitespace().collect();
		let names_collaboration = match variant_words.as_slice() {
			[x, who] => is_collaboration_mark(x) && collaborators.contains(&compact(who)),
			[who] => collaborators.contains(&compact(who)),
			_ => false,
		};
		if names_collaboration {
			name.variant.clear();
		}
	}
}

/// "S1" through "S99".
fn is_sample_word(word: &str) -> bool {
	let lower = word.to_ascii_lowercase();
	lower.len() >= 2 && lower.len() <= 3 && lower.starts_with('s') && lower[1..].chars().all(|character| character.is_ascii_digit())
}

/// A word of the variant field that only repeats the brand or model.
fn repeats_name(word: &str, name_key: &str) -> bool {
	let key = compact(word);
	key.is_empty() || name_key.contains(&key)
}

/// "Blessing2:Dusk" reads the same as "Blessing 2 Dusk". Collapses punctuation runs.
fn clean_model(model: &str) -> String {
	model.split_whitespace().collect::<Vec<_>>().join(" ").trim_matches(|character: char| "-:,;/".contains(character)).trim().to_string()
}

/// The text outside brackets, and each bracketed piece.
fn split_parentheses(text: &str) -> (String, Vec<String>) {
	let mut head = String::new();
	let mut parts = Vec::new();
	let mut depth = 0;
	let mut current = String::new();
	for character in text.chars() {
		match character {
			'(' | '[' => {
				if depth > 0 {
					current.push(character);
				}
				depth += 1;
			}
			')' | ']' if depth > 0 => {
				depth -= 1;
				if depth == 0 {
					parts.push(std::mem::take(&mut current).trim().to_string());
				} else {
					current.push(character);
				}
			}
			_ if depth > 0 => current.push(character),
			_ => head.push(character),
		}
	}
	if !current.trim().is_empty() {
		parts.push(current.trim().to_string());
	}
	(head.trim().to_string(), parts.into_iter().filter(|part| !part.is_empty()).collect())
}

#[derive(PartialEq)]
enum SampleWords {
	/// Only "sample 2" or "unit 2". In a model, "S8" is as likely a name.
	Spelled,
	/// Also a lone "S2", as in a bracketed "(S2)".
	SpelledOrShort,
}

/// Finds "sample 2", "unit 3" or a lone "S2". Returns it as "sample N" and what's left.
fn take_sample(part: &str, accepted: SampleWords) -> (Option<String>, String) {
	let words: Vec<&str> = part.split_whitespace().collect();
	for (index, word) in words.iter().enumerate() {
		let lower = word.to_ascii_lowercase();
		let number = if (lower == "sample" || lower == "unit") && index + 1 < words.len() {
			let digits: String =
				words[index + 1].trim_start_matches('#').chars().take_while(|character| character.is_ascii_digit()).collect();
			(!digits.is_empty()).then_some((digits, 2))
		} else if accepted == SampleWords::SpelledOrShort && words.len() == 1 && is_sample_word(word) {
			Some((lower[1..].to_string(), 1))
		} else {
			None
		};
		if let Some((digits, used)) = number {
			let rest: Vec<&str> = words[..index].iter().chain(words[index + used..].iter()).copied().collect();
			return (Some(format!("sample {}", digits.trim_start_matches('0'))), rest.join(" "));
		}
	}
	(None, part.to_string())
}

#[cfg(test)]
mod tests {
	use super::*;

	fn brands() -> Brands {
		Brands::new(["Moondrop", "MOONDROP", "Kiwi Ears", "KIWI", "TRUTHEAR", "Sennheiser", "Truthear", "Truthear x Crinacle", "Tin HiFi"])
	}

	fn parsed(name: &str, extra: &str) -> ParsedName {
		let mut names = vec![parse(name, extra, &brands())];
		resolve_sample_suffixes(&mut names, &["site"]);
		names.remove(0)
	}

	#[test]
	fn switch_codes_at_the_end_are_variants() {
		let krila = parsed("Kz KRILA DDUD", "");
		assert_eq!((krila.model.as_str(), krila.variant.as_str()), ("KRILA", "DDUD"));
		let as24 = parsed("Kz AS24 DDDD UDDD", "");
		assert_eq!((as24.model.as_str(), as24.variant.as_str()), ("AS24", "DDDD UDDD"));
		let bracketed = parsed("Kz Zenith DDUD (foam)", "");
		assert_eq!((bracketed.model.as_str(), bracketed.variant.as_str()), ("Zenith", "DDUD, foam"));
		// A model that's only a code, or a code word that isn't one, stays the model.
		assert_eq!(parsed("Tin HiFi DUDU", "").model, "DUDU");
		assert_eq!(parsed("Tin HiFi DUDU USB-C", "").model, "DUDU USB-C");
		assert_eq!(parsed("Kz Dud", "").model, "Dud");
	}

	#[test]
	fn binary_switch_codes_are_variants_when_the_model_has_several() {
		let mut names: Vec<ParsedName> = [
			"Kz Krila 0011",
			"Kz Krila 1111",
			"Kz Krila 0011 (foam)",
			"Kz Krila",
			"Sennheiser HD 1000",
			"Moondrop Aria 1100",
			"Moondrop Aria 0011 0",
		]
		.iter()
		.map(|name| parse(name, "", &brands()))
		.collect();
		resolve_binary_switch_codes(&mut names);
		let split = |index: usize| (names[index].model.as_str(), names[index].variant.as_str());
		assert_eq!(split(0), ("Krila", "0011"));
		assert_eq!(split(1), ("Krila", "1111"));
		assert_eq!(split(2), ("Krila", "0011, foam"));
		assert_eq!(split(3), ("Krila", ""));
		// One code alone could be the model's number.
		assert_eq!(split(4), ("HD 1000", ""));
		assert_eq!(split(5), ("Aria 1100", ""));
	}

	#[test]
	fn a_kind_tag_comes_off_the_name_and_files_its_kind() {
		let tagged = parsed("[IEMs] Valco NL25", "");
		assert_eq!((tagged.brand.as_str(), tagged.model.as_str(), tagged.kind_tag), ("Valco", "NL25", Some(Category::Iem)));
		assert_eq!(parsed("QianYun Qian39 (Earbuds)", "").kind_tag, Some(Category::Iem));
		assert_eq!(parsed("Apple AirPods Pro (TWS)", "").kind_tag, Some(Category::Iem));
		assert_eq!(parsed("Sennheiser HD 600", "").kind_tag, None);
	}

	#[test]
	fn a_kind_tag_in_front_without_brackets_isnt_the_brand() {
		let tagged = parsed("Earbuds Fiio FF3", "");
		assert_eq!((tagged.brand.as_str(), tagged.model.as_str(), tagged.kind_tag), ("Fiio", "FF3", Some(Category::Iem)));
		let dashed = parsed("EARBUDS - BGVP DX6", "");
		assert_eq!((dashed.brand.as_str(), dashed.model.as_str(), dashed.kind_tag), ("BGVP", "DX6", Some(Category::Iem)));
		assert_eq!(parsed("Nokia Earbuds", "").brand, "Nokia");
		assert_eq!(parsed("InEar ProPhile 8", "").brand, "InEar");
	}

	#[test]
	fn a_collaborator_comes_off_when_the_plain_model_exists() {
		let mut names: Vec<ParsedName> = [
			"Truthear x Crinacle Zero Red",
			"Truthear Crinacle Zero:Red",
			"Truthear Zero Red",
			"Moondrop Blessing 2 Dusk (x crinacle)",
			"Moondrop x Crinacle Lan",
			"TRUTHEAR \u{d7} Crinacle ZERO: RED",
		]
		.iter()
		.map(|name| parse(name, "", &brands()))
		.collect();
		resolve_collaborations(&mut names);
		assert_eq!(names[0].model, "Zero Red");
		assert_eq!(names[1].model, "Zero:Red");
		assert_eq!(names[3].variant, "");
		assert_eq!(names[4].model, "x Crinacle Lan");
		assert_eq!(names[5].model_key(), "zerored");
	}

	#[test]
	fn longer_collaborators_and_a_bare_mark() {
		let mut names: Vec<ParsedName> =
			["Juzear x Z Reviews Defiant", "Juzear Defiant", "Juzear Z Reviews Defiant", "QKZ x HBB", "QKZ HBB"]
				.iter()
				.map(|name| parse(name, "", &brands()))
				.collect();
		resolve_collaborations(&mut names);
		assert_eq!(names[0].model, "Defiant");
		assert_eq!(names[2].model, "Defiant");
		assert_eq!(names[3].model, "HBB");
		assert_eq!(compact("Vol\u{fc}r"), "volur");
	}

	#[test]
	fn marks_come_off_and_stubs_are_too_short() {
		assert_eq!(parsed("* 64 Audio A18t (Replica)", "").variant, "Replica");
		assert!(parsed("M", "").is_too_short());
		assert!(parsed("KZ", "").is_too_short());
		assert!(parsed("\u{5fd8}\u{591c} HF16", "").is_too_short());
		assert!(!parsed("Moondrop Aria", "").is_too_short());
	}

	#[test]
	fn an_ampersand_joins_the_brand_unless_the_brand_has_the_rest_as_a_model() {
		let brands = Brands::new(["Allen", "Shozy", "Astell & Kern"]);
		let mut names: Vec<ParsedName> =
			["Allen & Heath XD-53", "Allen Ribbon", "Shozy & Neo BG", "Shozy Neo BG", "Astell & Kern AK ZERO1"]
				.iter()
				.map(|name| parse(name, "", &brands))
				.collect();
		resolve_collaborations(&mut names);
		let brand_and_model = |name: &ParsedName| (name.brand.clone(), name.model.clone());
		assert_eq!(brand_and_model(&names[0]), ("Allen & Heath".into(), "XD-53".into()));
		assert_eq!(brand_and_model(&names[1]), ("Allen".into(), "Ribbon".into()));
		assert_eq!(brand_and_model(&names[2]), ("Shozy".into(), "Neo BG".into()));
		assert_eq!(brand_and_model(&names[4]), ("Astell & Kern".into(), "AK ZERO1".into()));
	}

	#[test]
	fn category_tags_are_dropped() {
		let name = parsed("[IEMs] Moondrop Aria (foam)", "");
		assert_eq!((name.brand.as_str(), name.model.as_str(), name.variant.as_str()), ("Moondrop", "Aria", "foam"));
	}

	#[test]
	fn a_sample_written_into_the_model_comes_out() {
		let name = parsed("Moondrop Dioko Sample 2", "");
		assert_eq!((name.model.as_str(), name.sample.as_str()), ("Dioko", "sample 2"));
	}

	#[test]
	fn spacing_and_punctuation_share_a_key() {
		let first = parsed("MOONDROP BLESSING2:DUSK", "");
		let second = parsed("Moondrop Blessing 2 Dusk", "");
		assert_eq!((first.brand_key(), first.model_key()), (second.brand_key(), second.model_key()));
		assert_eq!(first.model_key(), "blessing2dusk");
	}

	#[test]
	fn the_longest_known_brand_wins() {
		let name = parsed("KIWI EARS QUARTET", "");
		assert_eq!(name.brand, "KIWI EARS");
		assert_eq!(name.model, "QUARTET");
	}

	#[test]
	fn brackets_become_the_variant_and_samples_come_out() {
		let name = parsed("TRUTHEAR X CRINACLE ZERO (sample 2 - deep fit)", "");
		assert_eq!(name.model, "X CRINACLE ZERO");
		assert_eq!(name.sample, "sample 2");
		assert_eq!(name.variant, "deep fit");
	}

	#[test]
	fn a_bracketed_digit_stays_in_the_model_and_two_digits_stay_a_setting() {
		assert_eq!((parsed("Nothing Ear (3)", "").model, parsed("Nothing Ear (3)", "").variant), ("Ear (3)".to_string(), String::new()));
		assert_eq!(parsed("Nothing Ear (3)", "").model_key(), parsed("NOTHING EAR 3", "").model_key());
		let setting = parsed("THIEAUDIO L3 (02)", "");
		assert_eq!((setting.model.as_str(), setting.variant.as_str()), ("L3", "02"));
	}

	#[test]
	fn a_bracketed_word_is_a_model_only_beside_numbered_ones() {
		let mut names = vec![
			parsed("Nothing Ear (2)", ""),
			parsed("Nothing Ear (a)", ""),
			parsed("Nothing Ear (open) (ANC off)", ""),
			parsed("QDC 8PRO (H)", ""),
		];
		resolve_bracketed_words(&mut names);
		let models: Vec<(&str, &str)> = names.iter().map(|name| (name.model.as_str(), name.variant.as_str())).collect();
		assert_eq!(models, [("Ear (2)", ""), ("Ear (a)", ""), ("Ear (open)", "ANC off"), ("8PRO", "H")]);
	}

	#[test]
	fn a_variant_field_drops_words_that_repeat_the_model() {
		let name = parsed("MOONDROP BLESSING2 DUSK", "Moondrop Blessing 2 Dusk (ABP-B tips)");
		assert_eq!(name.variant, "ABP-B tips");
		let name = parsed("TRUTHEAR X CRINACLE ZERO BLUE 2", "Truthear Zero Blue 2 10 Ohm");
		assert_eq!(name.variant, "10 Ohm");
	}

	#[test]
	fn a_last_s_number_is_a_sample_only_when_the_same_site_has_the_plain_model() {
		let mut names: Vec<ParsedName> = [
			"Moondrop Blessing 2 S2",
			"Moondrop Blessing 2",
			"Moondrop S8",
			"Dunu Titan S2",
			"Dunu Titan",
			"Moondrop Dusk S1",
			"Moondrop Dusk S2",
		]
		.iter()
		.map(|name| parse(name, "", &brands()))
		.collect();
		resolve_sample_suffixes(&mut names, &["a", "a", "a", "b", "c", "d", "d"]);
		assert_eq!((names[6].model.as_str(), names[6].sample.as_str()), ("Dusk", "sample 2"));
		assert_eq!((names[0].model.as_str(), names[0].sample.as_str()), ("Blessing 2", "sample 2"));
		assert_eq!((names[2].model.as_str(), names[2].sample.as_str()), ("S8", ""));
		assert_eq!((names[3].model.as_str(), names[3].sample.as_str()), ("Titan S2", ""));
	}

	#[test]
	fn with_clauses_and_stock_labels() {
		let name = parsed("MOONDROP BLESSING 2 w/ Spring tips", "");
		assert_eq!((name.model.as_str(), name.variant.as_str()), ("BLESSING 2", "w/ Spring tips"));
		assert_eq!(parsed("Sennheiser HD 650 (Stock)", "").variant, "");
	}
}

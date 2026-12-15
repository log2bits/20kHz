//! Finds products by name as you type. Each word of the query has to show up somewhere in
//! the product's name, ignoring spaces and punctuation, so "hd650", "hd 650" and "650" all
//! find the Sennheiser HD 650. A word of five or more letters may be one letter off a whole
//! word, so "sundra" finds the Sundara. A variation like "ANC on" finds the product it's
//! listed under. A linear scan over every product is well under a millisecond.

use crate::catalog::Catalog;

const WHOLE_WORD_SCORE: f64 = 3.0;
const WORD_START_SCORE: f64 = 2.0;
const INSIDE_A_WORD_SCORE: f64 = 1.0;
const ONE_TYPO_SCORE: f64 = 0.5;
/// Shorter words are too easily one letter off another word to forgive a typo.
const TYPO_MIN_LETTERS: usize = 5;
/// Ranks a product with no variant just above its variants.
const STOCK_BONUS: f64 = 0.5;
/// How much a product's measurement count adds, per tenfold.
const POPULARITY_WEIGHT: f64 = 0.5;

pub struct SearchIndex {
	entries: Vec<Entry>,
	/// Per product, the product it's listed under: itself, or the one it's a variation of.
	listed_as: Vec<usize>,
	/// Every listed product, most measured first, for an empty query.
	by_popularity: Vec<usize>,
}

struct Entry {
	compact: String,
	words: Vec<String>,
	bonus: f64,
}

impl SearchIndex {
	pub fn new(catalog: &Catalog) -> SearchIndex {
		let counts = catalog.measurements_by_product();
		let entries = (0..catalog.products.len())
			.map(|product| {
				let name = catalog.product_name(product);
				let words: Vec<String> = name
					.split(|character: char| !character.is_ascii_alphanumeric())
					.filter(|word| !word.is_empty())
					.map(str::to_ascii_lowercase)
					.collect();
				let stock = if catalog.products[product].variant.is_empty() { STOCK_BONUS } else { 0.0 };
				let popularity = POPULARITY_WEIGHT * (1.0 + counts[product].len() as f64).log10();
				Entry { compact: words.concat(), words, bonus: stock + popularity }
			})
			.collect::<Vec<Entry>>();
		let listed_as: Vec<usize> =
			catalog.products.iter().enumerate().map(|(product, entry)| entry.variant_of.map_or(product, |head| head as usize)).collect();
		let mut by_popularity: Vec<usize> = (0..entries.len()).filter(|&product| listed_as[product] == product).collect();
		by_popularity.sort_by(|&a, &b| entries[b].bonus.total_cmp(&entries[a].bonus).then(a.cmp(&b)));
		SearchIndex { entries, listed_as, by_popularity }
	}

	/// Up to `limit` products that `keep` lets through, best match first. An empty query lists
	/// every product, most measured first.
	pub fn search(&self, query: &str, limit: usize, keep: impl Fn(usize) -> bool) -> Vec<usize> {
		let terms: Vec<String> = query
			.split_whitespace()
			.map(|term| {
				term.chars().filter(char::is_ascii_alphanumeric).map(|character| character.to_ascii_lowercase()).collect::<String>()
			})
			.filter(|term| !term.is_empty())
			.collect();
		if terms.is_empty() {
			return self.by_popularity.iter().copied().filter(|&product| keep(product)).take(limit).collect();
		}
		let mut best: std::collections::BTreeMap<usize, f64> = std::collections::BTreeMap::new();
		for (product, entry) in self.entries.iter().enumerate() {
			let listed = self.listed_as[product];
			if !keep(listed) {
				continue;
			}
			if let Some(score) = entry.score(&terms) {
				let kept = best.entry(listed).or_insert(score);
				*kept = kept.max(score);
			}
		}
		let mut scored: Vec<(f64, usize)> = best.into_iter().map(|(product, score)| (score, product)).collect();
		scored.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
		scored.into_iter().take(limit).map(|(_, product)| product).collect()
	}
}

impl Entry {
	fn score(&self, terms: &[String]) -> Option<f64> {
		let mut total = self.bonus;
		for term in terms {
			if !self.compact.contains(term.as_str()) {
				let forgiven = term.len() >= TYPO_MIN_LETTERS && self.words.iter().any(|word| one_edit_apart(term, word));
				if !forgiven {
					return None;
				}
				total += ONE_TYPO_SCORE;
				continue;
			}
			total += if self.words.iter().any(|word| word == term) {
				WHOLE_WORD_SCORE
			} else if self.words.iter().any(|word| word.starts_with(term.as_str())) {
				WORD_START_SCORE
			} else {
				INSIDE_A_WORD_SCORE
			};
		}
		Some(total)
	}
}

/// Whether one letter changed, added or dropped turns `a` into `b`.
fn one_edit_apart(a: &str, b: &str) -> bool {
	let (a, b) = (a.as_bytes(), b.as_bytes());
	let (short, long) = if a.len() <= b.len() { (a, b) } else { (b, a) };
	if long.len() - short.len() > 1 {
		return false;
	}
	let prefix = short.iter().zip(long).take_while(|(x, y)| x == y).count();
	let skip_in_short = usize::from(short.len() == long.len());
	short.get(prefix + skip_in_short..) == long.get(prefix + 1..)
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::catalog::{Category, Measurements, Product, CATALOG_FORMAT};

	fn catalog() -> Catalog {
		let product = |brand: u32, model: &str, variant: &str| Product {
			brand,
			model: model.into(),
			variant: variant.into(),
			variant_kind: None,
			variant_of: None,
			family: 0,
			category: Category::Headphones,
			spread: None,
		};
		Catalog {
			format: CATALOG_FORMAT,
			rigs: vec![],
			sites: vec![],
			measurers: vec![],
			brands: vec!["Sennheiser".into(), "Moondrop".into()],
			products: vec![
				product(0, "HD 650", ""),
				product(0, "HD 650", "Dekoni pads"),
				product(0, "HD 600", ""),
				product(1, "Blessing 2", ""),
			],
			measurements: Measurements { product: vec![0, 0, 1, 2, 3], ..Default::default() },
			targets: vec![],
			diffuse_fields: vec![],
			rig_conversions: vec![],
			df_guesser: None,
			updated: 0,
		}
	}

	#[test]
	fn spacing_in_the_query_doesnt_matter() {
		let index = SearchIndex::new(&catalog());
		assert_eq!(index.search("hd650", 10, |_| true), vec![0, 1]);
		assert_eq!(index.search("HD 650", 10, |_| true), vec![0, 1]);
		assert_eq!(index.search("sennheiser 6", 10, |_| true), vec![0, 2, 1]);
	}

	#[test]
	fn every_word_has_to_match() {
		let index = SearchIndex::new(&catalog());
		assert_eq!(index.search("650 dekoni", 10, |_| true), vec![1]);
		assert!(index.search("650 moondrop", 10, |_| true).is_empty());
	}

	#[test]
	fn an_empty_query_lists_the_most_measured_first() {
		let index = SearchIndex::new(&catalog());
		assert_eq!(index.search("  ", 10, |_| true), vec![0, 2, 3, 1]);
		assert_eq!(index.search("", 2, |_| true), vec![0, 2]);
	}

	#[test]
	fn a_filter_leaves_out_other_products() {
		let index = SearchIndex::new(&catalog());
		assert_eq!(index.search("hd", 10, |product| product != 0), vec![2, 1]);
		assert_eq!(index.search("", 10, |product| product == 3), vec![3]);
	}

	#[test]
	fn a_variation_is_found_as_its_product() {
		let mut catalog = catalog();
		catalog.products[1].variant_of = Some(0);
		let index = SearchIndex::new(&catalog);
		assert_eq!(index.search("650 dekoni", 10, |_| true), vec![0]);
		assert_eq!(index.search("hd650", 10, |_| true), vec![0]);
		assert_eq!(index.search("", 10, |_| true), vec![0, 2, 3]);
	}

	#[test]
	fn a_long_word_may_be_one_letter_off() {
		let index = SearchIndex::new(&catalog());
		assert_eq!(index.search("blesing", 10, |_| true), vec![3]);
		assert_eq!(index.search("senheiser 600", 10, |_| true), vec![2]);
		assert!(index.search("hd 65o", 10, |_| true).is_empty());
		assert!(one_edit_apart("sundra", "sundara") && one_edit_apart("hd650", "hd660"));
		assert!(!one_edit_apart("sundaar", "sundara"));
	}
}

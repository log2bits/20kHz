//! Finds products by name as you type. Each word of the query has to show up somewhere in
//! the product's name, ignoring spaces and punctuation, so "hd650", "hd 650" and "650" all
//! find the Sennheiser HD 650. A linear scan over every product is well under a millisecond.

use crate::catalog::Catalog;

const WHOLE_WORD_SCORE: f64 = 3.0;
const WORD_START_SCORE: f64 = 2.0;
const INSIDE_A_WORD_SCORE: f64 = 1.0;
/// Ranks a product with no variant just above its variants.
const STOCK_BONUS: f64 = 0.5;
/// How much a product's measurement count adds, per tenfold.
const POPULARITY_WEIGHT: f64 = 0.5;

pub struct SearchIndex {
	entries: Vec<Entry>,
	/// Every product, most measured first, for an empty query.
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
		let mut by_popularity: Vec<usize> = (0..entries.len()).collect();
		by_popularity.sort_by(|&a, &b| entries[b].bonus.total_cmp(&entries[a].bonus).then(a.cmp(&b)));
		SearchIndex { entries, by_popularity }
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
		let mut scored: Vec<(f64, usize)> = self
			.entries
			.iter()
			.enumerate()
			.filter(|&(product, _)| keep(product))
			.filter_map(|(product, entry)| entry.score(&terms).map(|score| (score, product)))
			.collect();
		scored.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
		scored.into_iter().take(limit).map(|(_, product)| product).collect()
	}
}

impl Entry {
	fn score(&self, terms: &[String]) -> Option<f64> {
		let mut total = self.bonus;
		for term in terms {
			if !self.compact.contains(term.as_str()) {
				return None;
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

#[cfg(test)]
mod tests {
	use super::*;
	use crate::catalog::{Category, Measurements, Product, CATALOG_FORMAT};

	fn catalog() -> Catalog {
		let product = |brand: u32, model: &str, variant: &str| Product {
			brand,
			model: model.into(),
			variant: variant.into(),
			family: 0,
			category: Category::Headphones,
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
}

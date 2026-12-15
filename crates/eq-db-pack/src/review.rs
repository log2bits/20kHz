//! Models of one brand that may be the same thing, for a person to check and add to
//! `aliases.json`.

use std::collections::HashMap;
use std::fmt::Write;

use crate::curve_math::rms_difference;
use crate::grouping::Grouped;

/// Models of one brand this close in shape with similar names are flagged for review.
const REVIEW_RMS_DB: f32 = 0.6;

/// Models of one brand whose names nearly match and whose shapes nearly match. Candidates
/// for `aliases.json`, for a person to check.
pub fn review(grouped: &Grouped) -> String {
	let mut by_brand: HashMap<&str, Vec<usize>> = HashMap::new();
	for (family, key) in grouped.family_keys.iter().enumerate() {
		by_brand.entry(key.split('/').next().unwrap_or("")).or_default().push(family);
	}
	let mut pairs: Vec<(f32, usize, usize)> = Vec::new();
	for families in by_brand.values() {
		for (position, &first) in families.iter().enumerate() {
			for &second in &families[position + 1..] {
				let (Some(a), Some(b)) = (&grouped.family_shapes[first], &grouped.family_shapes[second]) else { continue };
				let model_a = grouped.family_keys[first].split('/').nth(1).unwrap_or("");
				let model_b = grouped.family_keys[second].split('/').nth(1).unwrap_or("");
				if !names_nearly_match(model_a, model_b) {
					continue;
				}
				let distance = rms_difference(a, b);
				if distance < REVIEW_RMS_DB {
					pairs.push((distance, first, second));
				}
			}
		}
	}
	pairs.sort_by(|a, b| a.0.total_cmp(&b.0).then((a.1, a.2).cmp(&(b.1, b.2))));
	let mut out = String::from(
		"# Models that may be the same. Add a line to aliases.json to merge them.\n# rms dB | key (measurements) | key (measurements)\n",
	);
	for (distance, first, second) in pairs {
		let _ = writeln!(
			out,
			"{distance:.2} | {} \"{}\" ({}) | {} \"{}\" ({})",
			grouped.family_keys[first],
			grouped.family_names[first],
			grouped.family_measurements[first],
			grouped.family_keys[second],
			grouped.family_names[second],
			grouped.family_measurements[second]
		);
	}
	out
}

/// One key inside the other, or one letter apart. A difference of only digits, as in
/// "hype2" and "hype4" or "aria" and "aria2", is a different model.
fn names_nearly_match(a: &str, b: &str) -> bool {
	if a.len() < 3 || b.len() < 3 {
		return false;
	}
	let (short, long) = if a.len() <= b.len() { (a, b) } else { (b, a) };
	let difference = if long.contains(short) { long.replacen(short, "", 1) } else { one_edit_difference(short, long).unwrap_or_default() };
	!difference.is_empty() && !difference.chars().all(|character| character.is_ascii_digit())
}

/// The letters that differ when `short` and `long` are one letter swapped or added apart.
fn one_edit_difference(short: &str, long: &str) -> Option<String> {
	let (short, long): (Vec<char>, Vec<char>) = (short.chars().collect(), long.chars().collect());
	if long.len() - short.len() > 1 {
		return None;
	}
	let prefix = short.iter().zip(long.iter()).take_while(|(x, y)| x == y).count();
	let short_skip = usize::from(short.len() == long.len());
	let rest_matches = short.get(prefix + short_skip..).unwrap_or(&[]) == long.get(prefix + 1..).unwrap_or(&[]);
	rest_matches.then(|| {
		short.get(prefix..prefix + short_skip).into_iter().flatten().chain(long.get(prefix..prefix + 1).into_iter().flatten()).collect()
	})
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn near_names() {
		assert!(names_nearly_match("blessing2", "blessing2dusk"));
		assert!(names_nearly_match("hd650", "hd650hd6xx"));
		assert!(names_nearly_match("zerored", "zeroreb"));
		assert!(!names_nearly_match("hd650", "hd660"));
		assert!(!names_nearly_match("aria", "aria2"));
		assert!(!names_nearly_match("hd650", "hd800"));
		assert!(!names_nearly_match("s8", "s8pro"));
	}
}

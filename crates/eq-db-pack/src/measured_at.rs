//! When each measurement was made, as far as its files tell, so a site's curves can be put in
//! order and a rig change found. REW writes the date in a curve's header in the measurer's
//! own locale, like "Oct 13, 2023 4:07:07 PM", "04.08.2024 19:12:53" or "2024-07-16
//! 11:44:35". The year is always plain. A numeric day and month can come either way round,
//! and one site's files all come the same way, so that's settled per site.
//!
//! Headphone Database's files have no header, but its measurement ids go up as it adds them.

use std::collections::HashMap;

use crate::input::Record;

const HEADPHONE_DATABASE: &str = "headphonedatabase";
const HEADPHONE_DATABASE_ID: &str = "vids=";
/// English and Turkish, the two languages whose month names show up in REW headers.
const MONTH_NAMES: [(&str, u32); 21] = [
	("jan", 1),
	("feb", 2),
	("mar", 3),
	("apr", 4),
	("may", 5),
	("jun", 6),
	("jul", 7),
	("aug", 8),
	("sep", 9),
	("oct", 10),
	("nov", 11),
	("dec", 12),
	("oca", 1),
	("nis", 4),
	("haz", 6),
	("tem", 7),
	("agu", 8),
	("eyl", 9),
	("eki", 10),
	("kas", 11),
	("ara", 12),
];
const MONTHS: u32 = 12;
const DAYS_IN_KEY_MONTH: u32 = 31;
const TWO_DIGIT_YEAR_BASE: i32 = 2000;
/// Keys below this year's are ids, not dates.
const EARLIEST_YEAR: u32 = 1900;

/// What one date string says.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Parsed {
	Known {
		year: i32,
		month: u32,
		day: u32,
	},
	/// Year last with two bare numbers before it, day and month in an order the string alone
	/// doesn't settle.
	EitherWay {
		year: i32,
		first: u32,
		second: u32,
	},
}

/// Per record, a number that orders a site's measurements by when they were made, or None
/// when its files don't say. Only comparable within one site.
pub fn order_keys(records: &[Record]) -> Vec<Option<f64>> {
	let parsed: Vec<Option<Parsed>> = records.iter().map(|record| record.date().and_then(parse)).collect();
	let mut day_first_by_site: HashMap<(&str, &str), bool> = HashMap::new();
	for (record, parsed) in records.iter().zip(&parsed) {
		if let Some(Parsed::EitherWay { first, second, .. }) = parsed {
			let site = (record.source.as_str(), record.folder.as_str());
			if *first > MONTHS {
				day_first_by_site.insert(site, true);
			} else if *second > MONTHS {
				day_first_by_site.entry(site).or_insert(false);
			}
		}
	}
	records
		.iter()
		.zip(parsed)
		.map(|(record, parsed)| {
			if record.source == HEADPHONE_DATABASE {
				return headphone_database_id(&record.url);
			}
			// Day first is the commoner order where the month isn't spelled out.
			let day_first = day_first_by_site.get(&(record.source.as_str(), record.folder.as_str())).copied().unwrap_or(true);
			let (year, month, day) = match parsed? {
				Parsed::Known { year, month, day } => (year, month, day),
				Parsed::EitherWay { year, first, second } if day_first => (year, second, first),
				Parsed::EitherWay { year, first, second } => (year, first, second),
			};
			let month = month.clamp(1, MONTHS);
			let day = day.clamp(1, DAYS_IN_KEY_MONTH);
			Some(f64::from(year) * f64::from(MONTHS * DAYS_IN_KEY_MONTH) + f64::from((month - 1) * DAYS_IN_KEY_MONTH + day - 1))
		})
		.collect()
}

/// A span of order keys as months, or as ids for a site that goes by ids.
pub fn describe_span(first: f64, last: f64) -> String {
	let month = |key: f64| {
		let days = key as i64;
		let per_year = i64::from(MONTHS * DAYS_IN_KEY_MONTH);
		format!("{}-{:02}", days.div_euclid(per_year), days.rem_euclid(per_year) / i64::from(DAYS_IN_KEY_MONTH) + 1)
	};
	if first < f64::from(EARLIEST_YEAR) * f64::from(MONTHS * DAYS_IN_KEY_MONTH) {
		format!("ids {first} to {last}")
	} else {
		format!("{} to {}", month(first), month(last))
	}
}

fn headphone_database_id(url: &str) -> Option<f64> {
	let start = url.find(HEADPHONE_DATABASE_ID)? + HEADPHONE_DATABASE_ID.len();
	let digits: String = url[start..].chars().take_while(char::is_ascii_digit).collect();
	digits.parse().ok()
}

fn parse(text: &str) -> Option<Parsed> {
	// The time of day is the one part with colons.
	let date: Vec<&str> = text.split_whitespace().filter(|chunk| !chunk.contains(':')).collect();
	let mut numbers: Vec<(u32, usize)> = Vec::new();
	let mut month = None;
	for token in date.join(" ").split(|character: char| !character.is_ascii_alphanumeric()).filter(|token| !token.is_empty()) {
		if token.chars().all(|character| character.is_ascii_digit()) {
			numbers.push((token.parse().ok()?, token.len()));
		} else if let Some(&(_, number)) = MONTH_NAMES.iter().find(|(name, _)| token.to_ascii_lowercase().starts_with(name)) {
			month = Some(number);
		}
	}
	let year_at = numbers.iter().position(|&(_, digits)| digits == 4);
	let (year, rest) = match year_at {
		Some(index) => {
			let mut rest = numbers.clone();
			let (year, _) = rest.remove(index);
			(year as i32, (index == 0, rest))
		}
		// Like "09 21, 22": month, day and a two digit year.
		None if numbers.len() == 3 => (TWO_DIGIT_YEAR_BASE + numbers[2].0 as i32, (false, numbers[..2].to_vec())),
		None => return None,
	};
	let (year_first, rest) = rest;
	let values: Vec<u32> = rest.iter().map(|&(value, _)| value).collect();
	match (month, values.as_slice()) {
		(Some(month), [day, ..]) => Some(Parsed::Known { year, month, day: *day }),
		(Some(month), []) => Some(Parsed::Known { year, month, day: 1 }),
		(None, [month, day]) if year_first => Some(Parsed::Known { year, month: *month, day: *day }),
		(None, [first, second]) => Some(Parsed::EitherWay { year, first: *first, second: *second }),
		_ => None,
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn reads_the_formats_rew_writes() {
		let known = |year, month, day| Some(Parsed::Known { year, month, day });
		assert_eq!(parse("Oct 13, 2023 4:07:07 PM"), known(2023, 10, 13));
		assert_eq!(parse("27 Mar, 2024 11:49:52 AM"), known(2024, 3, 27));
		assert_eq!(parse("02-Aug-2022 14:35:31"), known(2022, 8, 2));
		assert_eq!(parse("Nov 28, 2025, 9:52:54 AM"), known(2025, 11, 28));
		assert_eq!(parse("2024-07-16 11:44:35"), known(2024, 7, 16));
		assert_eq!(parse("2026 Oct 26 16:36:02"), known(2026, 10, 26));
		assert_eq!(parse("2022. 12. 29 \u{c624}\u{d6c4} 10:13:35"), known(2022, 12, 29));
		assert_eq!(parse("15.Haz.2023 18:20:26"), known(2023, 6, 15));
		assert_eq!(parse("26/jun/2023 20:58:38"), known(2023, 6, 26));
		assert_eq!(parse("04.08.2024 19:12:53"), Some(Parsed::EitherWay { year: 2024, first: 4, second: 8 }));
		assert_eq!(parse("17:09:52 07-12-2025"), Some(Parsed::EitherWay { year: 2025, first: 7, second: 12 }));
		assert_eq!(parse("09 21, 22 11:27:10 PM"), Some(Parsed::EitherWay { year: 2022, first: 9, second: 21 }));
		assert_eq!(parse("no date here"), None);
	}

	fn record(folder: &str, date: &str) -> Record {
		serde_json::from_value(serde_json::json!({
			"source": "site", "measurer": "Site", "folder": folder, "rig": "unknown", "rigLabel": "Unknown",
			"model": "A", "brand": "", "channels": {}, "url": "", "header": { "date": date },
		}))
		.unwrap()
	}

	#[test]
	fn a_site_whose_dates_show_a_day_past_12_reads_all_its_dates_day_first() {
		let records = [record("/", "13/09/2023 2:30:54 PM"), record("/", "01/10/2023 2:30:54 PM"), record("/", "20/09/2023 2:30:54 PM")];
		let keys: Vec<f64> = order_keys(&records).into_iter().map(Option::unwrap).collect();
		assert!(keys[0] < keys[2] && keys[2] < keys[1], "13 Sep, then 20 Sep, then 1 Oct");
		assert_eq!(describe_span(keys[0], keys[1]), "2023-09 to 2023-10");
	}

	#[test]
	fn headphone_database_goes_by_its_ids() {
		let mut early = record("/", "");
		early.source = HEADPHONE_DATABASE.into();
		early.url = "https://headphonedatabase.com/measurements?ids=1&vids=628".into();
		assert_eq!(order_keys(&[early]), vec![Some(628.0)]);
		assert_eq!(describe_span(1.0, 628.0), "ids 1 to 628");
	}
}

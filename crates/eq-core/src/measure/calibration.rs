//! Mic calibration files, like the ones miniDSP makes for each UMIK by serial number. They're a
//! table of frequency and dB to take off, after a header that may give the mic's sensitivity:
//! the level it reads, in dBFS, in a 94 dB SPL calibrator.

use serde::{Deserialize, Serialize};

/// What a calibrator plays, which a file's sensitivity is measured against.
pub const CALIBRATOR_SPL: f64 = 94.0;
const SENSITIVITY_WORDS: [&str; 2] = ["sens factor", "sensitivity"];
const SERIAL_WORDS: [&str; 2] = ["serno", "serial"];

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct MicCalibration {
	pub frequencies: Vec<f64>,
	/// dB the mic reads over flat at each frequency, to take off.
	pub values: Vec<f64>,
	/// The dBFS it reads at 94 dB SPL, where a full-scale sine is -3 dBFS.
	pub sensitivity_dbfs: Option<f64>,
	pub serial: Option<String>,
}

impl MicCalibration {
	/// The dB SPL of a level read in dBFS, when the file gives the sensitivity.
	pub fn spl_offset(&self) -> Option<f64> {
		self.sensitivity_dbfs.map(|sensitivity| CALIBRATOR_SPL - sensitivity)
	}
}

pub fn parse_calibration(text: &str) -> Result<MicCalibration, String> {
	let mut calibration = MicCalibration::default();
	let mut points: Vec<(f64, f64)> = Vec::new();
	for line in text.lines() {
		let numbers = numbers_in(line);
		let starts_with_number = line.trim_start().starts_with(|character: char| character.is_ascii_digit() || character == '.');
		if starts_with_number && numbers.len() >= 2 && numbers[0] > 0.0 {
			points.push((numbers[0], numbers[1]));
			continue;
		}
		let lower = line.to_lowercase();
		if let Some(at) = SENSITIVITY_WORDS.iter().find_map(|word| lower.find(word).map(|at| at + word.len())) {
			calibration.sensitivity_dbfs = numbers_in(&line[at..]).first().copied().or(calibration.sensitivity_dbfs);
		}
		if let Some(at) = SERIAL_WORDS.iter().find_map(|word| lower.find(word).map(|at| at + word.len())) {
			let serial: String = line[at..]
				.trim_start_matches(|character: char| !character.is_ascii_alphanumeric())
				.chars()
				.take_while(|character| character.is_ascii_alphanumeric())
				.collect();
			if !serial.is_empty() {
				calibration.serial = Some(serial);
			}
		}
	}
	if points.len() < 2 {
		return Err("no frequency and dB table in it".into());
	}
	points.sort_by(|a, b| a.0.total_cmp(&b.0));
	points.dedup_by(|a, b| a.0 == b.0);
	(calibration.frequencies, calibration.values) = points.into_iter().unzip();
	Ok(calibration)
}

/// The numbers in a line, reading "-1.378dB" as -1.378.
fn numbers_in(line: &str) -> Vec<f64> {
	let mut numbers = Vec::new();
	let mut current = String::new();
	let flush = |current: &mut String, numbers: &mut Vec<f64>| {
		if let Ok(number) = current.parse() {
			numbers.push(number);
		}
		current.clear();
	};
	for character in line.chars() {
		let continues = character.is_ascii_digit()
			|| character == '.'
			|| ((character == '-' || character == '+') && current.is_empty())
			|| ((character == 'e' || character == 'E') && !current.is_empty() && !current.contains(['e', 'E']));
		if continues {
			current.push(character);
		} else {
			flush(&mut current, &mut numbers);
		}
	}
	flush(&mut current, &mut numbers);
	numbers
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn reads_a_umik_file() {
		let text = "\"Sens Factor =-1.378dB, SERNO: 7012345\"\n10.054\t-0.6745\n20.1\t-0.31\n1000\t0\n20000\t1.9\n";
		let calibration = parse_calibration(text).unwrap();
		assert_eq!(calibration.sensitivity_dbfs, Some(-1.378));
		assert_eq!(calibration.serial.as_deref(), Some("7012345"));
		assert_eq!(calibration.frequencies, vec![10.054, 20.1, 1000.0, 20000.0]);
		assert_eq!(calibration.values[0], -0.6745);
		assert!((calibration.spl_offset().unwrap() - 95.378).abs() < 1e-9);
	}

	#[test]
	fn reads_a_umik2_header_and_a_plain_table() {
		let umik2 = "\"Sens Factor =  -2.03dB, AGain = 18dB, SERNO: 8101234\"\n20 0.1\n100 0.0\n";
		assert_eq!(parse_calibration(umik2).unwrap().sensitivity_dbfs, Some(-2.03));
		let plain = "Freq,dB\n20,0.5\n20000,-1\n";
		let calibration = parse_calibration(plain).unwrap();
		assert_eq!(calibration.sensitivity_dbfs, None);
		assert_eq!(calibration.values, vec![0.5, -1.0]);
	}

	#[test]
	fn a_file_with_no_table_says_so() {
		assert!(parse_calibration("hello\n").is_err());
	}
}

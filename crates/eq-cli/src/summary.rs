//! Plain text summaries of a solve or a scored preset.

use eq_core::solver::{Report, Solution};
use eq_core::FilterType;
use std::fmt::Write;

pub fn solution_summary(solution: &Solution, seconds: f64) -> String {
	let mut out = report_summary(&solution.report);
	match solution.continuous_cost {
		Some(continuous) => writeln!(out, "cost {:.5} (continuous {continuous:.5}, snapped to the device grid)", solution.cost),
		None => writeln!(out, "cost {:.5}", solution.cost),
	}
	.unwrap();
	writeln!(out, "solved in {seconds:.2} s").unwrap();
	out
}

pub fn report_summary(report: &Report) -> String {
	let mut out = String::new();
	let (before, after) = (&report.before_stats, &report.after_stats);
	let band = if report.is_bounds { "bounds" } else { "tolerance" };
	writeln!(out, "outside the {band}: {:.0}% before, {:.0}% after", before.outside_percent, after.outside_percent).unwrap();
	writeln!(out, "rms z: {:.3} before, {:.3} after", before.rms_z, after.rms_z).unwrap();
	writeln!(
		out,
		"error 50 Hz to 10 kHz: SD {:.2} -> {:.2} dB, |slope| {:.2} -> {:.2} dB/decade",
		before.error_sd_db, after.error_sd_db, before.error_slope_db_per_decade, after.error_slope_db_per_decade
	)
	.unwrap();
	writeln!(
		out,
		"EQ peak {:+.1} dB, ERB-weighted average {:+.2} dB, preamp {:.1} dB, volume change {:+.2} dB",
		report.max_eq_db, report.eq_erb_mean_db, report.preamp, report.volume_change_db
	)
	.unwrap();
	writeln!(out, "  #  type   frequency     gain      Q   rms z if removed").unwrap();
	for (i, item) in report.filters.iter().enumerate() {
		let filter = &item.filter;
		let kind = match filter.filter_type {
			FilterType::Peak => "PK",
			FilterType::LowShelf => "LSC",
			FilterType::HighShelf => "HSC",
			FilterType::LowPass => "LP",
			FilterType::HighPass => "HP",
		};
		writeln!(
			out,
			"{:>3}  {kind:<4} {:>8.0} Hz  {:>+6.2} dB  {:>5.2}   +{:.3}",
			i + 1,
			filter.frequency,
			filter.gain,
			filter.q,
			item.knockout_rms_z
		)
		.unwrap();
	}
	out
}

use eq_cli::job::{load_curve, GoalSpec, Job};
use eq_cli::summary::{report_summary, solution_summary};
use eq_core::parse::preset::{to_equalizer_apo, to_graphic_eq, to_table};
use eq_core::parse::{parse_curve, ParseOptions};
use eq_core::profile::{builtin_profile, builtin_profiles};
use eq_core::smoothing::Smoothing;
use eq_core::solver::{self, Progress, SolveOptions, Tolerance, TrebleQCap, Volume};
use std::ops::ControlFlow;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::Instant;

/// Filters quieter than this are left out of `--watch` lines.
const SHOWN_GAIN_DB: f64 = 0.05;

const USAGE: &str = "\
usage:
  eq run JOB.json [--watch] [--out PREFIX]
  eq solve --measurement FILE GOAL [OPTIONS] [--watch] [--out PREFIX]
  eq apply --measurement FILE GOAL --preset FILE [OPTIONS]
  eq parse FILE
  eq profiles [NAME]

GOAL is one of:
  --bounds UPPER LOWER [--keep-shape]   preference bounds (DF-compensated)
  --target FILE [--target-raw]          a target curve (compensated unless --target-raw)
  --match FILE                          another headphone measured on the same rig

OPTIONS:
  --compensation 5128|iem|FILE   DF curve removed from raw curves
  --target-compensation ID|FILE  DF of the rig a raw target or other headphone was measured on
  --compensated                  the measurement already has the DF removed
  --profile NAME|FILE.json       device profile (default \"Equalizer APO\")
  --filters N                    filter count for uniform profiles
  --seed N                       seed for the random reseeds (default 0)
  --volume MODE                  free (default), avoid-clipping, keep-volume or unchanged.
                                 Keep volume holds the EQ's ERB-weighted average at 0 dB, or
                                 sets the preamp to cancel it. Unchanged leaves the preamp at 0
  --boost-penalty X              cost on positive EQ (default 0.1 with a preamp, else 0)
  --fit-min HZ  --fit-max HZ     fit range
  --smoothing-erb WIDTH          ERB smoothing of the measurement (default 1, 0 is off)
  --treble-q-cap HZ:Q            soft Q cap above a frequency
  --watch                        print every step of the solve as it happens
  --out PREFIX                   writes PREFIX_EqualizerAPO.txt, _GraphicEQ.txt, _table.txt, _report.json
";

fn main() -> ExitCode {
	let args: Vec<String> = std::env::args().skip(1).collect();
	match run(&args) {
		Ok(()) => ExitCode::SUCCESS,
		Err(message) => {
			eprintln!("error: {message}\n\n{USAGE}");
			ExitCode::FAILURE
		}
	}
}

fn run(args: &[String]) -> Result<(), String> {
	let Some((command, rest)) = args.split_first() else { return Err("no command".into()) };
	let mut flags = Flags::new(rest);
	match command.as_str() {
		"run" => {
			let path = flags.positional().ok_or("run needs a job file")?;
			let job = Job::load(Path::new(&path))?;
			let out = flags.value("--out")?;
			let watch = flags.switch("--watch");
			flags.finish()?;
			execute(&job, out.as_deref(), watch)
		}
		"solve" | "apply" => {
			let job = job_from_flags(&mut flags, command == "apply")?;
			let out = flags.value("--out")?;
			let watch = flags.switch("--watch");
			flags.finish()?;
			execute(&job, out.as_deref(), watch)
		}
		"parse" => {
			let path = flags.positional().ok_or("parse needs a file")?;
			flags.finish()?;
			let text = std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}"))?;
			let parsed = parse_curve(&text, &path, &ParseOptions::default()).map_err(|e| e.to_string())?;
			println!("{}", serde_json::to_string_pretty(&parsed.report).unwrap());
			for curve in &parsed.curves {
				let (first, last) = (curve.frequencies[0], curve.frequencies[curve.len() - 1]);
				println!("{}: {} points, {first:.1} to {last:.0} Hz, {:?}", curve.meta.name, curve.len(), curve.meta.channel);
			}
			Ok(())
		}
		"profiles" => {
			let name = flags.positional();
			flags.finish()?;
			match name {
				Some(name) => println!("{}", builtin_profile(&name).ok_or(format!("no profile called \"{name}\""))?.to_json()),
				None => builtin_profiles().iter().for_each(|p| println!("{} ({} filters)", p.name, p.slots().len())),
			}
			Ok(())
		}
		"help" | "--help" | "-h" => {
			print!("{USAGE}");
			Ok(())
		}
		other => Err(format!("unknown command \"{other}\"")),
	}
}

fn execute(job: &Job, out: Option<&str>, watch: bool) -> Result<(), String> {
	let request = job.request()?;
	println!("{}", job.name);
	if let Some(preset) = job.load_preset()? {
		let report = solver::evaluate(&request, &preset).map_err(|e| e.to_string())?;
		print!("{}", report_summary(&report));
		if let Some(prefix) = out {
			write(&format!("{prefix}_report.json"), &serde_json::to_string(&report).unwrap())?;
		}
		return Ok(());
	}
	let started = Instant::now();
	let solution = solver::solve_watched(&request, |progress| {
		if watch {
			println!("{}", progress_line(progress, started.elapsed().as_secs_f64()));
		}
		ControlFlow::Continue(())
	})
	.map_err(|e| e.to_string())?;
	print!("{}", solution_summary(&solution, started.elapsed().as_secs_f64()));
	println!();
	print!("{}", to_equalizer_apo(&solution.preset()));
	if let Some(prefix) = out {
		let preset = solution.preset();
		write(&format!("{prefix}_EqualizerAPO.txt"), &to_equalizer_apo(&preset))?;
		write(&format!("{prefix}_GraphicEQ.txt"), &to_graphic_eq(&preset, request.profile.sample_rate))?;
		write(&format!("{prefix}_table.txt"), &to_table(&preset))?;
		write(&format!("{prefix}_report.json"), &serde_json::to_string(&solution).unwrap())?;
	}
	Ok(())
}

/// One line per step: time, stage, cost, then each active filter as frequency/gain/Q.
fn progress_line(progress: &Progress, seconds: f64) -> String {
	let filters: Vec<String> = progress
		.filters
		.iter()
		.filter(|f| f.gain.abs() >= SHOWN_GAIN_DB)
		.map(|f| format!("{:.0}/{:+.1}/{:.2}", f.frequency, f.gain, f.q))
		.collect();
	format!("{:7.1} ms  {:<8} cost {:.5}  {}", seconds * 1000.0, format!("{:?}", progress.stage), progress.cost, filters.join(" "))
}

fn write(path: &str, text: &str) -> Result<(), String> {
	std::fs::write(path, text).map_err(|e| format!("{path}: {e}"))?;
	println!("wrote {path}");
	Ok(())
}

fn job_from_flags(flags: &mut Flags, needs_preset: bool) -> Result<Job, String> {
	let measurement = PathBuf::from(flags.value("--measurement")?.ok_or("--measurement is required")?);
	let goal = if let Some(bounds) = flags.values("--bounds", 2)? {
		let (upper, lower) = (PathBuf::from(&bounds[0]), PathBuf::from(&bounds[1]));
		if flags.switch("--keep-shape") {
			GoalSpec::KeepShape { upper, lower }
		} else {
			GoalSpec::BoundsCenter { upper, lower }
		}
	} else if let Some(target) = flags.value("--target")? {
		GoalSpec::Target { target: target.into(), raw: flags.switch("--target-raw"), tolerance: Tolerance::default() }
	} else if let Some(target) = flags.value("--match")? {
		GoalSpec::Match { target: target.into(), tolerance: Tolerance::default() }
	} else {
		return Err("pick a goal: --bounds, --target or --match".into());
	};
	let preset = flags.value("--preset")?.map(PathBuf::from);
	if needs_preset && preset.is_none() {
		return Err("apply needs --preset".into());
	}
	let mut options = SolveOptions::default();
	if let Some(seed) = flags.number("--seed")? {
		options.seed = seed as u64;
	}
	options.volume = match flags.value("--volume")?.as_deref() {
		None | Some("free") => Volume::Free,
		Some("avoid-clipping") => Volume::AvoidClipping,
		Some("keep-volume") => Volume::KeepVolume,
		Some("unchanged") => Volume::Unchanged,
		Some(other) => return Err(format!("--volume takes free, avoid-clipping, keep-volume or unchanged, not {other}")),
	};
	options.boost_penalty = flags.number("--boost-penalty")?;
	options.fit_range =
		(flags.number("--fit-min")?.unwrap_or(options.fit_range.0), flags.number("--fit-max")?.unwrap_or(options.fit_range.1));
	if let Some(width) = flags.number("--smoothing-erb")? {
		options.smoothing = Smoothing::Erb { width };
	}
	if let Some(cap) = flags.value("--treble-q-cap")? {
		let (from, q) = cap.split_once(':').ok_or("--treble-q-cap takes HZ:Q")?;
		let parse = |s: &str| s.parse::<f64>().map_err(|_| format!("bad --treble-q-cap {cap}"));
		options.treble_q_cap = Some(TrebleQCap { from_hz: parse(from)?, max_q: parse(q)? });
	}
	// Check the measurement parses now, so a bad file gets a clear message before anything else.
	load_curve(&measurement)?;
	Ok(Job {
		name: measurement.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(),
		measurement,
		measurement_compensated: flags.switch("--compensated"),
		compensation: flags.value("--compensation")?,
		target_compensation: flags.value("--target-compensation")?,
		goal,
		profile: flags.value("--profile")?.unwrap_or_else(|| "Equalizer APO".into()),
		filter_count: flags.number("--filters")?.map(|n| n as usize),
		options,
		preset,
	})
}

/// Minimal flag parsing. Each lookup removes what it used, and `finish` rejects leftovers.
struct Flags {
	args: Vec<String>,
}

impl Flags {
	fn new(args: &[String]) -> Flags {
		Flags { args: args.to_vec() }
	}

	fn switch(&mut self, name: &str) -> bool {
		let found = self.args.iter().position(|a| a == name);
		found.map(|i| self.args.remove(i)).is_some()
	}

	fn values(&mut self, name: &str, count: usize) -> Result<Option<Vec<String>>, String> {
		let Some(index) = self.args.iter().position(|a| a == name) else { return Ok(None) };
		if self.args.len() - index - 1 < count {
			return Err(format!("{name} needs {count} value(s)"));
		}
		let taken: Vec<String> = self.args.drain(index..=index + count).skip(1).collect();
		Ok(Some(taken))
	}

	fn value(&mut self, name: &str) -> Result<Option<String>, String> {
		Ok(self.values(name, 1)?.map(|mut v| v.remove(0)))
	}

	fn number(&mut self, name: &str) -> Result<Option<f64>, String> {
		match self.value(name)? {
			None => Ok(None),
			Some(text) => text.parse().map(Some).map_err(|_| format!("{name} takes a number, got \"{text}\"")),
		}
	}

	fn positional(&mut self) -> Option<String> {
		let index = self.args.iter().position(|a| !a.starts_with("--"))?;
		Some(self.args.remove(index))
	}

	fn finish(self) -> Result<(), String> {
		match self.args.first() {
			None => Ok(()),
			Some(extra) => Err(format!("unexpected argument \"{extra}\"")),
		}
	}
}

//! The made-up curves the guesser learns its other outputs from: compensated measurements,
//! preference shapes for targets, and curves that are neither.

use eq_db::grid::{frequency_at, GRID_POINTS};

use crate::network_fit::Random;

/// Share of compensated examples shown flat, as most sites do. The rest get a tilt like a
/// site's "10 dB tilt" view, in dB per octave.
pub(super) const UNTILTED_SHARE: f32 = 0.5;
pub(super) const COMPENSATED_TILT_DB_PER_OCTAVE: (f32, f32) = (-1.2, 0.2);

/// The ranges a made-up target's preference shape is drawn from: a bass shelf, a treble shelf,
/// a tilt in dB per octave, and one broad bump in the presence region.
pub(super) const TARGET_BASS_CORNER_HZ: (f32, f32) = (60.0, 250.0);
pub(super) const TARGET_BASS_GAIN_DB: (f32, f32) = (-2.0, 10.0);
pub(super) const TARGET_TREBLE_CORNER_HZ: (f32, f32) = (2000.0, 10000.0);
pub(super) const TARGET_TREBLE_GAIN_DB: (f32, f32) = (-8.0, 4.0);
pub(super) const TARGET_TILT_DB_PER_OCTAVE: (f32, f32) = (-1.2, 0.4);
pub(super) const TARGET_BUMP_DB: (f32, f32) = (-3.0, 3.0);
pub(super) const TARGET_BUMP_CENTER_HZ: (f32, f32) = (1000.0, 5000.0);
pub(super) const TARGET_BUMP_WIDTH_OCTAVES: (f32, f32) = (0.7, 2.0);
/// How sharply a shelf turns, per octave.
pub(super) const SHELF_STEEPNESS_PER_OCTAVE: f32 = 2.5;
/// A made-up speaker: where its bass rolls off, how steeply, and the ripple over the rest.
pub(super) const SPEAKER_LOW_CORNER_HZ: (f32, f32) = (30.0, 120.0);
pub(super) const SPEAKER_ROLLOFF_DB_PER_OCTAVE: [f32; 2] = [12.0, 24.0];
pub(super) const SPEAKER_RIPPLE_DB: (f32, f32) = (0.5, 2.0);
/// The ripple is noise averaged over this many grid points each side.
pub(super) const SPEAKER_RIPPLE_REACH: usize = 6;
/// EQ peaks are narrower than a target's shelves and bumps.
pub(super) const EQ_PEAK_WIDTH_OCTAVES: (f32, f32) = (0.05, 0.6);
pub(super) const EQ_PEAK_DB: f32 = 6.0;

pub(super) fn octaves_from_1k(index: usize) -> f32 {
	(frequency_at(index) / 1000.0).log2() as f32
}

pub(super) fn octaves_from_1k_of(hz: f32) -> f32 {
	(hz / 1000.0).log2()
}

/// A raw curve with its DF taken off, flat or tilted.
pub(super) fn compensated(curve: &[f32], df: &[f32], random: &mut Random) -> Vec<f32> {
	let (lowest, highest) = COMPENSATED_TILT_DB_PER_OCTAVE;
	let tilt = if random.uniform() < UNTILTED_SHARE { 0.0 } else { random.between(lowest, highest) };
	curve.iter().zip(df).enumerate().map(|(index, (value, field))| value - field + tilt * octaves_from_1k(index)).collect()
}

/// 1 well below `corner` octaves and 0 well above, turning over about an octave.
pub(super) fn below(octave: f32, corner: f32) -> f32 {
	1.0 / (1.0 + ((octave - corner) * SHELF_STEEPNESS_PER_OCTAVE).exp())
}

/// A target with no DF in it: shelves, a tilt and a broad bump, all smooth.
pub(super) fn preference_shape(random: &mut Random) -> Vec<f32> {
	let mut pick = |(from, to): (f32, f32)| random.between(from, to);
	let bass_corner = octaves_from_1k_of(pick(TARGET_BASS_CORNER_HZ));
	let bass_gain = pick(TARGET_BASS_GAIN_DB);
	let treble_corner = octaves_from_1k_of(pick(TARGET_TREBLE_CORNER_HZ));
	let treble_gain = pick(TARGET_TREBLE_GAIN_DB);
	let tilt = pick(TARGET_TILT_DB_PER_OCTAVE);
	let bump = pick(TARGET_BUMP_DB);
	let bump_center = octaves_from_1k_of(pick(TARGET_BUMP_CENTER_HZ));
	let bump_width = pick(TARGET_BUMP_WIDTH_OCTAVES);
	(0..GRID_POINTS)
		.map(|index| {
			let octave = octaves_from_1k(index);
			bass_gain * below(octave, bass_corner)
				+ treble_gain * (1.0 - below(octave, treble_corner))
				+ tilt * octave
				+ bump * (-((octave - bump_center) / bump_width).powi(2)).exp()
		})
		.collect()
}

/// The kinds of made-up curve that are neither a measurement nor a target.
#[derive(Clone, Copy)]
pub(super) enum Fake {
	Flat,
	Noise,
	/// A few narrow peaks and dips, like an EQ curve.
	EqPeaks,
	UpsideDown,
	Backwards,
	/// A bass resonance and rising treble, like a driver's impedance.
	Impedance,
	/// A straight line on a linear frequency axis.
	LinearInHz,
	Zigzag,
	/// Flat with some ripple and a bass rolloff, like a speaker measured anechoic.
	Speaker,
}

pub(super) const FAKES: [Fake; 9] = [
	Fake::Flat,
	Fake::Noise,
	Fake::EqPeaks,
	Fake::UpsideDown,
	Fake::Backwards,
	Fake::Impedance,
	Fake::LinearInHz,
	Fake::Zigzag,
	Fake::Speaker,
];
pub(super) const LOWEST_OCTAVE: f32 = -5.6;
pub(super) const HIGHEST_OCTAVE: f32 = 4.3;

/// A curve that's neither a measurement nor a target, sometimes made from `real`.
pub(super) fn unknown_curve(real: &[f32], random: &mut Random) -> Vec<f32> {
	match FAKES[(random.next() % FAKES.len() as u64) as usize] {
		Fake::Flat => (0..GRID_POINTS).map(|_| 0.2 * random.normal()).collect(),
		Fake::Noise => {
			let size = 1.0 + 9.0 * random.uniform();
			(0..GRID_POINTS).map(|_| size * random.normal()).collect()
		}
		Fake::EqPeaks => {
			let (narrowest, widest) = EQ_PEAK_WIDTH_OCTAVES;
			let peaks: Vec<(f32, f32, f32)> = (0..2 + random.next() % 7)
				.map(|_| (EQ_PEAK_DB * random.normal(), random.between(LOWEST_OCTAVE, HIGHEST_OCTAVE), random.between(narrowest, widest)))
				.collect();
			(0..GRID_POINTS)
				.map(|index| {
					let octave = octaves_from_1k(index);
					peaks.iter().map(|(height, center, width)| height * (-((octave - center) / width).powi(2)).exp()).sum::<f32>()
				})
				.collect()
		}
		Fake::UpsideDown => real.iter().map(|value| -value).collect(),
		Fake::Backwards => real.iter().rev().copied().collect(),
		Fake::Impedance => {
			let (resonance, height, width) = (random.between(-5.0, -2.7), random.between(6.0, 30.0), random.between(0.2, 0.6));
			let (rise_from, rise) = (random.between(1.0, 3.0), random.between(2.0, 10.0));
			(0..GRID_POINTS)
				.map(|index| {
					let octave = octaves_from_1k(index);
					height * (-((octave - resonance) / width).powi(2)).exp() + rise * (octave - rise_from).max(0.0)
				})
				.collect()
		}
		Fake::LinearInHz => {
			let slope = 20.0 * random.normal();
			(0..GRID_POINTS).map(|index| slope * (frequency_at(index) / 20000.0) as f32).collect()
		}
		Fake::Zigzag => {
			let (period, size) = (2 + (random.next() % 19) as usize, random.between(1.0, 10.0));
			(0..GRID_POINTS).map(|index| if (index / period) % 2 == 0 { size } else { -size }).collect()
		}
		Fake::Speaker => {
			let corner = octaves_from_1k_of(random.between(SPEAKER_LOW_CORNER_HZ.0, SPEAKER_LOW_CORNER_HZ.1));
			let rolloff = SPEAKER_ROLLOFF_DB_PER_OCTAVE[(random.next() % SPEAKER_ROLLOFF_DB_PER_OCTAVE.len() as u64) as usize];
			let ripple_size = random.between(SPEAKER_RIPPLE_DB.0, SPEAKER_RIPPLE_DB.1);
			let noise: Vec<f32> = (0..GRID_POINTS).map(|_| random.normal()).collect();
			(0..GRID_POINTS)
				.map(|index| {
					let from = index.saturating_sub(SPEAKER_RIPPLE_REACH);
					let to = (index + SPEAKER_RIPPLE_REACH + 1).min(GRID_POINTS);
					let ripple = noise[from..to].iter().sum::<f32>() / ((to - from) as f32).sqrt();
					ripple_size * ripple - rolloff * (corner - octaves_from_1k(index)).max(0.0)
				})
				.collect()
		}
	}
}

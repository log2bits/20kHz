//! Measurements far from other people's measurements of the same product, and the likeliest
//! reason. Each is compared with the median of the other people who measured the product, one
//! curve per person, in units of how far a person's curve usually strays from that median at
//! each frequency. A curve counts when it strays 3 times as far as usual on average and 2 times
//! as far as the product's own measurements usually do, since some products, like earbuds that
//! sit differently in every ear, vary a lot for everyone. Left out of the product's average,
//! the rest predict a held-out person's curve better (tools/rig-labels has the test).

use std::collections::{BTreeMap, HashMap};

use eq_db::catalog::{Category, CurveProblem};

use crate::curve_math;

/// Products measured by fewer people than this have too few others to compare with.
const MIN_PEOPLE: usize = 4;
/// Curves are leveled over this band, where rigs agree best.
const LEVEL_HZ: (f64, f64) = (300.0, 3000.0);
/// The band a curve is judged over.
const SCORED_HZ: (f64, f64) = (20.0, 16000.0);
const BASS_HZ: (f64, f64) = (20.0, 150.0);
const TREBLE_HZ: (f64, f64) = (5000.0, 16000.0);
/// How far a curve strays, as its mean squared distance in usual spreads, before it counts.
const FAR_MEAN_SQUARED_Z: f64 = 9.0;
/// And how many times the product's usual mean squared distance.
const FAR_FOR_ITS_PRODUCT: f64 = 4.0;
/// A share of the squared distance this large in one band puts the problem there.
const BAND_SHARE: f64 = 0.6;
/// How far the bass has to sit on average, in dB, to call it lost or extra.
const BASS_SHIFT_DB: f64 = 3.0;
/// Another rig's DF explains a curve when it brings it within reach and cuts its distance to
/// this share or less.
const OTHER_RIG_SHARE: f64 = 1.0 / 3.0;
/// The usual spread is the median absolute deviation scaled to an SD.
const MAD_TO_SD: f64 = 1.4826;
/// Keeps the spread from reaching zero where everyone agrees.
const MIN_VARIANCE_DB2: f64 = 0.01;

/// One measurement as the check sees it.
pub struct Measurement<'a> {
	pub category: Category,
	pub product: u32,
	pub person: u32,
	/// Read on its kind's reference rig, or None when it can't be.
	pub curve: Option<&'a [f64]>,
}

struct Bands {
	level: Vec<bool>,
	scored: Vec<bool>,
	bass: Vec<bool>,
	treble: Vec<bool>,
}

/// Per measurement, why it's far from the others, or None. `read_with` reads a measurement
/// through another DF onto the reference rig, with `other_dfs` the DFs to try per kind.
pub fn find(
	measurements: &[Measurement],
	other_dfs: &[(Category, u32)],
	read_with: impl Fn(usize, u32) -> Option<Vec<f64>>,
) -> Vec<Option<CurveProblem>> {
	let bands = Bands {
		level: curve_math::band(LEVEL_HZ.0, LEVEL_HZ.1),
		scored: curve_math::band(SCORED_HZ.0, SCORED_HZ.1),
		bass: curve_math::band(BASS_HZ.0, BASS_HZ.1),
		treble: curve_math::band(TREBLE_HZ.0, TREBLE_HZ.1),
	};
	let leveled: Vec<Option<Vec<f64>>> =
		measurements.iter().map(|measurement| measurement.curve.map(|curve| curve_math::leveled(curve, Some(&bands.level)))).collect();
	let references = references(measurements, &leveled);
	let deviations: Vec<Option<Vec<f64>>> = leveled
		.iter()
		.zip(&references)
		.map(|(curve, reference)| {
			Some(curve.as_ref()?.iter().zip(reference.as_ref()?).map(|(value, reference)| value - reference).collect())
		})
		.collect();
	let variances = usual_variances(measurements, &deviations);
	let distance = |index: usize, deviation: &[f64]| -> Option<f64> {
		let variance = variances.get(&measurements[index].category)?;
		Some(mean_squared_z(deviation, variance, &bands.scored))
	};
	let distances: Vec<Option<f64>> =
		deviations.iter().enumerate().map(|(index, deviation)| distance(index, deviation.as_ref()?)).collect();
	let usual_for_product = usual_for_products(measurements, &distances);
	(0..measurements.len())
		.map(|index| {
			let own = distances[index]?;
			let far = own > FAR_MEAN_SQUARED_Z && own > FAR_FOR_ITS_PRODUCT * usual_for_product[&measurements[index].product];
			if !far {
				return None;
			}
			let reference = references[index].as_ref()?;
			let fits_another_rig = other_dfs.iter().filter(|(category, _)| *category == measurements[index].category).any(|&(_, df)| {
				let Some(curve) = read_with(index, df) else { return false };
				let leveled = curve_math::leveled(&curve, Some(&bands.level));
				let deviation: Vec<f64> = leveled.iter().zip(reference).map(|(value, reference)| value - reference).collect();
				distance(index, &deviation).is_some_and(|other| other < FAR_MEAN_SQUARED_Z && other < own * OTHER_RIG_SHARE)
			});
			if fits_another_rig {
				return Some(CurveProblem::OtherRig);
			}
			Some(reason(deviations[index].as_ref()?, &variances[&measurements[index].category], &bands))
		})
		.collect()
}

/// The band a product's spread is measured over. Above it, where an in-ear sits in the coupler
/// moves the treble more than units differ.
const SPREAD_HZ: (f64, f64) = (20.0, 10000.0);

/// Per product measured by at least `MIN_PEOPLE` people, how far one person's measurement
/// usually sits from the others', as RMS in dB, leaving out measurements with a problem.
pub fn spreads(measurements: &[Measurement], problems: &[Option<CurveProblem>]) -> HashMap<u32, f64> {
	let level = curve_math::band(LEVEL_HZ.0, LEVEL_HZ.1);
	let spread_band = curve_math::band(SPREAD_HZ.0, SPREAD_HZ.1);
	let leveled: Vec<Option<Vec<f64>>> = measurements
		.iter()
		.zip(problems)
		.map(|(measurement, problem)| {
			if problem.is_some() {
				return None;
			}
			measurement.curve.map(|curve| curve_math::leveled(curve, Some(&level)))
		})
		.collect();
	let references = references(measurements, &leveled);
	let mut squares: BTreeMap<u32, BTreeMap<u32, Vec<f64>>> = BTreeMap::new();
	for ((measurement, curve), reference) in measurements.iter().zip(&leveled).zip(&references) {
		let (Some(curve), Some(reference)) = (curve, reference) else { continue };
		let difference: Vec<f64> = curve.iter().zip(reference).map(|(value, reference)| value - reference).collect();
		let leveled_difference = curve_math::leveled(&difference, Some(&level));
		let rms = curve_math::rms(&leveled_difference, Some(&spread_band));
		squares.entry(measurement.product).or_default().entry(measurement.person).or_default().push(rms * rms);
	}
	squares
		.into_iter()
		.map(|(product, people)| {
			let per_person: Vec<f64> = people.values().map(|values| values.iter().sum::<f64>() / values.len() as f64).collect();
			(product, (per_person.iter().sum::<f64>() / per_person.len() as f64).sqrt())
		})
		.collect()
}

/// Per measurement, the median of the other people's curves of its product, one per person,
/// when at least `MIN_PEOPLE` measured it.
fn references(measurements: &[Measurement], leveled: &[Option<Vec<f64>>]) -> Vec<Option<Vec<f64>>> {
	// BTreeMaps, so people add up in the same order every run.
	let mut by_product: HashMap<u32, BTreeMap<u32, Vec<&[f64]>>> = HashMap::new();
	for (measurement, curve) in measurements.iter().zip(leveled) {
		if let Some(curve) = curve {
			by_product.entry(measurement.product).or_default().entry(measurement.person).or_default().push(curve);
		}
	}
	let person_curves: HashMap<u32, Vec<(u32, Vec<f64>)>> = by_product
		.into_iter()
		.filter(|(_, people)| people.len() >= MIN_PEOPLE)
		.map(|(product, people)| (product, people.into_iter().map(|(person, curves)| (person, mean(&curves))).collect()))
		.collect();
	measurements
		.iter()
		.map(|measurement| {
			let others: Vec<&[f64]> = person_curves
				.get(&measurement.product)?
				.iter()
				.filter(|(person, _)| *person != measurement.person)
				.map(|(_, curve)| curve.as_slice())
				.collect();
			let points = others[0].len();
			Some((0..points).map(|point| curve_math::median(others.iter().map(|curve| curve[point]).collect())).collect())
		})
		.collect()
}

fn mean(curves: &[&[f64]]) -> Vec<f64> {
	(0..curves[0].len()).map(|point| curves.iter().map(|curve| curve[point]).sum::<f64>() / curves.len() as f64).collect()
}

/// Per kind, how far a person's curve usually strays from the others at each frequency, as a
/// variance. Robust, so the strays don't set it.
fn usual_variances(measurements: &[Measurement], deviations: &[Option<Vec<f64>>]) -> HashMap<Category, Vec<f64>> {
	let mut by_category: BTreeMap<Category, Vec<&[f64]>> = BTreeMap::new();
	for (measurement, deviation) in measurements.iter().zip(deviations) {
		if let Some(deviation) = deviation {
			by_category.entry(measurement.category).or_default().push(deviation);
		}
	}
	by_category
		.into_iter()
		.map(|(category, deviations)| {
			let points = deviations[0].len();
			let variance = (0..points)
				.map(|point| {
					let spread = MAD_TO_SD * curve_math::median(deviations.iter().map(|deviation| deviation[point].abs()).collect());
					(spread * spread).max(MIN_VARIANCE_DB2)
				})
				.collect();
			(category, variance)
		})
		.collect()
}

fn mean_squared_z(deviation: &[f64], variance: &[f64], band: &[bool]) -> f64 {
	let squared_z: Vec<f64> = deviation.iter().zip(variance).map(|(value, variance)| value * value / variance).collect();
	curve_math::mean_in(&squared_z, Some(band))
}

/// Per product, the median distance of its measurements.
fn usual_for_products(measurements: &[Measurement], distances: &[Option<f64>]) -> HashMap<u32, f64> {
	let mut by_product: HashMap<u32, Vec<f64>> = HashMap::new();
	for (measurement, distance) in measurements.iter().zip(distances) {
		if let Some(distance) = distance {
			by_product.entry(measurement.product).or_default().push(*distance);
		}
	}
	by_product.into_iter().map(|(product, distances)| (product, curve_math::median(distances))).collect()
}

/// Where the distance sits: mostly the bass, mostly the treble, or all over.
fn reason(deviation: &[f64], variance: &[f64], bands: &Bands) -> CurveProblem {
	let squared_z: Vec<f64> = deviation.iter().zip(variance).map(|(value, variance)| value * value / variance).collect();
	let total: f64 = squared_z.iter().zip(&bands.scored).filter(|(_, &inside)| inside).map(|(value, _)| value).sum();
	let share = |band: &[bool]| {
		squared_z
			.iter()
			.zip(band)
			.zip(&bands.scored)
			.filter(|((_, &inside), &scored)| inside && scored)
			.map(|((value, _), _)| value)
			.sum::<f64>()
			/ total
	};
	let bass_shift = curve_math::mean_in(deviation, Some(&bands.bass));
	if share(&bands.bass) > BAND_SHARE && bass_shift < -BASS_SHIFT_DB {
		CurveProblem::BassLoss
	} else if share(&bands.bass) > BAND_SHARE && bass_shift > BASS_SHIFT_DB {
		CurveProblem::BassExcess
	} else if share(&bands.treble) > BAND_SHARE {
		CurveProblem::Treble
	} else {
		CurveProblem::FarOff
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use eq_db::grid::{self, GRID_POINTS};

	#[test]
	fn a_curve_that_lost_its_bass_is_found_and_the_rest_are_not() {
		let shape: Vec<f64> = (0..GRID_POINTS).map(|point| (point as f64 / 25.0).sin() * 3.0).collect();
		let people: Vec<Vec<f64>> = (0..6)
			.map(|person| shape.iter().enumerate().map(|(point, value)| value + ((point * (person + 3)) % 7) as f64 * 0.1).collect())
			.collect();
		let leaky: Vec<f64> =
			shape.iter().enumerate().map(|(point, value)| if grid::frequency_at(point) < 150.0 { value - 12.0 } else { *value }).collect();
		let mut measurements: Vec<Measurement> = people
			.iter()
			.enumerate()
			.map(|(person, curve)| Measurement { category: Category::Iem, product: 0, person: person as u32, curve: Some(curve) })
			.collect();
		measurements.push(Measurement { category: Category::Iem, product: 0, person: 9, curve: Some(&leaky) });
		let found = find(&measurements, &[], |_, _| None);
		assert_eq!(found.last(), Some(&Some(CurveProblem::BassLoss)));
		assert!(found[..6].iter().all(Option::is_none), "{found:?}");
	}
}

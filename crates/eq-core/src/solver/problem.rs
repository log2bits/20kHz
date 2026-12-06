//! Everything a solve needs, resampled onto one grid, plus the parameter layout.
//!
//! Parameters are `[log10 fc, gain dB, log10 q]` per slot, then the level offset in dB.

use super::error_shapes::{ErrorShapes, Misses};
use super::quantize::snap_slot;
use super::{FitLimits, Goal, Lock, Regularization, SolveError, SolveRequest, TrebleQCap, TypeLimits, Volume};
use crate::curve::{Curve, Domain};
use crate::filter::{Filter, FilterType, FrequencyBasis};
use crate::grid::{interp_log, log_grid, AUDIBLE_MAX_HZ, AUDIBLE_MIN_HZ};
use crate::profile::{Slot, SlotType};
use crate::smoothing::{smooth_onto, Smoothing};

/// Points on the grid the answer is polished and reported on, log spaced from 20 Hz to 20 kHz.
pub const GRID_POINTS: usize = 320;
/// A filter with less gain than this, in dB, does nothing audible.
pub const IDLE_GAIN_DB: f64 = 0.05;
pub const PARAMS_PER_FILTER: usize = 3;
/// How far the level offset may move from its starting guess, in dB.
const OFFSET_SEARCH_DB: f64 = 30.0;
const DEFAULT_BOOST_PENALTY: f64 = 0.1;
/// A tolerance or a pair of bounds is a range where anything counts as on target, not a
/// standard deviation. A uniform spread over a range of half width w has an SD of w / sqrt(3),
/// so an error's SD counts as sqrt(3) of it in half widths.
const HALF_WIDTH_PER_SD: f64 = 1.732_050_807_568_877_2;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum BandCost {
	/// weight * z^2, for targets and bounds alike.
	Squared,
	/// max(|z| - margin, 0)^2 plus a small cost on the EQ itself.
	KeepShape,
}

#[derive(Clone)]
pub struct Problem {
	pub(crate) frequencies: Vec<f64>,
	pub(crate) basis: FrequencyBasis,
	/// Smoothed, DF-compensated measurement. This is what gets fitted.
	pub(crate) response: Vec<f64>,
	/// Unsmoothed version, for display and the error statistics.
	pub(crate) response_unsmoothed: Vec<f64>,
	pub(crate) center: Vec<f64>,
	pub(crate) half_width: Vec<f64>,
	/// The error shapes the fit may take out of the miss, at a price.
	pub(crate) error_shapes: Option<ErrorShapes>,
	/// sqrt(weight / total weight) per point, zero outside the fit range.
	pub(crate) point_weights: Vec<f64>,
	/// 1 / sqrt(points), for terms that cover the whole range.
	pub(crate) uniform_weight: f64,
	pub(crate) erb_weights: Vec<f64>,
	pub(crate) band_cost: BandCost,
	pub(crate) regularization: Regularization,
	/// Multiplies the band cost, from `SolveOptions::band_weight`.
	pub(crate) band_weight: f64,
	pub(crate) zero_mean: bool,
	pub(crate) volume: Volume,
	pub(crate) boost_penalty: f64,
	pub(crate) max_boost: Option<f64>,
	pub(crate) has_preamp: bool,
	pub(crate) treble_q_cap: Option<TrebleQCap>,
	pub(crate) slots: Vec<Slot>,
	pub(crate) keep_order: bool,
	/// Each slot's current type. When the solver picks types, it changes as filters are placed.
	pub(crate) filter_types: Vec<FilterType>,
	/// Types the solver may put in any unlocked slot. Empty when every slot keeps its type.
	pub(crate) type_choices: Vec<SlotType>,
	pub(crate) type_limits: TypeLimits,
	/// Slots held at 0 dB because no type has room left for them. They don't count toward
	/// the type limits.
	pub(crate) parked: Vec<bool>,
	fit_limits: FitLimits,
	/// Every pair of peak slots, for the repulsion terms.
	pub(crate) peak_pairs: Vec<(usize, usize)>,
	/// Bounds per parameter: the device's, narrowed by the fit limits. A locked filter's
	/// parameters have equal bounds.
	pub(crate) lower: Vec<f64>,
	pub(crate) upper: Vec<f64>,
	/// The device's own bounds, which a lock is held to.
	device_lower: Vec<f64>,
	device_upper: Vec<f64>,
	/// Slots holding a filter the user placed. The solver works around them.
	pub(crate) locked: Vec<bool>,
	pub(crate) initial_offset: f64,
	pub(crate) seed: u64,
	/// Whether the goal is a band (bounds) rather than a target with a tolerance. Only changes labels.
	pub(crate) is_bounds: bool,
}

impl Problem {
	pub fn new(request: &SolveRequest) -> Result<Problem, SolveError> {
		Problem::with_grid(request, GRID_POINTS)
	}

	/// The same problem on a grid of `points` log-spaced points.
	pub(crate) fn with_grid(request: &SolveRequest, points: usize) -> Result<Problem, SolveError> {
		let options = &request.options;
		let profile = &request.profile;
		profile.validate().map_err(|e| SolveError(e.0))?;
		check_curve(&request.measurement, "measurement")?;
		let (fit_low, fit_high) = options.fit_range;
		if !(fit_low > 0.0 && fit_high > fit_low) {
			return Err(SolveError(format!("bad fit range {fit_low} to {fit_high} Hz")));
		}

		let frequencies = log_grid(points, AUDIBLE_MIN_HZ, AUDIBLE_MAX_HZ);
		let on_grid = |curve: Option<&Curve>, name: &str| -> Result<Option<Vec<f64>>, SolveError> {
			let Some(curve) = curve else { return Ok(None) };
			check_curve(curve, name)?;
			Ok(Some(interp_log(&frequencies, &curve.frequencies, &curve.values)))
		};
		let compensation = on_grid(request.compensation.as_ref(), "compensation")?.unwrap_or_else(|| vec![0.0; frequencies.len()]);
		let goal_compensation =
			on_grid(request.goal_compensation.as_ref(), "target rig compensation")?.unwrap_or_else(|| compensation.clone());
		let remove_df = |df: &[f64], curve: &Curve, values: Vec<f64>| -> Vec<f64> {
			match curve.meta.domain {
				Domain::Raw => values.iter().zip(df).map(|(v, d)| v - d).collect(),
				Domain::Compensated => values,
			}
		};
		let compensate = |curve: &Curve, values: Vec<f64>| remove_df(&compensation, curve, values);
		let compensate_goal = |curve: &Curve, values: Vec<f64>| remove_df(&goal_compensation, curve, values);
		let measurement = &request.measurement;
		let response = compensate(measurement, smooth_onto(measurement, options.smoothing, &frequencies));
		let response_unsmoothed = compensate(measurement, smooth_onto(measurement, Smoothing::None, &frequencies));

		let (center, half_width, band_cost, is_bounds): (Vec<f64>, Vec<f64>, BandCost, bool) = match &request.goal {
			Goal::Target { target, tolerance } | Goal::Match { target, tolerance } => {
				check_curve(target, "target")?;
				let smoothing = if matches!(request.goal, Goal::Match { .. }) { options.smoothing } else { Smoothing::None };
				let center = compensate_goal(target, smooth_onto(target, smoothing, &frequencies));
				let half = frequencies.iter().map(|&f| tolerance.at(f)).collect();
				(center, half, BandCost::Squared, false)
			}
			Goal::BoundsCenter { upper, lower } | Goal::KeepShape { upper, lower } => {
				check_curve(upper, "upper bound")?;
				check_curve(lower, "lower bound")?;
				let upper_values = compensate_goal(upper, interp_log(&frequencies, &upper.frequencies, &upper.values));
				let lower_values = compensate_goal(lower, interp_log(&frequencies, &lower.frequencies, &lower.values));
				if upper_values.iter().zip(&lower_values).any(|(u, l)| u <= l) {
					return Err(SolveError("the upper bound has to sit above the lower bound everywhere".into()));
				}
				let center = upper_values.iter().zip(&lower_values).map(|(u, l)| (u + l) / 2.0).collect();
				let half = upper_values.iter().zip(&lower_values).map(|(u, l)| (u - l) / 2.0).collect();
				let cost = if matches!(request.goal, Goal::KeepShape { .. }) { BandCost::KeepShape } else { BandCost::Squared };
				(center, half, cost, true)
			}
		};

		let weighting = options.weighting.as_ref().map(|w| interp_log(&frequencies, &w.frequencies, &w.values));
		let raw_weights: Vec<f64> = frequencies
			.iter()
			.enumerate()
			.map(|(i, &f)| {
				let in_range = if f >= fit_low * (1.0 - 1e-9) && f <= fit_high * (1.0 + 1e-9) { 1.0 } else { 0.0 };
				in_range * weighting.as_ref().map_or(1.0, |w| w[i].max(0.0))
			})
			.collect();
		let total_weight: f64 = raw_weights.iter().sum();
		if total_weight <= 0.0 {
			return Err(SolveError("nothing to fit: the fit range or weighting leaves no points".into()));
		}
		let point_weights: Vec<f64> = raw_weights.iter().map(|w| (w / total_weight).sqrt()).collect();
		let miss_error = options.miss_error.as_ref().filter(|_| band_cost == BandCost::Squared);
		let (half_width, error_shapes) = match miss_error {
			None => (half_width, None),
			Some(error) => {
				check_curve(&error.leftover, "miss error")?;
				for shape in &error.shapes {
					check_curve(shape, "miss error shape")?;
				}
				let leftover = interp_log(&frequencies, &error.leftover.frequencies, &error.leftover.values);
				// Variances add, with the error in half widths like the range it's added to.
				let widened: Vec<f64> = half_width.iter().zip(&leftover).map(|(half, sd)| half.hypot(sd * HALF_WIDTH_PER_SD)).collect();
				let shapes = ErrorShapes::new(&error.shapes, HALF_WIDTH_PER_SD, &frequencies, &widened, &point_weights);
				(widened, Some(shapes))
			}
		};

		let slots = profile.slots();
		let filter_types: Vec<FilterType> = slots.iter().map(|s| s.slot_type.into()).collect();
		// With no preamp to make room, avoiding clipping means the filters only cut.
		let only_cuts = options.volume == Volume::AvoidClipping && !profile.preamp;
		let (device_lower, device_upper) = parameter_bounds(&slots, only_cuts);
		let (lower, upper) = fit_bounds(&slots, &device_lower, &device_upper, &options.fit_limits);
		let mut offsets: Vec<f64> = center.iter().zip(&response).map(|(c, r): (&f64, &f64)| c - r).collect();
		offsets.sort_by(f64::total_cmp);
		let middle = offsets.len() / 2;
		let initial_offset = (offsets[middle - 1] + offsets[middle]) / 2.0;
		let (mut lower, mut upper) = (lower, upper);
		lower.push(initial_offset - OFFSET_SEARCH_DB);
		upper.push(initial_offset + OFFSET_SEARCH_DB);

		let keep_volume = options.volume == Volume::KeepVolume;
		// Only the free mode keeps the old cost on boosts with a preamp. The other modes set the
		// preamp from the result, so boosts cost nothing extra.
		let boost_penalty =
			options.boost_penalty.unwrap_or(if profile.preamp && options.volume == Volume::Free { DEFAULT_BOOST_PENALTY } else { 0.0 });
		Ok(Problem {
			basis: FrequencyBasis::new(&frequencies, profile.sample_rate),
			erb_weights: erb_weights(&frequencies),
			uniform_weight: 1.0 / (frequencies.len() as f64).sqrt(),
			frequencies,
			response,
			response_unsmoothed,
			center,
			half_width,
			error_shapes,
			point_weights,
			band_cost,
			regularization: options.regularization.unwrap_or_else(|| Regularization::for_goal(&request.goal)),
			band_weight: options.band_weight.max(0.0),
			// With a preamp the preamp keeps the volume, so the filters are free.
			zero_mean: keep_volume && !profile.preamp,
			volume: options.volume,
			boost_penalty,
			max_boost: profile.max_boost,
			has_preamp: profile.preamp,
			treble_q_cap: options.treble_q_cap,
			keep_order: profile.keep_order,
			slots,
			type_choices: if options.free_types.is_some() { profile.type_choices.clone() } else { Vec::new() },
			type_limits: options.free_types.unwrap_or_default(),
			parked: vec![false; filter_types.len()],
			fit_limits: options.fit_limits,
			locked: vec![false; filter_types.len()],
			peak_pairs: peak_pairs(&filter_types),
			filter_types,
			lower,
			upper,
			device_lower: device_lower.clone(),
			device_upper: device_upper.clone(),
			initial_offset,
			seed: options.seed,
			is_bounds,
		})
	}

	pub fn filter_count(&self) -> usize {
		self.slots.len()
	}

	pub fn param_count(&self) -> usize {
		self.slots.len() * PARAMS_PER_FILTER + 1
	}

	pub(crate) fn offset_index(&self) -> usize {
		self.param_count() - 1
	}

	pub(crate) fn is_fixed(&self, param: usize) -> bool {
		self.lower[param] == self.upper[param]
	}

	/// Holds each locked filter where it is, on the device grid, by pinning its bounds.
	/// When the solver picks types, a lock's type is held too, and the other slots are parked
	/// and refilled within the type limits.
	pub(crate) fn lock(&mut self, locks: &[Lock]) -> Result<(), SolveError> {
		for lock in locks {
			if lock.slot >= self.filter_count() {
				return Err(SolveError(format!("can't lock filter {}, the profile has {}", lock.slot + 1, self.filter_count())));
			}
			if let Some(slot_type) = lock.filter_type.filter(|slot_type| self.type_choices.contains(slot_type)) {
				self.retype(lock.slot, slot_type);
			}
			let params = self.locked_params(lock);
			let base = lock.slot * PARAMS_PER_FILTER;
			for (k, value) in params.into_iter().enumerate() {
				self.lower[base + k] = value;
				self.upper[base + k] = value;
			}
			self.locked[lock.slot] = true;
		}
		if self.picks_types() {
			self.park_unlocked();
			self.fill_parked_slots();
		}
		Ok(())
	}

	pub(crate) fn picks_types(&self) -> bool {
		!self.type_choices.is_empty()
	}

	/// The types a slot could hold: its own, unless the solver picks types and it isn't locked.
	pub(crate) fn type_options(&self, slot: usize) -> Vec<SlotType> {
		if self.picks_types() && !self.locked[slot] {
			self.type_choices.clone()
		} else {
			vec![self.slots[slot].slot_type]
		}
	}

	/// Whether one more filter of this type fits under its limit.
	pub(crate) fn has_room_for(&self, slot_type: SlotType) -> bool {
		let in_use = (0..self.filter_count()).filter(|&slot| !self.parked[slot] && self.slots[slot].slot_type == slot_type).count();
		in_use < self.type_limits.limit(slot_type)
	}

	/// Each slot's type, or None for a parked one.
	pub(crate) fn typing(&self) -> Vec<Option<SlotType>> {
		(0..self.filter_count()).map(|slot| (!self.parked[slot]).then_some(self.slots[slot].slot_type)).collect()
	}

	/// Sets every unlocked slot's type, or parks it for None.
	pub(crate) fn set_typing(&mut self, typing: &[Option<SlotType>]) {
		for (slot, &wanted) in typing.iter().enumerate() {
			if self.locked[slot] {
				continue;
			}
			match wanted {
				Some(slot_type) => self.retype(slot, slot_type),
				None => self.park(slot),
			}
		}
	}

	/// Types to match `filters`, as drawn on screen. Filters doing something keep their type
	/// while it has room, biggest first, so a stricter limit drops the weakest ones. The rest
	/// are parked and refilled within the limits.
	pub(crate) fn type_from_filters(&mut self, filters: &[Filter]) {
		if !self.picks_types() {
			return;
		}
		self.park_unlocked();
		let wanted = |slot: usize| -> Option<(SlotType, f64)> {
			let filter = filters.get(slot)?;
			let slot_type = SlotType::from_filter_type(filter.filter_type)?;
			(filter.gain.abs() >= IDLE_GAIN_DB && self.type_choices.contains(&slot_type)).then_some((slot_type, filter.gain.abs()))
		};
		let mut active: Vec<(usize, SlotType, f64)> = (0..self.filter_count())
			.filter(|&slot| !self.locked[slot])
			.filter_map(|slot| wanted(slot).map(|(t, size)| (slot, t, size)))
			.collect();
		active.sort_by(|a, b| b.2.total_cmp(&a.2).then(a.0.cmp(&b.0)));
		for (slot, slot_type, _) in active {
			if self.has_room_for(slot_type) {
				self.retype(slot, slot_type);
			}
		}
		self.fill_parked_slots();
	}

	pub(crate) fn park_unlocked(&mut self) {
		for slot in 0..self.filter_count() {
			if !self.locked[slot] {
				self.park(slot);
			}
		}
	}

	/// Gives each parked slot the first type with room, peaks first, so a later fit can still
	/// use it. A slot no type has room for stays parked.
	pub(crate) fn fill_parked_slots(&mut self) {
		for slot in 0..self.filter_count() {
			if !self.parked[slot] || self.locked[slot] {
				continue;
			}
			let preferred = [SlotType::Peak, SlotType::LowShelf, SlotType::HighShelf];
			if let Some(slot_type) = preferred.into_iter().find(|&t| self.type_choices.contains(&t) && self.has_room_for(t)) {
				self.retype(slot, slot_type);
			}
		}
	}

	/// Switches a slot's type, with the fit limits for the new type.
	pub(crate) fn retype(&mut self, slot: usize, slot_type: SlotType) {
		let base = slot * PARAMS_PER_FILTER;
		self.slots[slot].slot_type = slot_type;
		self.filter_types[slot] = slot_type.into();
		self.parked[slot] = false;
		if !self.locked[slot] {
			let bounds = slot_fit_bounds(&self.device_lower[base..], &self.device_upper[base..], slot_type, &self.fit_limits);
			for (k, (low, high)) in bounds.into_iter().enumerate() {
				(self.lower[base + k], self.upper[base + k]) = (low, high);
			}
		}
		self.peak_pairs = peak_pairs(&self.filter_types);
	}

	fn park(&mut self, slot: usize) {
		let base = slot * PARAMS_PER_FILTER;
		self.parked[slot] = true;
		self.lower[base + 1] = 0.0;
		self.upper[base + 1] = 0.0;
	}

	/// The gains a slot allows when in use, even while it's parked. A lock pins it.
	pub(crate) fn gain_range(&self, slot: usize) -> (f64, f64) {
		let gain = slot * PARAMS_PER_FILTER + 1;
		if self.locked[slot] {
			(self.lower[gain], self.upper[gain])
		} else {
			(self.device_lower[gain], self.device_upper[gain])
		}
	}

	/// Where a slot's frequency and Q may go with this type, in log10. Lets the pursuit only
	/// offer shapes a slot could take.
	pub(crate) fn fit_range(&self, slot: usize, slot_type: SlotType) -> [(f64, f64); PARAMS_PER_FILTER] {
		let base = slot * PARAMS_PER_FILTER;
		slot_fit_bounds(&self.device_lower[base..], &self.device_upper[base..], slot_type, &self.fit_limits)
	}

	/// The same problem with its slots moved into `order`, as `reorder_slots` moves parameters.
	pub(crate) fn with_slot_order(&self, order: &[usize]) -> Problem {
		let mut reordered = self.clone();
		for (position, &slot) in order.iter().enumerate() {
			reordered.slots[position] = self.slots[slot].clone();
			reordered.filter_types[position] = self.filter_types[slot];
			reordered.parked[position] = self.parked[slot];
			reordered.locked[position] = self.locked[slot];
			for k in 0..PARAMS_PER_FILTER {
				let (to, from) = (position * PARAMS_PER_FILTER + k, slot * PARAMS_PER_FILTER + k);
				reordered.lower[to] = self.lower[from];
				reordered.upper[to] = self.upper[from];
				reordered.device_lower[to] = self.device_lower[from];
				reordered.device_upper[to] = self.device_upper[from];
			}
		}
		reordered.peak_pairs = peak_pairs(&reordered.filter_types);
		reordered
	}

	/// A lock's parameters, inside the slot's limits and snapped to the device grid.
	pub(crate) fn locked_params(&self, lock: &Lock) -> [f64; PARAMS_PER_FILTER] {
		let base = lock.slot * PARAMS_PER_FILTER;
		let mut params = vec![0.0; self.param_count()];
		let wanted = [lock.frequency.max(f64::MIN_POSITIVE).log10(), lock.gain, lock.q.max(f64::MIN_POSITIVE).log10()];
		for (k, value) in wanted.into_iter().enumerate() {
			params[base + k] = value.clamp(self.device_lower[base + k], self.device_upper[base + k]);
		}
		snap_slot(self, &mut params, lock.slot);
		[params[base], params[base + 1], params[base + 2]]
	}

	pub(crate) fn is_quantized(&self) -> bool {
		self.slots.iter().any(|s| s.fc.is_quantized() || s.gain.is_quantized() || s.q.is_quantized())
	}

	pub(crate) fn filter_from_params(&self, params: &[f64], slot: usize) -> Filter {
		let base = slot * PARAMS_PER_FILTER;
		Filter {
			filter_type: self.filter_types[slot],
			frequency: 10f64.powf(params[base]),
			gain: params[base + 1],
			q: 10f64.powf(params[base + 2]),
		}
	}

	pub(crate) fn filter_curve_into(&self, params: &[f64], slot: usize, out: &mut [f64]) {
		let base = slot * PARAMS_PER_FILTER;
		self.basis.magnitude_db_into(
			self.filter_types[slot],
			10f64.powf(params[base]),
			params[base + 1],
			10f64.powf(params[base + 2]),
			out,
		);
	}

	/// The summed EQ of every slot, in dB.
	pub(crate) fn eq_curve(&self, params: &[f64]) -> Vec<f64> {
		let mut eq = vec![0.0; self.frequencies.len()];
		let filters = (0..self.filter_count()).map(|slot| {
			let base = slot * PARAMS_PER_FILTER;
			(self.filter_types[slot], 10f64.powf(params[base]), params[base + 1], 10f64.powf(params[base + 2]))
		});
		self.basis.chain_db_into(filters, &mut eq);
		eq
	}

	pub(crate) fn filter_curves(&self, params: &[f64]) -> Vec<Vec<f64>> {
		(0..self.filter_count())
			.map(|slot| {
				let mut curve = vec![0.0; self.frequencies.len()];
				self.filter_curve_into(params, slot, &mut curve);
				curve
			})
			.collect()
	}

	pub(crate) fn output_filters(&self, params: &[f64]) -> Vec<Filter> {
		(0..self.filter_count()).map(|slot| self.filter_from_params(params, slot)).collect()
	}

	/// The order the answer lists slots in, as solver slot indices. Identical slots are
	/// interchangeable, so each group of them is sorted by frequency with unused ones last,
	/// within the positions the group already holds. Filter numbers then read left to right
	/// on a graph, and a shelf or a slot with its own limits keeps its number.
	pub(crate) fn output_order(&self, params: &[f64]) -> Vec<usize> {
		let is_idle = |slot: usize| params[slot * PARAMS_PER_FILTER + 1].abs() < IDLE_GAIN_DB;
		let mut order: Vec<usize> = (0..self.filter_count()).collect();
		if self.keep_order {
			return order;
		}
		let mut grouped = vec![false; self.filter_count()];
		for first in 0..self.filter_count() {
			if grouped[first] {
				continue;
			}
			let positions: Vec<usize> = (first..self.filter_count()).filter(|&slot| self.interchangeable(slot, first)).collect();
			let mut members = positions.clone();
			members.sort_by(|&a, &b| {
				is_idle(a).cmp(&is_idle(b)).then(params[a * PARAMS_PER_FILTER].total_cmp(&params[b * PARAMS_PER_FILTER]))
			});
			for (&position, &member) in positions.iter().zip(&members) {
				order[position] = member;
				grouped[position] = true;
			}
		}
		order
	}

	/// Slots with the same limits. When the solver picks types, the type doesn't matter.
	fn interchangeable(&self, a: usize, b: usize) -> bool {
		let (a, b) = (&self.slots[a], &self.slots[b]);
		(self.picks_types() || a.slot_type == b.slot_type) && a.fc == b.fc && a.gain == b.gain && a.q == b.q
	}

	/// `params` with the slots moved into `order`.
	pub(crate) fn reorder_slots(&self, params: &[f64], order: &[usize]) -> Vec<f64> {
		let mut reordered: Vec<f64> =
			order.iter().flat_map(|&slot| params[slot * PARAMS_PER_FILTER..(slot + 1) * PARAMS_PER_FILTER].iter().copied()).collect();
		reordered.push(params[self.offset_index()]);
		reordered
	}

	/// Indices of points inside the fit range.
	pub(crate) fn fitted_points(&self) -> impl Iterator<Item = usize> + '_ {
		(0..self.frequencies.len()).filter(|&i| self.point_weights[i] > 0.0)
	}

	/// How far `response + eq + offset` misses the goal at each point, in half widths, after
	/// taking out the likeliest measurement error.
	pub(crate) fn misses(&self, eq: &[f64], offset: f64) -> Misses {
		let z: Vec<f64> =
			(0..self.frequencies.len()).map(|i| (self.response[i] + eq[i] + offset - self.center[i]) / self.half_width[i]).collect();
		match &self.error_shapes {
			Some(shapes) => shapes.remove_from(z),
			None => Misses { z, shape_amounts: Vec::new() },
		}
	}
}

fn check_curve(curve: &Curve, label: &str) -> Result<(), SolveError> {
	if curve.len() < 2 {
		return Err(SolveError(format!("the {label} needs at least two points")));
	}
	if curve.values.iter().chain(&curve.frequencies).any(|v| !v.is_finite()) {
		return Err(SolveError(format!("the {label} has values that aren't numbers")));
	}
	Ok(())
}

fn peak_pairs(filter_types: &[FilterType]) -> Vec<(usize, usize)> {
	let peaks: Vec<usize> = (0..filter_types.len()).filter(|&s| filter_types[s] == FilterType::Peak).collect();
	peaks.iter().enumerate().flat_map(|(position, &i)| peaks[position + 1..].iter().map(move |&j| (i, j))).collect()
}

fn parameter_bounds(slots: &[Slot], cuts_only: bool) -> (Vec<f64>, Vec<f64>) {
	let mut lower = Vec::with_capacity(slots.len() * PARAMS_PER_FILTER + 1);
	let mut upper = Vec::with_capacity(slots.len() * PARAMS_PER_FILTER + 1);
	for slot in slots {
		let gain_max = if cuts_only { slot.gain.max().min(0.0) } else { slot.gain.max() };
		lower.extend([slot.fc.min().log10(), slot.gain.min().min(gain_max), slot.q.min().log10()]);
		upper.extend([slot.fc.max().log10(), gain_max, slot.q.max().log10()]);
	}
	(lower, upper)
}

/// The device's bounds narrowed by the fit limits on Q and shelf frequency, all in log10.
fn fit_bounds(slots: &[Slot], device_lower: &[f64], device_upper: &[f64], limits: &FitLimits) -> (Vec<f64>, Vec<f64>) {
	let (mut lower, mut upper) = (device_lower.to_vec(), device_upper.to_vec());
	for (index, slot) in slots.iter().enumerate() {
		let base = index * PARAMS_PER_FILTER;
		let bounds = slot_fit_bounds(&device_lower[base..], &device_upper[base..], slot.slot_type, limits);
		for (k, (low, high)) in bounds.into_iter().enumerate() {
			(lower[base + k], upper[base + k]) = (low, high);
		}
	}
	(lower, upper)
}

/// One slot's bounds for a type: the device's (starting at `device_lower[0]`), narrowed by the
/// fit limits on Q and shelf frequency.
fn slot_fit_bounds(device_lower: &[f64], device_upper: &[f64], slot_type: SlotType, limits: &FitLimits) -> [(f64, f64); PARAMS_PER_FILTER] {
	let split = limits.shelf_split_hz.log10();
	let (q_wanted, fc_wanted) = match slot_type {
		SlotType::Peak => ((limits.peak_q_min.log10(), limits.peak_q_max.log10()), (f64::NEG_INFINITY, f64::INFINITY)),
		SlotType::LowShelf => ((limits.shelf_q_min.log10(), limits.shelf_q_max.log10()), (f64::NEG_INFINITY, split)),
		SlotType::HighShelf => ((limits.shelf_q_min.log10(), limits.shelf_q_max.log10()), (split, f64::INFINITY)),
	};
	[
		narrow((device_lower[0], device_upper[0]), fc_wanted),
		(device_lower[1], device_upper[1]),
		narrow((device_lower[2], device_upper[2]), q_wanted),
	]
}

/// `device` narrowed to `wanted`. Where they don't overlap (a device whose shelves only go to
/// Q 2, say), the device value nearest `wanted` wins.
fn narrow(device: (f64, f64), wanted: (f64, f64)) -> (f64, f64) {
	let (low, high) = (device.0.max(wanted.0), device.1.min(wanted.1));
	if low <= high {
		(low, high)
	} else if device.1 < wanted.0 {
		(device.1, device.1)
	} else {
		(device.0, device.0)
	}
}

/// Weight of each log-spaced grid point on the ERB-number axis, summing to 1.
fn erb_weights(frequencies: &[f64]) -> Vec<f64> {
	let raw: Vec<f64> = frequencies
		.iter()
		.map(|&f| {
			let u = 4.37 * f / 1000.0;
			u / (u + 1.0)
		})
		.collect();
	let total: f64 = raw.iter().sum();
	raw.iter().map(|w| w / total).collect()
}

#[cfg(test)]
mod tests {
	use super::HALF_WIDTH_PER_SD;

	#[test]
	fn a_uniform_range_has_an_sd_of_its_half_width_over_root_three() {
		assert!((HALF_WIDTH_PER_SD - 3f64.sqrt()).abs() < 1e-15);
	}
}

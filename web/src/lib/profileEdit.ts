// Hand edits to a device profile. Every edit works on the expanded slot list, and the result
// is always a per-slot profile.

import type { DeviceProfile, Filter, Slot, SlotType, TypeLimits, ValueRange } from './types';

export const SLOT_TYPE_LABELS: Record<SlotType, string> = { peak: 'Peak', low_shelf: 'Low shelf', high_shelf: 'High shelf' };
export const SLOT_TYPES = Object.keys(SLOT_TYPE_LABELS) as SlotType[];

/** What a filter added by hand can do when there's no other filter to copy. */
const DEFAULT_SLOT: Slot = { type: 'peak', fc: [20, 20000], gain: [-12, 12], q: [0.2, 6] };
const DEFAULT_SAMPLE_RATE = 48000;

/** A deep copy that also works on Svelte state proxies, which structuredClone rejects. */
function copy<T>(value: T): T {
	return JSON.parse(JSON.stringify(value));
}

/** Every slot, with a uniform profile expanded. */
export function slotsOf(profile: DeviceProfile): Slot[] {
	if (Array.isArray(profile.slots)) return profile.slots.map((slot) => copy(slot));
	const { count, ...slot } = profile.slots;
	return Array.from({ length: count }, () => copy(slot));
}

export function withSlots(profile: DeviceProfile, slots: Slot[]): DeviceProfile {
	return { ...profile, slots };
}

export function blankProfile(): DeviceProfile {
	return { name: 'Custom', sample_rate: DEFAULT_SAMPLE_RATE, preamp: true, cuts_only: false, type_choices: [...SLOT_TYPES], slots: [] };
}

/** A new slot with the same limits as `like`, or the defaults. */
export function slotLike(like: Slot | undefined): Slot {
	return copy(like ?? DEFAULT_SLOT);
}

export function rangeMin(range: ValueRange): number {
	return Array.isArray(range) ? range[0] : Math.min(...range.values);
}

export function rangeMax(range: ValueRange): number {
	return Array.isArray(range) ? range[1] : Math.max(...range.values);
}

/** A 0 dB filter in the middle of a slot's range, for a slot that has no filter yet. */
export function idleFilterFor(slot: Slot): Filter {
	const frequency = Math.sqrt(rangeMin(slot.fc) * rangeMax(slot.fc));
	const q = Math.min(Math.max(1, rangeMin(slot.q)), rangeMax(slot.q));
	return { type: slot.type, frequency, gain: 0, q };
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
	const moved = [...items];
	const [item] = moved.splice(from, 1);
	moved.splice(to, 0, item);
	return moved;
}

export function sameSlot(a: Slot, b: Slot): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** Where the default layout puts things: shelves at the usual corners, peaks an octave apart
 *  from 31.5 Hz, with the Qs most EQ apps start at. */
const LOW_SHELF_HZ = 105;
const HIGH_SHELF_HZ = 10000;
const LOWEST_PEAK_HZ = 31.5;
const HIGHEST_PEAK_HZ = 16000;
const SHELF_Q = 0.71;
/** One octave wide. */
const PEAK_Q = 1.41;

function clampTo(range: ValueRange, value: number): number {
	return Math.min(Math.max(value, rangeMin(range)), rangeMax(range));
}

/** 0 dB filters laid out the way a person would start: peaks spread evenly in log frequency
 *  across slots that share a range, and a slot with its own band in the middle of it. */
export function defaultFilters(slots: Slot[]): Filter[] {
	const peaks = slots.filter((slot) => slot.type === 'peak');
	const shared = peaks.every((slot) => sameSlot(slot, peaks[0]));
	let peakIndex = 0;
	return slots.map((slot) => {
		if (slot.type !== 'peak') {
			const frequency = clampTo(slot.fc, slot.type === 'low_shelf' ? LOW_SHELF_HZ : HIGH_SHELF_HZ);
			return { type: slot.type, frequency, gain: 0, q: clampTo(slot.q, SHELF_Q) };
		}
		const position = peaks.length > 1 ? peakIndex / (peaks.length - 1) : 0.5;
		peakIndex += 1;
		const spread = LOWEST_PEAK_HZ * (HIGHEST_PEAK_HZ / LOWEST_PEAK_HZ) ** position;
		const frequency = shared ? clampTo(slot.fc, spread) : Math.sqrt(rangeMin(slot.fc) * rangeMax(slot.fc));
		return { type: 'peak', frequency, gain: 0, q: clampTo(slot.q, PEAK_Q) };
	});
}

/** A 0 dB filter of `type` for a new slot, in the middle (on a log scale) of the widest gap
 *  between `filters`, inside what the slot allows. */
export function filterForNewSlot(slot: Slot, filters: Filter[], type: SlotType): Filter {
	const low = Math.log(Math.max(rangeMin(slot.fc), LOWEST_PEAK_HZ));
	const high = Math.log(Math.min(rangeMax(slot.fc), HIGHEST_PEAK_HZ));
	const taken = filters.map((filter) => Math.log(filter.frequency)).filter((position) => position > low && position < high);
	const edges = [low, ...taken.sort((a, b) => a - b), high];
	let widest = 0;
	for (let index = 1; index < edges.length - 1; index++) {
		if (edges[index + 1] - edges[index] > edges[widest + 1] - edges[widest]) widest = index;
	}
	const frequency = clampTo(slot.fc, Math.exp((edges[widest] + edges[widest + 1]) / 2));
	return { type, frequency, gain: 0, q: clampTo(slot.q, type === 'peak' ? PEAK_Q : SHELF_Q) };
}

/** A preset ready to use. Any filter can be any type, since the solver picks types within
 *  the type limits, and the table can switch one by hand. */
export function editableProfile(profile: DeviceProfile): DeviceProfile {
	return { ...profile, type_choices: [...SLOT_TYPES] };
}

/** The shelf limits a preset starts with. An app that lets any filter be any type and lists
 *  only peaks starts with no limits. Otherwise its own layout sets them, like no shelves for
 *  Logitech G Hub or one of each for a 2-shelf layout. Peaks are never limited, so raising
 *  the most filters adds peaks. */
export function presetTypeLimits(profile: DeviceProfile): Required<TypeLimits> {
	const slots = slotsOf(profile);
	const allPeaks = slots.every((slot) => slot.type === 'peak');
	if ((profile.type_choices?.length ?? 0) > 0 && allPeaks) return { peak: null, low_shelf: null, high_shelf: null };
	const count = (type: SlotType) => slots.filter((slot) => slot.type === type).length;
	return { peak: null, low_shelf: count('low_shelf'), high_shelf: count('high_shelf') };
}

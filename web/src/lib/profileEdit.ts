// Hand edits to a device profile. Every edit works on the expanded slot list, and the result
// is always a per-slot profile.

import type { DeviceProfile, Filter, Slot, SlotType, ValueRange } from './types';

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
	return { name: 'Custom', sample_rate: DEFAULT_SAMPLE_RATE, preamp: true, cuts_only: false, slots: [copy(DEFAULT_SLOT)] };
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

// The device: built-in and uploaded profiles, and hand edits to the filter slots. Also holds
// the DF curves for the curve settings, and the conversions to the 5128 that go with them.

import { checkProfile } from './core';
import type { Studio } from './studio.svelte';
import { blankProfile, clampTo, editableProfile, filterForNewSlot, moveItem, presetTypeLimits, slotLike, slotsOf, withSlots } from './profileEdit';
import { DEFAULT_VOLUME, type AppVolume } from './request';
import type { DeviceProfile, Filter, NamedCurve, RigConversion, Slot, ValueRange } from './types';

/** The device menu's entry for a profile built or changed by hand. */
export const CUSTOM_PROFILE = 'custom';
/** The software the EQ starts on. */
export const DEFAULT_PROFILE = 'Equalizer APO';
const EDITED_SUFFIX = ' (edited)';

/** The software's own volume setting, or the app's default. Free is the CLI's, not offered here. */
function presetVolume(profile: DeviceProfile): AppVolume {
	return profile.volume && profile.volume !== 'free' ? profile.volume : DEFAULT_VOLUME;
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class Setup {
	profiles = $state<DeviceProfile[]>([]);
	compensations = $state<NamedCurve[]>([]);
	/** From the database: what to add after each DF to read like a 5128. */
	conversions = $state.raw<RigConversion[]>([]);
	/** The device menu's choice. `CUSTOM_PROFILE` once anything was changed by hand. */
	profileName = $state('');
	customProfiles = $state<DeviceProfile[]>([]);
	loadError = $state('');

	constructor(private studio: Studio) {}

	get allProfiles(): DeviceProfile[] {
		return [...this.profiles, ...this.customProfiles];
	}

	get profile(): DeviceProfile | null {
		return this.studio.inputs.profile;
	}

	get slots(): Slot[] {
		return this.profile ? slotsOf(this.profile) : [];
	}

	/** Fills every device field from a built-in or uploaded profile, or a blank one. */
	chooseProfile(name: string): void {
		this.profileName = name;
		const chosen = name === CUSTOM_PROFILE ? blankProfile() : this.allProfiles.find((profile) => profile.name === name);
		if (!chosen) {
			this.studio.update({ profile: null });
			return;
		}
		const profile = structuredClone($state.snapshot(chosen)) as DeviceProfile;
		this.studio.update({ profile: editableProfile(profile), typeLimits: presetTypeLimits(profile), volume: presetVolume(profile) });
	}

	/** Applies a hand edit. `sources[i]` is the old slot new slot i came from, or null. */
	private edit(next: DeviceProfile, sources: (number | null)[], mode: 'settle' | 'full' = 'full', added?: Filter): void {
		const name = this.profileName === CUSTOM_PROFILE || next.name.endsWith(EDITED_SUFFIX) ? next.name : next.name + EDITED_SUFFIX;
		this.profileName = CUSTOM_PROFILE;
		this.studio.editProfile({ ...next, name }, sources, mode, added);
	}

	private unchangedSlots(): number[] {
		return this.slots.map((_, index) => index);
	}

	/** Device-wide fields: sample rate, preamp, cuts only, max boost, type choices, order. */
	editDevice(change: Partial<Omit<DeviceProfile, 'slots'>>): void {
		if (this.profile) this.edit({ ...withSlots(this.profile, this.slots), ...change }, this.unchangedSlots());
	}

	editSlot(index: number, slot: Slot): void {
		if (!this.profile) return;
		const slots = this.slots;
		slots[index] = slot;
		this.edit(withSlots(this.profile, slots), this.unchangedSlots());
	}

	/** Sets one of the limits, Hz, dB or Q, to the same range on every filter. */
	setEveryRange(field: 'fc' | 'gain' | 'q', range: ValueRange): void {
		if (this.profile) this.edit(withSlots(this.profile, this.slots.map((slot) => ({ ...slot, [field]: structuredClone(range) }))), this.unchangedSlots());
	}

	setEverySlot(slot: Slot): void {
		if (this.profile) this.edit(withSlots(this.profile, this.slots.map(() => structuredClone(slot))), this.unchangedSlots());
	}

	setFilterCount(count: number): void {
		const slots = this.slots;
		if (!this.profile || !Number.isInteger(count) || count < 0 || count === slots.length) return;
		const kept = slots.slice(0, count);
		const added = Array.from({ length: Math.max(0, count - slots.length) }, () => slotLike(slots[slots.length - 1]));
		const sources = [...kept.map((_, index) => index), ...added.map(() => null)];
		this.edit(withSlots(this.profile, [...kept, ...added]), sources);
	}

	/** One frequency range per filter, like the bands Nothing X gives each one. The count
	 *  follows the bands, and each filter keeps its gain and Q limits. */
	setBands(bands: ValueRange[]): void {
		const slots = this.slots;
		if (!this.profile || bands.length === 0) return;
		const next = bands.map((fc, index) => ({ ...slotLike(slots[Math.min(index, slots.length - 1)]), fc: structuredClone(fc) }));
		const sources = bands.map((_, index) => (index < slots.length ? index : null));
		this.edit(withSlots(this.profile, next), sources);
	}

	/** A name typed by hand is kept as is, without the edited mark. */
	rename(name: string): void {
		if (!this.profile || name === '' || name === this.profile.name) return;
		this.profileName = CUSTOM_PROFILE;
		this.studio.editProfile({ ...withSlots(this.profile, this.slots), name }, this.unchangedSlots(), 'full');
	}

	/** Adds a peak by hand, pinned at `at` or else in the widest gap between the filters in use.
	 *  It takes an unused slot when the solver left one, so the most filters only grows when it
	 *  has to. Returns the slot it went in. */
	addFilter(at?: { frequency: number; gain: number }): number | null {
		const profile = this.profile;
		if (!profile) return null;
		const filters = this.studio.shown?.filters ?? [];
		const inUse = filters.filter((filter, slot) => !this.studio.isSpare(slot, filter));
		const spare = filters.findIndex((filter, slot) => this.studio.isSpare(slot, filter));
		const typeFor = (slot: Slot) => (profile.type_choices?.includes('peak') ? 'peak' : slot.type);
		const newFilter = (slot: Slot): Filter => {
			const filter = filterForNewSlot(slot, inUse, typeFor(slot));
			return at ? { ...filter, frequency: clampTo(slot.fc, at.frequency), gain: clampTo(slot.gain, at.gain) } : filter;
		};
		if (spare >= 0) {
			this.studio.pinAt(spare, newFilter(this.slots[spare]));
			return spare;
		}
		const slots = this.slots;
		const slot = slotLike(slots[slots.length - 1]);
		this.edit(withSlots(profile, [...slots, slot]), [...slots.map((_, index) => index), null], 'full', newFilter(slot));
		return slots.length;
	}

	/** Takes a filter out, along with any the solver left unused, so the list loses exactly
	 *  that one and the solver doesn't just refill it. */
	removeFilter(index: number): void {
		const slots = this.slots;
		if (!this.profile || slots.length === 0) return;
		const filters = this.studio.shown?.filters ?? [];
		const kept = this.unchangedSlots().filter((slot) => slot !== index && !(filters[slot] && this.studio.isSpare(slot, filters[slot])));
		this.edit(withSlots(this.profile, kept.map((slot) => slots[slot])), kept);
	}

	/** Moves a filter in the list. Sorting by frequency would undo it, so that turns off. */
	moveFilter(from: number, to: number): void {
		if (!this.profile || from === to) return;
		const sources = moveItem(this.unchangedSlots(), from, to);
		const slots = this.slots;
		this.edit({ ...withSlots(this.profile, sources.map((slot) => slots[slot])), keep_order: true }, sources, 'settle');
	}

	async uploadProfile(file: File): Promise<void> {
		try {
			const profile = checkProfile(await file.text());
			this.customProfiles = [...this.customProfiles.filter((p) => p.name !== profile.name), profile];
			this.chooseProfile(profile.name);
		} catch (error) {
			this.loadError = `${file.name}: ${errorText(error)}`;
		}
	}
}

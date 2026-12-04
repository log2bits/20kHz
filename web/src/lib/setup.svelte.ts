// What the user picked in the Setup tab: files, DF, goal curves, device. The top bar and the
// Setup tab both change it, and it turns the picks into Studio inputs.

import { checkProfile } from './core';
import { curveFromFiles, fetchExampleCurve, type Example, type LoadedCurve } from './loading';
import type { Studio } from './studio.svelte';
import { blankProfile, moveItem, slotLike, slotsOf, withSlots } from './profileEdit';
import type { DeviceProfile, NamedCurve, Slot } from './types';

export type CurveSlot = 'measurement' | 'compensation' | 'upper' | 'lower' | 'target' | 'targetCompensation';
export const CUSTOM_COMPENSATION = 'custom';
export const NO_COMPENSATION = 'none';
/** The target menu's choice for a target made on the measurement's rig. */
export const SAME_RIG = 'same';
/** The device menu's entry for a profile built or changed by hand. */
export const CUSTOM_PROFILE = 'custom';
/** Two shelves and ten peaks, the layout most people start from by hand. */
export const DEFAULT_PROFILE = 'Equalizer APO, 2 shelves and 10 peaks';
const EDITED_SUFFIX = ' (edited)';

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class Setup {
	profiles = $state<DeviceProfile[]>([]);
	compensations = $state<NamedCurve[]>([]);
	/** What the parser found in each loaded file, shown under its input. */
	loaded = $state<Partial<Record<CurveSlot, LoadedCurve>>>({});
	compensationChoice = $state(NO_COMPENSATION);
	targetCompensationChoice = $state(SAME_RIG);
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

	async loadFiles(slot: CurveSlot, files: FileList | File[]): Promise<void> {
		if (files.length === 0) return;
		this.loadError = '';
		try {
			const loaded = await curveFromFiles(files);
			this.loaded[slot] = loaded;
			this.studio.update({ [slot]: loaded.curve });
		} catch (error) {
			this.loadError = `${files[0].name}: ${errorText(error)}`;
		}
	}

	chooseCompensation(id: string): void {
		this.compensationChoice = id;
		if (id === CUSTOM_COMPENSATION) return;
		delete this.loaded.compensation;
		this.studio.update({ compensation: this.compensations.find((c) => c.id === id)?.curve ?? null });
	}

	chooseTargetCompensation(id: string): void {
		this.targetCompensationChoice = id;
		if (id === CUSTOM_COMPENSATION) return;
		delete this.loaded.targetCompensation;
		this.studio.update({ targetCompensation: this.compensations.find((c) => c.id === id)?.curve ?? null });
	}

	/** Fills every device field from a built-in or uploaded profile, or a blank one. */
	chooseProfile(name: string): void {
		this.profileName = name;
		const chosen = name === CUSTOM_PROFILE ? blankProfile() : this.allProfiles.find((profile) => profile.name === name);
		this.studio.update({ profile: chosen ? structuredClone($state.snapshot(chosen)) : null });
	}

	/** Applies a hand edit. `sources[i]` is the old slot new slot i came from, or null. */
	private edit(next: DeviceProfile, sources: (number | null)[], mode: 'settle' | 'full' = 'full'): void {
		const name = this.profileName === CUSTOM_PROFILE || next.name.endsWith(EDITED_SUFFIX) ? next.name : next.name + EDITED_SUFFIX;
		this.profileName = CUSTOM_PROFILE;
		this.studio.editProfile({ ...next, name }, sources, mode);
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

	setEverySlot(slot: Slot): void {
		if (this.profile) this.edit(withSlots(this.profile, this.slots.map(() => structuredClone(slot))), this.unchangedSlots());
	}

	setFilterCount(count: number): void {
		const slots = this.slots;
		if (!this.profile || !Number.isInteger(count) || count < 1 || count === slots.length) return;
		const kept = slots.slice(0, count);
		const added = Array.from({ length: Math.max(0, count - slots.length) }, () => slotLike(slots[slots.length - 1]));
		const sources = [...kept.map((_, index) => index), ...added.map(() => null)];
		this.edit(withSlots(this.profile, [...kept, ...added]), sources);
	}

	addFilter(): void {
		this.setFilterCount(this.slots.length + 1);
	}

	removeFilter(index: number): void {
		const slots = this.slots;
		if (!this.profile || slots.length <= 1) return;
		const sources = this.unchangedSlots().filter((slot) => slot !== index);
		this.edit(withSlots(this.profile, sources.map((slot) => slots[slot])), sources);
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

	async loadExample(example: Example): Promise<void> {
		this.loadError = '';
		try {
			const measurement = await fetchExampleCurve(example.measurement);
			const goalCurves =
				example.goal.mode === 'bounds_center'
					? { upper: await fetchExampleCurve([example.goal.upper]), lower: await fetchExampleCurve([example.goal.lower]) }
					: { target: await fetchExampleCurve([example.goal.target]) };
			this.loaded = { measurement, ...goalCurves };
			this.compensationChoice = example.compensation ?? NO_COMPENSATION;
			this.targetCompensationChoice = SAME_RIG;
			this.profileName = example.profile;
			const profile = structuredClone($state.snapshot(this.allProfiles.find((p) => p.name === example.profile)!));
			this.studio.update({
				measurement: measurement.curve,
				measurementCompensated: false,
				compensation: this.compensations.find((c) => c.id === example.compensation)?.curve ?? null,
				goalMode: example.goal.mode,
				upper: goalCurves.upper?.curve ?? null,
				lower: goalCurves.lower?.curve ?? null,
				target: goalCurves.target?.curve ?? null,
				targetIsRaw: true,
				targetCompensation: null,
				profile,
			});
		} catch (error) {
			this.loadError = errorText(error);
		}
	}
}

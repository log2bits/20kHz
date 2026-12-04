// What the user picked in the Setup tab: files, DF, goal curves, device. The top bar and the
// Setup tab both change it, and it turns the picks into Studio inputs.

import { checkProfile, profileWithFilterCount } from './core';
import { curveFromFiles, fetchExampleCurve, type Example, type LoadedCurve } from './loading';
import type { Studio } from './studio.svelte';
import type { DeviceProfile, NamedCurve } from './types';

export type CurveSlot = 'measurement' | 'compensation' | 'upper' | 'lower' | 'target';
export const CUSTOM_COMPENSATION = 'custom';
export const NO_COMPENSATION = 'none';

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class Setup {
	profiles = $state<DeviceProfile[]>([]);
	compensations = $state<NamedCurve[]>([]);
	/** What the parser found in each loaded file, shown under its input. */
	loaded = $state<Partial<Record<CurveSlot, LoadedCurve>>>({});
	compensationChoice = $state(NO_COMPENSATION);
	profileName = $state('');
	customProfiles = $state<DeviceProfile[]>([]);
	filterCount = $state(10);
	loadError = $state('');

	constructor(private studio: Studio) {}

	get allProfiles(): DeviceProfile[] {
		return [...this.profiles, ...this.customProfiles];
	}

	get baseProfile(): DeviceProfile | null {
		return this.allProfiles.find((profile) => profile.name === this.profileName) ?? null;
	}

	get isUniform(): boolean {
		const profile = this.baseProfile;
		return profile !== null && !Array.isArray(profile.slots);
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

	chooseProfile(name: string): void {
		this.profileName = name;
		const chosen = this.allProfiles.find((profile) => profile.name === name);
		if (chosen && !Array.isArray(chosen.slots)) this.filterCount = chosen.slots.count;
		this.applyProfile();
	}

	applyProfile(): void {
		const base = this.baseProfile;
		if (!base) {
			this.studio.update({ profile: null });
			return;
		}
		try {
			this.studio.update({ profile: this.isUniform ? profileWithFilterCount(base, this.filterCount) : base });
		} catch (error) {
			this.loadError = errorText(error);
		}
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
			this.profileName = example.profile;
			const profile = this.allProfiles.find((p) => p.name === example.profile)!;
			if (!Array.isArray(profile.slots)) this.filterCount = profile.slots.count;
			this.studio.update({
				measurement: measurement.curve,
				measurementCompensated: false,
				compensation: this.compensations.find((c) => c.id === example.compensation)?.curve ?? null,
				goalMode: example.goal.mode,
				upper: goalCurves.upper?.curve ?? null,
				lower: goalCurves.lower?.curve ?? null,
				target: goalCurves.target?.curve ?? null,
				targetIsRaw: true,
				profile,
			});
		} catch (error) {
			this.loadError = errorText(error);
		}
	}
}

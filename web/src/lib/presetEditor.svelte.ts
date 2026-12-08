// Ties the saved presets to the EQ on screen. Picking a preset loads it into the studio as it
// was saved, pins included, with Auto EQ off, and the studio's settled changes save back into it. A
// headphone with no presets yet gets a flat one, so there's always something to play.

import { untrack } from 'svelte';
import { exportPreset } from './core';
import { CUSTOM_PROFILE, type Setup } from './setup.svelte';
import type { Library } from './library.svelte';
import type { Preset, Presets } from './presets.svelte';
import { isIdle, type Studio } from './studio.svelte';
import type { Filter } from './types';

const NEW_NAME = 'My EQ';
const IMPORTED_NAME = 'Imported';

export class PresetEditor {
	readonly presets: Presets;
	private studio: Studio;
	private setup: Setup;
	private library: Library;
	/** The preset the studio holds now. Saving waits until it matches the pick, so a newly
	 *  picked preset isn't overwritten by the one before it. */
	private loadedId: string | null = null;
	/** Set when a headphone with no presets is picked, so the first EQ made for it becomes one. */
	private makeFirstPreset = false;
	/** The preset picked before this one, for Tab. */
	previousId = $state<string | null>(null);

	readonly device: string | null;
	/** The numbered list: this headphone's presets, then the ones for any headphone. */
	readonly list: Preset[];
	readonly selected: Preset | null;

	constructor(presets: Presets, studio: Studio, setup: Setup, library: Library) {
		this.presets = presets;
		this.studio = studio;
		this.setup = setup;
		this.library = library;
		this.device = $derived(library.measurement?.name ?? null);
		this.list = $derived(presets.forDevice(this.device));
		this.selected = $derived(presets.selected);
		$effect(() => {
			const device = this.device;
			untrack(() => this.openDevice(device));
		});
		// The picked preset keeps the target picked for it.
		$effect(() => {
			const targetId = this.library.eq.targetId;
			untrack(() => {
				const selected = this.presets.selectedId;
				if (selected !== null && selected === this.loadedId && this.presets.find(selected)?.targetId !== targetId) this.presets.change(selected, { targetId });
			});
		});
		$effect(() => {
			const heard = this.studio.heard;
			const status = this.studio.status;
			if (!heard || status === 'solving' || status === 'dragging' || status === 'error') return;
			untrack(() => this.saveShown());
		});
	}

	/** Picks a preset and loads it. */
	select(id: string): void {
		const preset = this.presets.find(id);
		if (!preset || id === this.presets.selectedId) return;
		this.previousId = this.presets.selectedId;
		this.switchTo(preset);
	}

	/** Picks another preset of this headphone's, with the target it was aimed at, or none for
	 *  one that wasn't, so the last one's doesn't carry over. Auto EQ starts off. */
	private switchTo(preset: Preset): void {
		this.library.setEq({ targetId: this.targetOf(preset) });
		this.load(preset);
	}

	/** The preset's target, while it's still in the Library. */
	private targetOf(preset: Preset): string | null {
		return preset.targetId && this.library.find(preset.targetId) ? preset.targetId : null;
	}

	/** Picks the list's preset at `number`, counting from 1. */
	selectNumber(number: number): void {
		const preset = this.list[number - 1];
		if (preset) this.select(preset.id);
	}

	/** Steps through the list, wrapping around. */
	step(direction: 1 | -1): void {
		if (this.list.length === 0) return;
		const at = this.list.findIndex((preset) => preset.id === this.presets.selectedId);
		this.select(this.list[(at + direction + this.list.length) % this.list.length].id);
	}

	selectPrevious(): void {
		if (this.previousId) this.select(this.previousId);
	}

	/** A flat preset for this headphone, with Auto EQ off. */
	create(): void {
		if (!this.device) return;
		this.previousId = this.presets.selectedId;
		this.switchTo(this.presets.create({ name: NEW_NAME, device: this.device, software: this.softwareName() }));
	}

	duplicate(id: string): void {
		const copy = this.presets.duplicate(id);
		if (copy) this.select(copy.id);
	}

	rename(id: string, name: string): void {
		if (name.trim()) this.presets.change(id, { name: name.trim() });
	}

	/** Removes a preset and picks its neighbor in the list. */
	remove(id: string): void {
		const at = this.list.findIndex((preset) => preset.id === id);
		this.presets.remove(id);
		const next = this.list[Math.min(at, this.list.length - 1)];
		if (next) this.switchTo(next);
		else this.loadedId = null;
	}

	/** Makes a preset from a file's text, pinned as written. Returns warnings about values the
	 *  software can't do. Throws if it can't be read. */
	importText(text: string, name = IMPORTED_NAME): string[] {
		if (!this.device) throw new Error('Pick a headphone first.');
		const before = this.presets.selectedId;
		const preset = this.presets.create({ name, device: this.device, origin: 'import', software: this.softwareName() });
		try {
			this.library.setEq({ targetId: null });
			const warnings = this.studio.importPreset(text);
			this.previousId = before;
			this.presets.selectedId = preset.id;
			this.loadedId = preset.id;
			return warnings;
		} catch (error) {
			this.presets.remove(preset.id);
			this.presets.selectedId = before;
			throw error;
		}
	}

	private openDevice(device: string | null): void {
		const own = this.presets.all.filter((preset) => preset.device === device);
		const newest = own.reduce<Preset | null>((latest, preset) => (latest && latest.createdAt > preset.createdAt ? latest : preset), null);
		this.previousId = null;
		this.makeFirstPreset = device !== null && newest === null;
		if (newest) {
			const target = this.targetOf(newest);
			if (target) this.library.setEq({ targetId: target });
			this.load(newest);
		}
		else {
			this.presets.selectedId = null;
			this.loadedId = null;
			// A headphone with no presets starts flat, not with the last headphone's EQ.
			if (device !== null && this.setup.profile) this.studio.loadPreset([], []);
		}
	}

	private load(preset: Preset): void {
		this.presets.selectedId = preset.id;
		this.loadedId = preset.id;
		if (preset.software && preset.software !== this.setup.profileName) this.setup.chooseProfile(preset.software);
		const profile = this.setup.profile;
		if (!profile) return;
		const filters = $state.snapshot(preset.filters) as Filter[];
		// Before presets kept their pins, an Auto EQ preset had none and the others had all.
		const pinned = preset.pinned ?? (preset.origin === 'auto' ? [] : filters.map((_, slot) => slot));
		if (this.studio.loadPreset(filters, [...pinned])) return;
		try {
			this.studio.importPreset(exportPreset({ preamp: preset.preamp, filters }, 'apo', profile.sample_rate));
		} catch {
			// The software can't hold this preset, so the studio keeps what it has. Saving stays
			// off until something else is picked, so the preset isn't overwritten.
			this.loadedId = null;
		}
	}

	private saveShown(): void {
		const heard = this.studio.heard;
		if (!heard) return;
		const selected = this.presets.selectedId;
		if (selected === null) {
			// Nothing to keep until a filter moves off 0 dB.
			if (!this.makeFirstPreset || !this.device || heard.filters.every(isIdle)) return;
			this.makeFirstPreset = false;
			const preset = this.presets.create({ name: NEW_NAME, device: this.device, software: this.softwareName(), targetId: this.library.eq.targetId });
			this.presets.selectedId = preset.id;
			this.loadedId = preset.id;
		} else if (selected !== this.loadedId) return;
		const autoEq = this.studio.autoEq;
		this.presets.change(this.loadedId!, {
			filters: $state.snapshot(heard.filters),
			preamp: heard.preamp,
			software: this.softwareName(),
			pinned: this.studio.locks.map((lock) => lock.slot),
			...(autoEq && { origin: 'auto' as const, recipe: this.recipe() }),
		});
	}

	private softwareName(): string | null {
		return this.setup.profileName && this.setup.profileName !== CUSTOM_PROFILE ? this.setup.profileName : null;
	}

	private recipe(): Preset['recipe'] {
		const measurement = this.library.measurement?.name;
		return measurement ? { measurement, target: this.library.target?.name ?? '' } : null;
	}
}

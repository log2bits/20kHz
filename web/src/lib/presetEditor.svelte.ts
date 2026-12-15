// Ties the saved presets to the EQ on screen. Picking a preset aims at its target again and
// loads it into the studio as it was saved, pins included. A preset with a target has Auto EQ
// on, and a Manual one has it off. The studio's settled changes save back into it. A preset
// belongs to a piece of your gear, and is saved with it, or it's loose: not saved, and listed
// for whatever headphone EQ has open. Adding the headphone to your gear takes the loose preset
// you're on with it.

import { untrack } from 'svelte';
import { exportPreset } from './core';
import { CUSTOM_PROFILE, type Setup } from './setup.svelte';
import type { Library, LibraryItem } from './library.svelte';
import type { LoadedCurve } from './loading';
import type { Preset, Presets, TargetRef } from './presets.svelte';
import type { Sources } from './sources.svelte';
import { gearDevice, type MyGear } from './gear.svelte';
import { isIdle, type Studio } from './studio.svelte';
import type { Filter } from './types';
import { originKey } from './origin';

const NEW_NAME = 'My EQ';
const NUMBERED_NAME = 'Preset';
const IMPORTED_NAME = 'Imported';

/** How a target on the graph is kept between visits. */
export function targetRefOf(item: LibraryItem | undefined): TargetRef | null {
	if (!item) return null;
	// Your files are kept whole, so the target comes back even once the file's removed.
	if (item.origin && item.origin.from !== 'file') return { name: item.name, catalogId: originKey(item.origin) };
	if (item.kind !== 'curve') return null;
	return { name: item.name, source: $state.snapshot(item.source) as LoadedCurve, df: item.df ?? null };
}

export class PresetEditor {
	readonly presets: Presets;
	private studio: Studio;
	private setup: Setup;
	private library: Library;
	private sources: Sources;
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

	constructor(presets: Presets, studio: Studio, setup: Setup, library: Library, sources: Sources, gear: MyGear) {
		this.presets = presets;
		this.studio = studio;
		this.setup = setup;
		this.library = library;
		this.sources = sources;
		this.device = $derived.by(() => {
			const picked = gear.picked;
			const owned = gear.ofCurve(library.eq.measurementId) ?? (picked?.curve.kind === 'none' ? picked : undefined);
			return owned ? gearDevice(owned.id) : null;
		});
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
				const preset = this.presets.find(this.presets.selectedId);
				if (!preset || preset.id !== this.loadedId || preset.targetId === targetId) return;
				// A new preset with no target yet stays that way until a target or Manual is picked.
				if (targetId === null && preset.target === undefined) return;
				this.presets.change(preset.id, { targetId, target: targetRefOf(this.library.find(targetId)) });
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
		void this.switchTo(preset);
	}

	/** Picks another preset of this headphone's, with the target it was aimed at, or none for
	 *  a Manual one, so the last one's doesn't carry over. It counts as picked right away, and
	 *  loads once its target is back on the graph. */
	private async switchTo(preset: Preset): Promise<void> {
		this.presets.selectedId = preset.id;
		this.loadedId = null;
		const targetId = await this.targetOf(preset);
		if (this.presets.selectedId !== preset.id) return;
		this.library.setEq({ targetId });
		if (targetId !== (preset.targetId ?? null)) this.presets.change(preset.id, { targetId });
		this.load(preset);
	}

	/** The preset's target on the graph, put back from what was kept when it's gone. */
	private async targetOf(preset: Preset): Promise<string | null> {
		if (preset.targetId && this.library.find(preset.targetId)) return preset.targetId;
		const kept = preset.target;
		if (!kept) return null;
		if ('catalogId' in kept) {
			const onGraph = () => this.library.withKey(kept.catalogId)?.id ?? null;
			if (onGraph()) return onGraph();
			const entry = this.sources.searchEntries.find((each) => each.id === kept.catalogId);
			if (entry) await this.sources.addEntry(entry);
			return onGraph();
		}
		const source = structuredClone(kept.source);
		return this.library.add({ kind: 'curve', name: kept.name, source, ...(kept.df !== null && { df: kept.df }) }).id;
	}

	/** Aims the picked preset at the target now picked, ready for Auto EQ to fit toward it, or
	 *  at nothing for Manual. The filters stay where they are until Auto EQ is pressed. */
	aim(targetId: string | null): void {
		const preset = this.selected;
		this.library.setEq({ targetId });
		if (preset) this.presets.change(preset.id, { targetId, target: targetRefOf(this.library.find(targetId)) });
	}

	/** Picks the list's preset at `number`, counting from 1. */
	selectNumber(number: number): void {
		const preset = this.list[number - 1];
		if (preset) this.select(preset.id);
	}

	/** Unpicks the preset and clears the filters, for Blind ranking, so nothing on screen says which
	 *  preset is playing. No preset is changed. Gives the one that was picked, to go back to. */
	stepAside(): string | null {
		const id = this.presets.selectedId;
		this.makeFirstPreset = false;
		this.presets.selectedId = null;
		this.loadedId = null;
		if (this.setup.profile) this.studio.loadPreset([]);
		return id;
	}

	/** Picks `id` again after `stepAside`, loading its filters back. */
	stepBack(id: string | null): void {
		const preset = this.presets.find(id);
		if (preset) void this.switchTo(preset);
	}

	selectPrevious(): void {
		if (this.previousId) this.select(this.previousId);
	}

	/** A flat preset for this headphone, or for any with none picked, with no target yet. It
	 *  keeps the software in use. Returns it, so its settings can open to pick its target. */
	create(): Preset {
		this.previousId = this.presets.selectedId;
		const name = `${NUMBERED_NAME} ${this.list.length + 1}`;
		const preset = this.presets.create({ name, device: this.device, software: this.softwareName() });
		this.presets.selectedId = preset.id;
		this.loadedId = preset.id;
		this.makeFirstPreset = false;
		this.library.setEq({ targetId: null });
		if (this.setup.profile) this.studio.loadPreset([]);
		return preset;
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
		if (next) void this.switchTo(next);
		else this.loadedId = null;
	}

	/** Makes a Manual preset from a file's text, set as written. Returns warnings about values
	 *  the software can't do. Throws if it can't be read. */
	importText(text: string, name = IMPORTED_NAME): string[] {
		const before = this.presets.selectedId;
		const preset = this.presets.create({ name, device: this.device, origin: 'import', software: this.softwareName(), target: null });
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
		// The loose preset you're on carries on with its target, so picking a target and then a
		// headphone fits the EQ to it once its curve is in. Gear with presets of its own opens
		// its newest instead.
		const current = this.presets.find(this.presets.selectedId);
		const onLoose = current?.device === null && current.id === this.loadedId;
		if (onLoose && (device === null || !newest)) {
			this.makeFirstPreset = false;
			return;
		}
		this.previousId = null;
		this.makeFirstPreset = newest === null;
		if (newest) void this.switchTo(newest);
		else {
			this.presets.selectedId = null;
			this.loadedId = null;
			this.library.setEq({ targetId: null });
			// A headphone with no presets starts flat, not with the last headphone's EQ. So does
			// EQ with no headphone picked, when there are no presets for any headphone yet.
			if (this.setup.profile) this.studio.loadPreset([]);
		}
	}

	private load(preset: Preset): void {
		this.presets.selectedId = preset.id;
		this.loadedId = preset.id;
		if (preset.software && preset.software !== this.setup.profileName) this.setup.chooseProfile(preset.software);
		const profile = this.setup.profile;
		if (!profile) return;
		const filters = $state.snapshot(preset.filters) as Filter[];
		if (this.studio.loadPreset(filters)) return;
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
			if (!this.makeFirstPreset || heard.filters.every(isIdle)) return;
			this.makeFirstPreset = false;
			const targetId = this.library.eq.targetId;
			const preset = this.presets.create({ name: NEW_NAME, device: this.device, software: this.softwareName(), targetId, target: targetRefOf(this.library.find(targetId)) });
			this.presets.selectedId = preset.id;
			this.loadedId = preset.id;
		} else if (selected !== this.loadedId) return;
		// Once Auto EQ has fit it, it says what it was fit from.
		this.presets.change(this.loadedId!, {
			filters: $state.snapshot(heard.filters),
			preamp: heard.preamp,
			software: this.softwareName(),
			...(this.studio.solved && { origin: 'auto' as const, recipe: this.recipe() }),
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

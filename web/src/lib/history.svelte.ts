// Undo and redo for the edits people make: the EQ's filters, pins and software settings, and
// the curves on the graph with their settings. It watches both and keeps a step once a change
// has held still for a moment, so a drag or a whole solve is one step, not hundreds.
// Switching modes starts the history over, since each mode has its own curves.

import { untrack } from 'svelte';
import { deviceMode } from './deviceMode.svelte';
import type { Library } from './library.svelte';
import type { PresetEditor } from './presetEditor.svelte';
import type { Inputs } from './request';
import type { Setup } from './setup.svelte';
import type { Studio } from './studio.svelte';
import type { Filter, Lock } from './types';

/** A change counts as one step once nothing has changed for this long. */
const SETTLE_MS = 400;
/** After an undo, what it sets off, like the EQ refitting to a curve put back, joins it. */
const AFTER_RESTORE_MS = 1000;
const MOST_STEPS = 100;
/** The EQ settings an undo puts back. The measurement and target come from the curves. */
const EQ_SETTINGS = ['profile', 'fitMinHz', 'fitMaxHz', 'volume', 'seed', 'fitLimits', 'typeLimits', 'autoEq'] as const;

type Domain = 'eq' | 'library';

interface EqState {
	presetId: string | null;
	profileName: string;
	settings: Pick<Inputs, (typeof EQ_SETTINGS)[number]>;
	filters: Filter[];
	locks: Lock[];
}

interface LibraryState {
	items: Library['items'];
	eq: Library['eq'];
	flatId: string | null;
	approximate: boolean;
	convertToReference: boolean;
}

interface Step {
	domain: Domain;
	before: EqState | LibraryState;
	after: EqState | LibraryState;
}

export class History {
	canUndo = $state(false);
	canRedo = $state(false);
	private past: Step[] = [];
	private future: Step[] = [];
	private settled: Record<Domain, { state: EqState | LibraryState; key: string } | null> = { eq: null, library: null };
	private timers: Record<Domain, ReturnType<typeof setTimeout> | undefined> = { eq: undefined, library: undefined };
	private restoringUntil = 0;
	private mode = deviceMode.current;

	constructor(
		private studio: Studio,
		private setup: Setup,
		private library: Library,
		private editor: PresetEditor,
	) {
		$effect(() => {
			const state = this.eqState();
			const busy = studio.status === 'solving' || studio.status === 'dragging';
			untrack(() => this.watch('eq', state, busy));
		});
		$effect(() => {
			const mode = deviceMode.current;
			const state = this.libraryState();
			untrack(() => {
				if (mode !== this.mode) {
					this.mode = mode;
					this.clear();
				}
				this.watch('library', state, false);
			});
		});
	}

	undo(): void {
		const step = this.past.pop();
		if (!step) return;
		this.apply(step.domain, step.before);
		this.future.push(step);
		this.updateFlags();
	}

	redo(): void {
		const step = this.future.pop();
		if (!step) return;
		this.apply(step.domain, step.after);
		this.past.push(step);
		this.updateFlags();
	}

	private eqState(): EqState | null {
		const shown = this.studio.shown;
		if (!shown) return null;
		const inputs = this.studio.inputs;
		return $state.snapshot({
			presetId: this.editor.presets.selectedId,
			profileName: this.setup.profileName,
			settings: Object.fromEntries(EQ_SETTINGS.map((key) => [key, inputs[key]])) as EqState['settings'],
			filters: shown.filters,
			locks: this.studio.locks,
		}) as EqState;
	}

	private libraryState(): LibraryState {
		const library = this.library;
		return $state.snapshot({ items: library.items, eq: library.eq, flatId: library.flatId, approximate: library.approximate, convertToReference: library.convertToReference }) as LibraryState;
	}

	private watch(domain: Domain, state: EqState | LibraryState | null, busy: boolean): void {
		clearTimeout(this.timers[domain]);
		if (busy || state === null) return;
		this.timers[domain] = setTimeout(() => this.settle(domain, state), SETTLE_MS);
	}

	private settle(domain: Domain, state: EqState | LibraryState): void {
		const key = JSON.stringify(state);
		const settled = this.settled[domain];
		this.settled[domain] = { state, key };
		if (!settled || key === settled.key || performance.now() < this.restoringUntil) return;
		this.past.push({ domain, before: settled.state, after: state });
		if (this.past.length > MOST_STEPS) this.past.shift();
		this.future = [];
		this.updateFlags();
	}

	private apply(domain: Domain, state: EqState | LibraryState): void {
		clearTimeout(this.timers.eq);
		clearTimeout(this.timers.library);
		this.settled[domain] = { state, key: JSON.stringify(state) };
		this.restoringUntil = performance.now() + AFTER_RESTORE_MS;
		const copy = structuredClone(state);
		if (domain === 'eq') this.applyEq(copy as EqState);
		else this.applyLibrary(copy as LibraryState);
	}

	private applyEq(state: EqState): void {
		if (state.presetId !== null && state.presetId !== this.editor.presets.selectedId) this.editor.select(state.presetId);
		this.setup.profileName = state.profileName;
		this.studio.restore(state.settings, state.filters, state.locks);
	}

	private applyLibrary(state: LibraryState): void {
		const library = this.library;
		library.items = state.items;
		library.eq = state.eq;
		library.flatId = state.flatId;
		library.approximate = state.approximate;
		library.convertToReference = state.convertToReference;
		if (!library.find(library.openId)) library.openId = null;
		if (!library.find(library.selectedId)) library.selectedId = null;
		library.sync();
	}

	private clear(): void {
		this.past = [];
		this.future = [];
		this.settled = { eq: null, library: null };
		this.updateFlags();
	}

	private updateFlags(): void {
		this.canUndo = this.past.length > 0;
		this.canRedo = this.future.length > 0;
	}
}

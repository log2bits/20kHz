// Saved EQs. A preset is filters and a preamp, a name, the headphone and EQ software it's for,
// and, when Auto EQ made it, what it was fit from. Presets are kept in this browser. The EQ
// screen edits the picked one, and edits save into it as they happen.

import type { Filter } from './types';

const STORAGE_KEY = '20khz-presets';

export type PresetOrigin = 'auto' | 'hand' | 'import';

export interface Preset {
	id: string;
	name: string;
	/** The headphone it's for, by name, or null for one that suits any headphone. */
	device: string | null;
	/** The EQ software's profile name, or null before one is picked. */
	software: string | null;
	filters: Filter[];
	preamp: number;
	origin: PresetOrigin;
	/** What Auto EQ fit it from, so it can say so and be fit again. */
	recipe: { measurement: string; target: string } | null;
	/** Whether Auto EQ fits it, or its filters only move by hand. Off when left out. */
	autoEq?: boolean;
	/** The filters, by index, that Auto EQ keeps where they are. Every one when left out. */
	pinned?: number[];
	createdAt: number;
}

export type NewPreset = Pick<Preset, 'name' | 'device'> & Partial<Omit<Preset, 'id' | 'createdAt'>>;

function stored(): Preset[] {
	try {
		const text = localStorage.getItem(STORAGE_KEY);
		const parsed: unknown = text ? JSON.parse(text) : [];
		return Array.isArray(parsed) ? (parsed as Preset[]) : [];
	} catch {
		return [];
	}
}

/** A name not already taken among `taken`, by adding a number after it. */
export function freeName(name: string, taken: string[]): string {
	if (!taken.includes(name)) return name;
	for (let number = 2; ; number++) {
		const candidate = `${name} ${number}`;
		if (!taken.includes(candidate)) return candidate;
	}
}

export class Presets {
	all = $state<Preset[]>(stored());
	/** The preset being edited, which is also what plays. */
	selectedId = $state<string | null>(null);

	readonly selected = $derived(this.all.find((preset) => preset.id === this.selectedId) ?? null);

	/** A headphone's presets, then the ones for any headphone. */
	forDevice(device: string | null): Preset[] {
		const own = device === null ? [] : this.all.filter((preset) => preset.device === device);
		return [...own, ...this.all.filter((preset) => preset.device === null)];
	}

	find(id: string | null): Preset | undefined {
		return this.all.find((preset) => preset.id === id);
	}

	create(fields: NewPreset): Preset {
		const preset: Preset = {
			software: null,
			filters: [],
			preamp: 0,
			origin: 'hand',
			recipe: null,
			...fields,
			name: freeName(fields.name, this.forDevice(fields.device).map((each) => each.name)),
			id: crypto.randomUUID(),
			createdAt: Date.now(),
		};
		this.all.push(preset);
		this.save();
		return this.find(preset.id)!;
	}

	change(id: string, change: Partial<Omit<Preset, 'id' | 'createdAt'>>): void {
		const preset = this.find(id);
		if (!preset) return;
		Object.assign(preset, change);
		this.save();
	}

	duplicate(id: string): Preset | null {
		const preset = this.find(id);
		if (!preset) return null;
		const { id: _id, createdAt: _createdAt, ...fields } = $state.snapshot(preset) as Preset;
		return this.create({ ...fields, name: `${preset.name} copy` });
	}

	remove(id: string): void {
		this.all = this.all.filter((preset) => preset.id !== id);
		if (this.selectedId === id) this.selectedId = null;
		this.save();
	}

	private save(): void {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(this.all)));
		} catch {
			// Private windows can refuse storage. Presets then last until the tab closes.
		}
	}
}

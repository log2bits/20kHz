// Your own gear: headphones, in-ears or speakers you have. Each has a name, its kind and where
// its curve comes from. Its EQ presets are kept with it, and both last between visits.

import type { DeviceMode } from './deviceMode.svelte';
import type { LoadedCurve } from './loading';

/** Where a piece of gear's curve comes from: a product in the measurement database, one of
 *  your files, a curve saved with it (gear added before My files, or from a curve on the graph
 *  that isn't a file), or none yet. */
export type GearCurve = { kind: 'product'; product: number } | { kind: 'file'; file: string } | { kind: 'saved'; source: LoadedCurve; df: string | null } | { kind: 'none' };

export interface GearItem {
	id: string;
	name: string;
	mode: DeviceMode;
	curve: GearCurve;
	createdAt: number;
}

const GEAR_DEVICE_PREFIX = 'gear:';

/** The preset list's device for a piece of gear, so its presets are told apart from those of
 *  a headphone that's only on the graph. */
export function gearDevice(id: string): string {
	return GEAR_DEVICE_PREFIX + id;
}

export class MyGear {
	items = $state<GearItem[]>([]);
	/** The gear picked in the Library's My gear, or null while browsing a kind. */
	pickedId = $state<string | null>(null);
	/** Set while picked gear's curve loads, so the EQ moving to it on its own doesn't unpick it. */
	loading = $state(false);
	/** Each piece of gear's curve on the graph this visit, by gear id. */
	curveIds = $state<Record<string, string>>({});

	readonly picked = $derived(this.items.find((item) => item.id === this.pickedId) ?? null);

	find(id: string | null): GearItem | undefined {
		return this.items.find((item) => item.id === id);
	}

	/** The gear whose curve is the library item `itemId`, if any. */
	ofCurve(itemId: string | null): GearItem | undefined {
		if (itemId === null) return undefined;
		return this.items.find((item) => this.curveIds[item.id] === itemId);
	}

	add(fields: Pick<GearItem, 'name' | 'mode' | 'curve'>): GearItem {
		const item: GearItem = { ...fields, id: crypto.randomUUID(), createdAt: Date.now() };
		this.items.push(item);
		return this.find(item.id)!;
	}

	rename(id: string, name: string): void {
		const item = this.find(id);
		if (item && name.trim()) item.name = name.trim();
	}

	setCurve(id: string, curve: GearCurve): void {
		const item = this.find(id);
		if (!item) return;
		item.curve = curve;
		delete this.curveIds[id];
	}

	remove(id: string): void {
		this.items = this.items.filter((item) => item.id !== id);
		delete this.curveIds[id];
		if (this.pickedId === id) this.pickedId = null;
	}
}

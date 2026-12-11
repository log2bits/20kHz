// What picking, adding and removing your gear does to the rest of the app. Picking a piece of
// gear shows its kind, puts its curve on the graph and makes it the headphone the EQ works on,
// so each workspace shows its own part of it.

import { getContext, setContext } from 'svelte';
import { deviceMode, type DeviceMode } from './deviceMode.svelte';
import type { Library, LibraryItem } from './library.svelte';
import type { LoadedCurve } from './loading';
import type { Presets } from './presets.svelte';
import type { ProductSummary } from './database.svelte';
import { productName } from './database.svelte';
import { productOfEntryId, type Sources } from './sources.svelte';
import type { Workspaces } from './workspaces.svelte';
import { gearDevice, type GearCurve, type GearItem, type MyGear } from './gear.svelte';
import { loadGear, saveGear } from './gearStorage';

/** How long saving waits after a change, so a drag saves once when it settles. */
const SAVE_DELAY_MS = 400;

export class GearControl {
	readonly gear: MyGear;
	private library: Library;
	private sources: Sources;
	private workspaces: Workspaces;
	private presets: Presets;
	private saveTimer: ReturnType<typeof setTimeout> | undefined;
	/** Set once last visit's gear is read back, so saving doesn't overwrite it with nothing. */
	private restored = false;

	constructor(gear: MyGear, library: Library, sources: Sources, workspaces: Workspaces, presets: Presets) {
		this.gear = gear;
		this.library = library;
		this.sources = sources;
		this.workspaces = workspaces;
		this.presets = presets;
	}

	/** Reads back last visit's gear and its presets. Their targets come back on the graph when
	 *  a preset is picked, since this visit's curves have new ids. */
	async restore(): Promise<void> {
		const saved = await loadGear();
		if (saved) {
			this.gear.items = saved.gear;
			this.presets.all.push(...saved.presets.map((preset) => ({ ...preset, targetId: null })));
		}
		this.restored = true;
	}

	/** Saves the gear and its presets soon after any change. Call it inside an effect, which it
	 *  reads everything saved in, so the effect runs again on each change. */
	saveOnChange(): void {
		const gear = $state.snapshot(this.gear.items) as GearItem[];
		const owned = new Set(gear.map((item) => gearDevice(item.id)));
		const presets = $state.snapshot(this.presets.all).filter((preset) => preset.device !== null && owned.has(preset.device));
		if (!this.restored) return;
		clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => void saveGear(gear, presets.map((preset) => ({ ...preset, targetId: null }))), SAVE_DELAY_MS);
	}

	/** Shows the gear's kind, puts its curve on the graph and has the EQ work on it. */
	async pick(id: string): Promise<void> {
		const item = this.gear.find(id);
		if (!item) return;
		if (item.mode !== deviceMode.current) this.workspaces.switchTo(item.mode);
		this.gear.pickedId = id;
		this.gear.loading = true;
		const curveId = await this.curveOf(item).finally(() => (this.gear.loading = false));
		// Gear with no curve yet has nothing to EQ toward, only filters to move by hand.
		if (this.gear.pickedId === id) this.library.setEq({ measurementId: curveId });
	}

	/** Back to browsing a kind, with no gear picked. */
	unpick(): void {
		this.gear.pickedId = null;
	}

	/** The gear's curve on the graph, added when it isn't there. Null for gear with no curve. */
	async curveOf(item: GearItem): Promise<string | null> {
		const known = this.gear.curveIds[item.id];
		if (known && this.library.find(known)) return known;
		const added = await this.addCurve(item.curve, item.name);
		if (added) this.gear.curveIds[item.id] = added.id;
		return added?.id ?? null;
	}

	private async addCurve(curve: GearCurve, name: string): Promise<LibraryItem | undefined> {
		if (curve.kind === 'product') {
			const detail = this.sources.database.product(curve.product);
			return detail ? await this.sources.addProduct(detail) : undefined;
		}
		if (curve.kind === 'saved') {
			const source = structuredClone(curve.source);
			return this.library.add({ kind: 'curve', name, source, ...(curve.df !== null && { df: curve.df }) });
		}
		return undefined;
	}

	/** Adds a database product as gear, picks it and returns it. */
	async addProduct(product: ProductSummary): Promise<GearItem> {
		const added = this.gear.add({ name: productName(product), mode: product.category, curve: { kind: 'product', product: product.product } });
		await this.pick(added.id);
		return added;
	}

	/** Adds gear by name, with a curve from a file or none yet, picks it and returns it. */
	async addNamed(name: string, mode: DeviceMode, source: LoadedCurve | null): Promise<GearItem> {
		const curve: GearCurve = source ? { kind: 'saved', source, df: null } : { kind: 'none' };
		const added = this.gear.add({ name, mode, curve });
		await this.pick(added.id);
		return added;
	}

	/** Makes a curve on the graph your gear, with the presets it already has. */
	async addFromGraph(item: LibraryItem): Promise<GearItem | undefined> {
		if (item.kind !== 'curve') return undefined;
		const product = productOfEntryId(item.catalogId);
		const curve: GearCurve = product !== null ? { kind: 'product', product } : { kind: 'saved', source: $state.snapshot(item.source) as LoadedCurve, df: item.df ?? null };
		const detail = product !== null ? this.sources.database.product(product) : null;
		const added = this.gear.add({ name: detail ? productName(detail) : item.name, mode: deviceMode.current, curve });
		this.gear.curveIds[added.id] = item.id;
		for (const preset of this.presets.all.filter((each) => each.device === item.name)) preset.device = gearDevice(added.id);
		await this.pick(added.id);
		return added;
	}

	/** Makes a curve on the graph the gear's curve, saved with it. */
	useCurve(id: string, item: LibraryItem): void {
		if (item.kind !== 'curve') return;
		this.gear.setCurve(id, { kind: 'saved', source: $state.snapshot(item.source) as LoadedCurve, df: item.df ?? null });
		this.gear.curveIds[id] = item.id;
		if (this.gear.pickedId === id) this.library.setEq({ measurementId: item.id });
	}

	/** How many presets a piece of gear has. */
	presetCount(id: string): number {
		return this.presets.all.filter((preset) => preset.device === gearDevice(id)).length;
	}

	/** Removes the gear and its presets. Its curve stays on the graph. */
	remove(id: string): void {
		for (const preset of this.presets.all.filter((each) => each.device === gearDevice(id))) this.presets.remove(preset.id);
		this.gear.remove(id);
	}
}

const CONTEXT_KEY = Symbol('my gear');

/** Called by the app, so anything inside can add to or read your gear. */
export function provideGear(control: GearControl): GearControl {
	return setContext(CONTEXT_KEY, control);
}

export function useGear(): GearControl {
	return getContext<GearControl>(CONTEXT_KEY);
}

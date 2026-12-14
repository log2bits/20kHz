// What picking, adding and removing your gear does to the rest of the app. EQ picks a piece of
// gear as the headphone it works on, which shows its kind and puts its curve on the graph. The
// Library only puts its curve on the graph, and leaves EQ alone.

import { getContext, setContext } from 'svelte';
import { deviceMode, type DeviceMode } from './deviceMode.svelte';
import type { Library, LibraryItem } from './library.svelte';
import type { LoadedCurve } from './loading';
import type { Presets } from './presets.svelte';
import type { ProductSummary } from './database.svelte';
import { productName } from './database.svelte';
import type { Sources } from './sources.svelte';
import { fileIdOf, productOf } from './origin';
import type { Workspaces } from './workspaces.svelte';
import { gearDevice, type GearCurve, type GearItem, type MyGear } from './gear.svelte';
import type { MyFile } from './myFiles.svelte';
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

	/** Puts the gear's curve on the graph, in its kind, without touching what EQ works on. */
	async show(id: string): Promise<void> {
		const item = this.gear.find(id);
		if (!item) return;
		if (item.mode !== deviceMode.current) this.workspaces.switchTo(item.mode);
		await this.curveOf(item);
	}

	/** After its curve changes: EQ moves to the new one if it's working on this gear. */
	async curveChanged(id: string): Promise<void> {
		if (this.gear.pickedId === id) await this.pick(id);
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
		if (curve.kind === 'file') {
			const file = this.sources.myFiles.find(curve.file);
			return file ? this.sources.addFile(file) : undefined;
		}
		if (curve.kind === 'saved') {
			const source = structuredClone(curve.source);
			return this.library.add({ kind: 'curve', name, source, ...(curve.df !== null && { df: curve.df }) });
		}
		return undefined;
	}

	/** Adds a database product as gear and returns it. */
	addProduct(product: ProductSummary): GearItem {
		return this.gear.add({ name: productName(product), mode: product.category, curve: { kind: 'product', product: product.product } });
	}

	/** Adds one of your files as gear, of the kind its fingerprint says, and returns it. */
	addFile(file: MyFile): GearItem {
		return this.gear.add({ name: file.name, mode: this.sources.guessMode(file.source), curve: { kind: 'file', file: file.id } });
	}

	/** Adds gear by name with no curve yet, for EQ by hand, and returns it. */
	addNamed(name: string, mode: DeviceMode): GearItem {
		return this.gear.add({ name, mode, curve: { kind: 'none' } });
	}

	/** Whether a database product or one of your files is gear already. */
	owns(curve: { product: number } | { file: string }): boolean {
		return this.gear.items.some((item) => ('product' in curve ? item.curve.kind === 'product' && item.curve.product === curve.product : item.curve.kind === 'file' && item.curve.file === curve.file));
	}

	/** Where a curve on the graph comes from, as gear keeps it: its product, its file, or a copy. */
	private gearCurveOf(item: LibraryItem & { kind: 'curve' }): GearCurve {
		const product = productOf(item.origin);
		if (product !== null) return { kind: 'product', product };
		const file = fileIdOf(item.origin);
		if (file !== null && this.sources.myFiles.find(file)) return { kind: 'file', file };
		return { kind: 'saved', source: $state.snapshot(item.source) as LoadedCurve, df: item.df ?? null };
	}

	/** Makes a curve on the graph your gear. When EQ is on that curve, the loose preset it's on
	 *  goes with it, so it's kept. */
	async addFromGraph(item: LibraryItem, pick = true): Promise<GearItem | undefined> {
		if (item.kind !== 'curve') return undefined;
		const curve = this.gearCurveOf(item);
		const detail = curve.kind === 'product' ? this.sources.database.product(curve.product) : null;
		const added = this.gear.add({ name: detail ? productName(detail) : item.name, mode: deviceMode.current, curve });
		this.gear.curveIds[added.id] = item.id;
		const current = this.presets.find(this.presets.selectedId);
		if (current?.device === null && this.library.eq.measurementId === item.id) current.device = gearDevice(added.id);
		// EQ adds the headphone it's on, so it stays picked there. The Library leaves EQ alone.
		if (pick) await this.pick(added.id);
		return added;
	}

	/** Makes a curve on the graph the gear's curve, saved with it. */
	useCurve(id: string, item: LibraryItem): void {
		if (item.kind !== 'curve') return;
		this.gear.setCurve(id, this.gearCurveOf(item));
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

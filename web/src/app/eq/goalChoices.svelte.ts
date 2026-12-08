// What the EQ can aim from and to: the measurements on the graph for the mode shown, and the
// targets, both those on the graph and the catalog's. The headphone picker and the Auto EQ
// panel each ask one half of it.

import { untrack } from 'svelte';
import type { Choice, ChoiceGroup } from '../ui/Select.svelte';
import { entriesForKind } from '../library/results';
import { DEVICE_KINDS, deviceMode } from '../../lib/deviceMode.svelte';
import { isLine, type Library, type LibraryItem, type LineItem } from '../../lib/library.svelte';
import type { Sources } from '../../lib/sources.svelte';
import type { CatalogEntry } from '../../lib/catalog';

export const NOTHING = '';
/** Catalog entries in the target menu carry this before their id. */
const CATALOG = 'catalog:';

/** A target to offer: one made for this mode's kind of device and, for headphones, one whose DF
 *  is known, since the EQ can't take an unknown DF off it. Speakers offer the room targets, and
 *  Raw, which draws curves as measured, offers everything. */
function suitsTheMode(entry: CatalogEntry): boolean {
	if (deviceMode.current === 'raw') return true;
	const kind = DEVICE_KINDS[deviceMode.current];
	if (!kind) return entry.roomTarget !== undefined;
	return entry.deviceKind === kind && entry.dfStatus !== undefined && entry.dfStatus.kind !== 'unknown';
}

export class GoalChoices {
	private library: Library;
	private sources: Sources;
	private readonly targetIds: Set<string>;
	private readonly catalogTargets: CatalogEntry[];
	/** The middle of the mode's preference bounds, the target when none is on the graph. */
	private readonly preferenceMiddle: CatalogEntry | undefined;
	private readonly targetOnGraph: LineItem | undefined;
	readonly lines: LineItem[];
	readonly measurements: LineItem[];
	readonly measurementChoices: Choice[];
	/** The picked target, or nothing, so the menu asks for one. */
	readonly targetValue: string;
	readonly targetChoices: (Choice | ChoiceGroup)[];

	constructor(library: Library, sources: Sources) {
		this.library = library;
		this.sources = sources;
		const modeEntries = $derived(entriesForKind(sources.searchEntries, deviceMode.current));
		this.targetIds = $derived(new Set(modeEntries.filter((entry) => entry.kind === 'target').map((entry) => entry.id)));
		this.catalogTargets = $derived(modeEntries.filter((entry) => entry.kind === 'target' && !library.isAdded(entry.id) && suitsTheMode(entry)));
		this.preferenceMiddle = $derived(modeEntries.find((entry) => entry.boundsMiddle));
		this.lines = $derived(library.items.filter(isLine).filter((item) => library.inMode(item)));
		this.targetOnGraph = $derived(this.lines.find((item) => this.isTarget(item) && item.id !== library.eq.measurementId));
		this.measurements = $derived(this.lines.filter((item) => !this.isTarget(item)));
		this.measurementChoices = $derived(this.lines.filter((item) => item.dfStatus?.kind !== 'unknown').map((item) => ({ value: item.id, label: item.name, dfStatus: item.dfStatus })));
		this.targetValue = $derived(library.eq.targetId ?? NOTHING);
		this.targetChoices = $derived([
			{ value: NOTHING, label: 'Pick a target', disabled: true },
			...(this.lines.length > 0 ? [{ group: 'On the graph', choices: this.measurementChoices }] : []),
			...(this.catalogTargets.length > 0 ? [{ group: 'Targets', choices: this.catalogTargets.map((entry) => ({ value: CATALOG + entry.id, label: entry.name, dfStatus: entry.dfStatus })) }] : []),
		]);
		// With only one measurement for the mode there's nothing to choose, so it's picked.
		$effect(() => {
			const only = this.measurements.length === 1 ? this.measurements[0].id : null;
			if (only && library.eq.measurementId === null) untrack(() => void this.pickMeasurement(only));
		});
	}

	private isTarget(item: LibraryItem): boolean {
		return item.catalogId !== null && this.targetIds.has(item.catalogId);
	}

	/** Picking the curve the other side has swaps the two. The first curve picked aims at the
	 *  target the menu shows. */
	async pickMeasurement(id: string): Promise<void> {
		const { measurementId, targetId } = this.library.eq;
		this.library.setEq(id === targetId ? { measurementId: id, targetId: measurementId } : { measurementId: id || null });
		if (this.library.eq.targetId) return;
		if (this.targetOnGraph) this.library.setEq({ targetId: this.targetOnGraph.id });
		else if (this.preferenceMiddle) await this.targetCatalogEntry(this.preferenceMiddle);
	}

	async pickTarget(value: string): Promise<void> {
		const { measurementId, targetId } = this.library.eq;
		if (value.startsWith(CATALOG)) {
			const entry = this.catalogTargets.find((candidate) => candidate.id === value.slice(CATALOG.length));
			if (entry) await this.targetCatalogEntry(entry);
			return;
		}
		this.library.setEq(value === measurementId ? { targetId: value, measurementId: targetId } : { targetId: value || null });
	}

	/** Puts a catalog target on the graph, unless it's there already, and aims the EQ at it. */
	private async targetCatalogEntry(entry: CatalogEntry): Promise<void> {
		if (!this.library.isAdded(entry.id)) await this.sources.addEntry(entry);
		const added = this.library.items.find((item) => item.catalogId === entry.id);
		if (added) this.library.setEq({ targetId: added.id });
	}
}

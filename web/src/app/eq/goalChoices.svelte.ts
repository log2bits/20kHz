// What the EQ can aim from and to: the measurements on the graph for the mode shown, and the
// targets, both those on the graph and the catalog's. The headphone picker and the Auto EQ
// panel each ask one half of it.

import { untrack } from 'svelte';
import type { Choice, ChoiceGroup } from '../ui/Select.svelte';
import { entriesForKind } from '../library/results';
import { deviceMode } from '../../lib/deviceMode.svelte';
import { CATEGORY_OF_KIND } from '../../lib/database.svelte';
import { graphScale } from '../../lib/graphScale.svelte';
import { isLine, type Library, type LibraryItem, type LineItem } from '../../lib/library.svelte';
import type { Sources } from '../../lib/sources.svelte';
import { originKey } from '../../lib/origin';
import type { CatalogEntry } from '../../lib/catalog';

export const NOTHING = '';
/** A kind, as it's noted after a target of the other kind. */
const KIND_SHORT: Record<string, string> = { over_ear: 'headphone', iem: 'in-ear', speaker: 'speaker' };
/** Catalog entries in the target menu carry this before their id. */
const CATALOG = 'catalog:';
/** What Preference calls the middle of the bounds for the kind in use, since every curve there is
 *  drawn against it. */
const PREFERENCE_MIDDLE = 'Preference middle';

/** A middle's name as Preference calls it, with its source: "Over-ear preference middle
 *  (20kHz)" is "Preference middle (20kHz)". */
function middleName(name: string): string {
	const source = name.match(/\(([^)]+)\)$/)?.[1];
	return source ? `${PREFERENCE_MIDDLE} (${source})` : PREFERENCE_MIDDLE;
}

/** A target to offer: one made for this mode's kind of device, or in Preference for either kind
 *  of headphone, and one whose DF is known, since the EQ can't take an unknown DF off it.
 *  Speakers offer the room targets. */
function suitsTheMode(entry: CatalogEntry): boolean {
	if (deviceMode.current === 'speakers') return entry.roomTarget !== undefined;
	const kindFits = entry.deviceKind === deviceMode.headphoneKind || (graphScale.versusPreference && (entry.deviceKind === 'over_ear' || entry.deviceKind === 'iem'));
	return kindFits && entry.dfStatus !== undefined && entry.dfStatus.kind !== 'unknown';
}

export class GoalChoices {
	private library: Library;
	private sources: Sources;
	private readonly targetIds: Set<string>;
	private readonly catalogTargets: CatalogEntry[];
	/** The middle of the mode's preference bounds, the target when none is on the graph. */
	private readonly preferenceMiddle: CatalogEntry | undefined;
	private readonly targetOnGraph: LineItem | undefined;
	/** Every set of bounds' middle for the kind in use. */
	private readonly catalogMiddles: CatalogEntry[];
	readonly lines: LineItem[];
	/** What the EQ can aim at on the graph: in Preference, curves of either kind. */
	readonly aimLines: LineItem[];
	readonly measurements: LineItem[];
	readonly measurementChoices: Choice[];
	/** The picked target, or nothing, so the menu asks for one. */
	readonly targetValue: string;
	readonly targetChoices: (Choice | ChoiceGroup)[];

	constructor(library: Library, sources: Sources) {
		this.library = library;
		this.sources = sources;
		// In Preference, targets of either kind of headphone are offered.
		const modeEntries = $derived(graphScale.versusPreference ? [...new Map([...entriesForKind(sources.searchEntries, 'headphones'), ...entriesForKind(sources.searchEntries, 'iem')].map((entry) => [entry.id, entry])).values()] : entriesForKind(sources.searchEntries, deviceMode.current));
		this.targetIds = $derived(new Set(modeEntries.filter((entry) => entry.kind === 'target').map((entry) => entry.id)));
		// The middle of the bounds the app scores with, of the kind in use, or over-ears for speakers.
		this.preferenceMiddle = $derived.by(() => {
			const bounds = sources.preferenceBoundsEntry(CATEGORY_OF_KIND[deviceMode.headphoneKind ?? 'over_ear']);
			return bounds && modeEntries.find((entry) => entry.id === `${bounds.id}-middle`);
		});
		this.catalogMiddles = $derived(modeEntries.filter((entry) => entry.boundsMiddle && entry.deviceKind === deviceMode.headphoneKind));
		// In Preference only the middles of the kind in use are offered, one per set of bounds,
		// the one the app scores with first.
		this.catalogTargets = $derived.by(() => {
			const targets = modeEntries.filter((entry) => entry.kind === 'target' && !library.isAdded(entry.id) && suitsTheMode(entry));
			if (!graphScale.versusPreference) return targets;
			const middles = targets.filter((entry) => entry.boundsMiddle && entry.deviceKind === deviceMode.headphoneKind);
			middles.sort((a, b) => Number(b === this.preferenceMiddle) - Number(a === this.preferenceMiddle));
			return [...middles, ...targets.filter((entry) => !entry.boundsMiddle)];
		});
		this.lines = $derived(library.items.filter(isLine).filter((item) => library.inMode(item)));
		this.targetOnGraph = $derived(this.lines.find((item) => this.isTarget(item) && item.id !== library.eq.measurementId));
		this.measurements = $derived(this.lines.filter((item) => !this.isTarget(item)));
		this.aimLines = $derived(library.items.filter(isLine).filter((item) => library.aimable(item)));
		// In Preference, a headphone or an in-ear can be the one EQ'd, whichever kind is in use.
		this.measurementChoices = $derived(this.aimLines.filter((item) => item.dfStatus?.kind !== 'unknown' && (this.lines.includes(item) || !this.isTarget(item))).map((item) => ({ value: item.id, label: this.kindNoted(item), dfStatus: item.dfStatus })));
		const aimChoices = $derived(this.aimLines.filter((item) => item.dfStatus?.kind !== 'unknown').map((item) => ({ value: item.id, label: this.kindNoted(item), dfStatus: item.dfStatus })));
		this.targetValue = $derived(library.eq.targetId ?? NOTHING);
		this.targetChoices = $derived([
			{ value: NOTHING, label: 'Pick a target', disabled: true },
			...(aimChoices.length > 0 ? [{ group: 'On the graph', choices: aimChoices }] : []),
			...(this.catalogTargets.length > 0 ? [{ group: 'Targets', choices: this.catalogTargets.map((entry) => ({ value: CATALOG + entry.id, label: this.entryName(entry), dfStatus: entry.dfStatus })) }] : []),
		]);
		// With only one measurement for the mode there's nothing to choose, so it's picked. Its
		// presets pick their own targets.
		$effect(() => {
			const only = this.measurements.length === 1 ? this.measurements[0].id : null;
			if (only && library.eq.measurementId === null) untrack(() => library.setEq({ measurementId: only }));
		});
	}

	/** A catalog target's name, with its kind after it when it's not the kind in use. */
	private entryName(entry: CatalogEntry): string {
		if (graphScale.versusPreference && entry.boundsMiddle && entry.deviceKind === deviceMode.headphoneKind) return middleName(entry.name);
		return entry.deviceKind && entry.deviceKind !== deviceMode.deviceKind ? `${entry.name} (${KIND_SHORT[entry.deviceKind]})` : entry.name;
	}

	/** A curve's name, with its kind after it when it's not the kind in use, like "Moondrop
	 *  Blessing 3 (IEM)". In Preference, the middle of the kind in use is the Preference middle. */
	kindNoted(item: LineItem): string {
		const middle = graphScale.versusPreference ? this.catalogMiddles.find((entry) => entry.id === originKey(item.origin)) : undefined;
		if (middle) return middleName(middle.name);
		const kind = this.library.kindOf(item);
		return kind && kind !== deviceMode.deviceKind ? `${item.name} (${KIND_SHORT[kind]})` : item.name;
	}

	private isTarget(item: LibraryItem): boolean {
		const key = originKey(item.origin);
		return key !== null && this.targetIds.has(key);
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

	/** The graph's curve for a target menu value, putting a catalog target on the graph first. */
	async targetIdOf(value: string): Promise<string | null> {
		if (!value.startsWith(CATALOG)) return value || null;
		const entry = this.catalogTargets.find((candidate) => candidate.id === value.slice(CATALOG.length));
		if (!entry) return null;
		if (!this.library.isAdded(entry.id)) await this.sources.addEntry(entry);
		return this.library.withKey(entry.id)?.id ?? null;
	}

	/** Puts a catalog target on the graph, unless it's there already, and aims the EQ at it. */
	private async targetCatalogEntry(entry: CatalogEntry): Promise<void> {
		const added = await this.targetIdOf(CATALOG + entry.id);
		if (added) this.library.setEq({ targetId: added });
	}
}
